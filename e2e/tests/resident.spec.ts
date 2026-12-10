import os from "node:os";
import path from "node:path";
import { expect, request as pwRequest, test, type Page, type TestInfo } from "@playwright/test";
import { ACCOUNTS, expectNoHorizontalScroll, findSlotInCard, loginAs, watchConsole } from "./helpers";

/**
 * Ścieżka mieszkańca v3 na rzeczywistym API (bez mocków):
 * publiczne odkrywanie → obiekt → termin → lejek rezerwacji (logowanie w miejscu, kontekst zachowany)
 * → blokada → odrzucona płatność → płatność → potwierdzenie → bilet (QR + kod) → anulowanie.
 * Testy sprzątają po sobie (anulują utworzone rezerwacje). Zrzuty każdego kroku: <tmp>/sportgrid-e2e/journey/<projekt>/.
 */
const SHOTS = path.join(process.env.E2E_ARTIFACTS ?? path.join(os.tmpdir(), "sportgrid-e2e"), "journey");
const shot = (page: Page, info: TestInfo, name: string) => page.screenshot({ path: path.join(SHOTS, info.project.name, `${name}.png`) });

/** Pierwszy wolny termin na stronie obiektu (siatka godzin), sprawdzając kolejne dni. */
async function pickFacilitySlot(page: Page) {
  const days = page.getByRole("radiogroup", { name: "Dzień" }).getByRole("radio");
  for (let i = 0; i < 7; i++) {
    if (i > 0) await days.nth(i).click();
    const slot = page.getByTestId("slot").first();
    await expect(slot.or(page.getByText(/Brak wolnych godzin/))).toBeVisible();
    if (await slot.isVisible()) return slot;
  }
  throw new Error("Brak wolnych godzin w ciągu 7 dni");
}

