import { expect, request as pwRequest, test } from "@playwright/test";
import { ACCOUNTS, expectNoHorizontalScroll, findSlotInCard, loginAs, watchConsole } from "./helpers";

/**
 * Ścieżka mieszkańca na rzeczywistym API: znajdź → wybierz → hold → płatność (mock) → bilet → anulowanie.
 * Test sprząta po sobie (anuluje utworzoną rezerwację), żeby nie zmieniać zbioru demo.
 */

test.describe("mieszkaniec", () => {
  test("happy path: hold → odrzucona płatność → płatność → bilet → anulowanie @responsive", async ({ page }) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.resident);
    await page.goto("/app");
    await expect(page.getByRole("heading", { name: "Znajdź wolny termin" })).toBeAttached();
    await expect(page.getByText(/Wersja demonstracyjna|Dane demonstracyjne/).first()).toBeVisible();

    // obiekt z wolnymi terminami — sala SP 104 (INSTANT, płatna) w kolejnych dniach; wyszukiwanie po nazwie
    await page.getByTestId("discover-search").fill("SP 104");
    const slot = await findSlotInCard(page, "hall-02");
    await expectNoHorizontalScroll(page);
    await slot.click();

    const dialog = page.getByRole("dialog", { name: "Potwierdź termin" });
    await expect(dialog).toBeVisible();
    await dialog.getByTestId("confirm-hold").click();

    await expect(page).toHaveURL(/\/app\/bookings\/.+/);
    await expect(page.getByTestId("hold-countdown")).toContainText(/1[45]:\d\d/);

    // płatność odrzucona (symulacja) — HOLD trwa, brak biletu
    await page.getByTestId("pay-failure").click();
    await expect(page.getByText("Płatność odrzucona (symulacja)")).toBeVisible();

    await page.getByTestId("pay-success").click();
    await expect(page.getByRole("heading", { name: "Twój bilet" })).toBeVisible();
    await expect(page.getByTestId("ticket-code")).not.toBeEmpty();
    await expect(page.getByText("Otwieranie wejścia z aplikacji będzie dostępne od")).toBeVisible();

    // sprzątanie: anulowanie z potwierdzeniem
    await page.getByRole("button", { name: "Anuluj rezerwację" }).click();
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByText("Rezerwacja została anulowana.")).toBeVisible();
    await expectNoHorizontalScroll(page);
    console.expectClean();
  });

  test("konflikt slotu: ktoś zajął termin między wyborem a potwierdzeniem (409)", async ({ page, baseURL }) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.resident);
    await page.goto("/app/facility/pitch-01");
    const slot = await findSlotInCard(page, "pitch-01");
    const target = { resourceId: await slot.getAttribute("data-resource-id"), startAt: await slot.getAttribute("data-start-at"), endAt: await slot.getAttribute("data-end-at") };
    await slot.click();
    const dialog = page.getByRole("dialog", { name: "Potwierdź termin" });
    await expect(dialog).toBeVisible();

    // drugi mieszkaniec zajmuje ten sam slot przez API
    const other = await pwRequest.newContext({ baseURL });
    const login = await other.post("/api/v1/auth/demo-login", { data: { userId: ACCOUNTS.groupLeader } });
    expect(login.ok()).toBeTruthy();
    const token = (await login.json()).token as string;
    const held = await other.post("/api/v1/bookings/hold", {
      data: { resourceId: target.resourceId, startAt: target.startAt, endAt: target.endAt, partySize: 2 },
      headers: { "Idempotency-Key": `e2e-conflict-${Date.now()}`, Authorization: `Bearer ${token}` },
    });
    expect(held.ok(), `${held.status()} ${await held.text()}`).toBeTruthy();
    const heldBooking = (await held.json()).booking;

    await dialog.getByTestId("confirm-hold").click();
    await expect(dialog.getByText("Ktoś był szybszy")).toBeVisible();
    await expect(page).toHaveURL(/\/app\/facility\/pitch-01/);

    await other.post(`/api/v1/bookings/${heldBooking.id}/cancel`, { data: { reason: "E2E sprzątanie" }, headers: { Authorization: `Bearer ${token}` } });
    await other.dispose();
    // 409 z /bookings/hold to oczekiwany błąd zasobu w konsoli przeglądarki
    console.expectClean([/409/]);
  });

  test("bilet: otwarcie wejścia → oczekiwanie → ACK (wymaga zegara demo, scenariusz B)", async ({ page }) => {
    await loginAs(page, ACCOUNTS.resident);
    const meta = await (await page.request.get("/api/v1/meta")).json();
    const now = Date.parse(meta.serverNow);
    const bookings = (await (await page.request.get("/api/v1/bookings?limit=1000")).json()).items as { id: string; status: string; startAt: string; endAt: string }[];
    const active = bookings.find((b) => b.status === "CONFIRMED" && Date.parse(b.startAt) - 15 * 60000 <= now && now < Date.parse(b.endAt));
    test.skip(!active, "Brak aktywnej rezerwacji teraz — uruchom serwer z DEMO_CLOCK_START ze scenariusza B (npm run demo:info).");

    const console = watchConsole(page);
    await page.goto(`/app/bookings/${active!.id}`);
    await expect(page.getByText("Aktywny teraz")).toBeVisible();
    const button = page.getByRole("button", { name: /^Otwórz:/ }).first();
    await button.click();
    await expect(button).toBeDisabled(); // brak wielokrotnych komend
    await expect(page.getByText("Oczekiwanie na urządzenie…").or(page.getByText("Polecenie wykonane"))).toBeVisible();
    await expect(page.getByText("Polecenie wykonane")).toBeVisible({ timeout: 20_000 });
    console.expectClean();
  });
});