test.describe("mieszkaniec", () => {
  test("pełna ścieżka bez logowania na starcie: odkryj → obiekt → termin → zaloguj w lejku → płatność → bilet → anuluj @responsive", async ({ page }, info) => {
    const console = watchConsole(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Gdzie dziś pograsz?" })).toBeVisible();
    await expect(page.getByText(/Wersja demonstracyjna/).first()).toBeVisible();
    await expect(page.getByTestId("header-login")).toBeVisible(); // gość — bez wymuszonego logowania
    await expect(page.getByTestId("onboarding")).toBeVisible();
    await shot(page, info, "01-start-gosc");

    // opcjonalny onboarding — zapis preferencji (tylko w przeglądarce)
    await page.getByTestId("onboarding").getByRole("button", { name: "Siatkówka" }).click();
    await page.getByTestId("onboarding-save").click();
    await expect(page.getByTestId("onboarding")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Sport" }).getByRole("button", { name: "Siatkówka", pressed: true })).toBeVisible();
    await shot(page, info, "02-dopasowanie");

    // wyszukiwanie obiektu i przejście do szczegółów (filtry zostają w URL)
    await page.getByTestId("discover-search").fill("SP 104");
    await findSlotInCard(page, "hall-02");
    await expect(page).toHaveURL(/q=SP\+104/);
    await page.getByTestId("facility-hall-02").getByRole("link", { name: /Sala gimnastyczna SP 104/ }).click();
    await expect(page).toHaveURL(/\/obiekty\/hall-02/);
    await expect(page.getByRole("heading", { level: 1, name: /Sala gimnastyczna SP 104/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Co możesz zarezerwować" })).toBeVisible();
    await shot(page, info, "03-obiekt");

    // wybór terminu → podsumowanie → Dalej
    await (await pickFacilitySlot(page)).click();
    const cont = page.getByTestId("continue-booking").locator("visible=true").first();
    await expect(cont).toBeVisible();
    await shot(page, info, "04-wybrany-termin");
    await cont.click();

    // lejek: gość widzi logowanie w miejscu; kontekst w URL
    await expect(page).toHaveURL(/\/rezerwacja\?.*obiekt=hall-02/);
    await expect(page.getByTestId("booking-summary")).toContainText("SP 104");
    await expect(page.getByTestId("inline-login")).toBeVisible();
    await shot(page, info, "05-lejek-logowanie");
    await page.getByTestId(`inline-login-${ACCOUNTS.resident}`).click();
    await expect(page.getByTestId("inline-login")).toHaveCount(0);
    await expect(page.getByTestId("booking-summary")).toContainText("SP 104"); // kontekst przetrwał logowanie

    await page.getByTestId("confirm-hold").click();
    await expect(page).toHaveURL(/rezerwacja=/);
    await expect(page.getByTestId("hold-countdown")).toContainText(/1[45]:\d\d/);
    await shot(page, info, "06-platnosc");

    // odrzucona płatność — termin dalej zablokowany
    await page.getByTestId("pay-failure").click();
    await expect(page.getByText("Płatność odrzucona")).toBeVisible();
    await shot(page, info, "07-platnosc-odrzucona");

    // odświeżenie strony w trakcie płatności nie tworzy nowej rezerwacji — wracamy do tej samej
    await page.reload();
    await expect(page.getByTestId("hold-countdown")).toBeVisible();

    await page.getByTestId("pay-success").click();
    await expect(page.getByTestId("booking-done")).toContainText("Rezerwacja potwierdzona");
    await expect(page.getByTestId("booking-done")).toContainText("Którędy wejść");
    await shot(page, info, "08-potwierdzenie");

    // bilet: QR + kod, stan „przed wejściem”
    await page.getByTestId("open-ticket").click();
    await expect(page).toHaveURL(/\/moje\/.+/);
    await expect(page.getByTestId("ticket")).toBeVisible();
    await expect(page.getByTestId("ticket-code")).not.toBeEmpty();
    await expect(page.getByTestId("ticket-qr")).toBeVisible();
    await shot(page, info, "09-bilet");

    // sprzątanie: anulowanie z potwierdzeniem
    await page.getByRole("button", { name: "Anuluj rezerwację" }).click();
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByText("Anulowane przez mieszkańca")).toBeVisible();
    await expectNoHorizontalScroll(page);
    console.expectClean();
  });

  test("konflikt: ktoś zajął termin między wyborem a potwierdzeniem (409) → alternatywy", async ({ page, baseURL }, info) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.resident);
    await page.goto("/obiekty/pitch-01");
    await (await pickFacilitySlot(page)).click();
    await page.getByTestId("continue-booking").locator("visible=true").first().click();
    await expect(page).toHaveURL(/\/rezerwacja\?/);
    const url = new URL(page.url());
    const target = { resourceId: url.searchParams.get("zasob"), startAt: url.searchParams.get("od"), endAt: url.searchParams.get("do") };

    // drugi mieszkaniec zajmuje ten sam termin przez API
    const other = await pwRequest.newContext({ baseURL });
    const login = await other.post("/api/v1/auth/demo-login", { data: { userId: ACCOUNTS.groupLeader } });
    expect(login.ok()).toBeTruthy();
    const token = (await login.json()).token as string;
    const held = await other.post("/api/v1/bookings/hold", {
      data: { ...target, partySize: 2 },
      headers: { "Idempotency-Key": `e2e-conflict-${Date.now()}`, Authorization: `Bearer ${token}` },
    });
    expect(held.ok(), `${held.status()} ${await held.text()}`).toBeTruthy();
    const heldBooking = (await held.json()).booking;

    await page.getByTestId("confirm-hold").click();
    await expect(page.getByRole("heading", { name: "Ktoś był szybszy" })).toBeVisible();
    await expect(page.getByText("Nic nie zostało pobrane")).toBeVisible();
    await shot(page, info, "10-konflikt");

    await other.post(`/api/v1/bookings/${heldBooking.id}/cancel`, { data: { reason: "E2E sprzątanie" }, headers: { Authorization: `Bearer ${token}` } });
    await other.dispose();
    console.expectClean([/409/]);
  });

  test("bilet przy drzwiach: Otwórz wejście → oczekiwanie → polecenie wykonane (zegar demo, scenariusz B) @responsive", async ({ page }, info) => {
    await loginAs(page, ACCOUNTS.resident);
    const meta = await (await page.request.get("/api/v1/meta")).json();
    const now = Date.parse(meta.serverNow);
    const bookings = (await (await page.request.get("/api/v1/bookings?limit=1000")).json()).items as { id: string; status: string; startAt: string; endAt: string }[];
    const active = bookings.find((b) => b.status === "CONFIRMED" && Date.parse(b.startAt) - 15 * 60000 <= now && now < Date.parse(b.endAt));
    test.skip(!active, "Brak aktywnej rezerwacji teraz — uruchom serwer z DEMO_CLOCK_START ze scenariusza B (npm run demo:info).");

    const console = watchConsole(page);
    await page.goto("/");
    const pill = page.getByTestId("next-booking-pill");
    await expect(pill).toContainText("Otwórz wejście"); // aktywna rezerwacja w nagłówku — bez szukania w menu
    await pill.click();
    await expect(page).toHaveURL(new RegExp(`/moje/${active!.id}`));
    await expect(page.getByText("Aktywny teraz")).toBeVisible();
    await shot(page, info, "11-bilet-aktywny");
    const button = page.getByRole("button", { name: /^Otwórz:/ }).first();
    await button.click();
    await expect(button).toBeDisabled(); // brak wielokrotnych komend
    await expect(page.getByText("Oczekiwanie na urządzenie…").or(page.getByText("Polecenie wykonane"))).toBeVisible();
    await shot(page, info, "12-oczekiwanie");
    await expect(page.getByText("Polecenie wykonane")).toBeVisible({ timeout: 20_000 });
    await shot(page, info, "13-polecenie-wykonane");
    console.expectClean();
  });

  test("stare adresy /app/* przekierowują do nowej ścieżki", async ({ page }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    await page.goto("/app/facility/pool-01");
    await expect(page).toHaveURL(/\/obiekty\/pool-01/);
  });
});
