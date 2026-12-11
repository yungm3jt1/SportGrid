import { expect, test } from "@playwright/test";
import { ACCOUNTS, expectNoHorizontalScroll, loginAs, watchConsole, expectScreenReady } from "./helpers";

test.describe("szkoła", () => {
  test("harmonogram: blokada kolidująca z rezerwacją → czytelny konflikt (409), nic nie zapisane", async ({ page }) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.school);
    // potwierdzona rezerwacja w obiekcie tej szkoły
    const facilities = (await (await page.request.get("/api/v1/facilities?schoolId=school-04")).json()).items;
    const meta = await (await page.request.get("/api/v1/meta")).json();
    const from = new Date(Date.parse(meta.serverNow) + 3600_000).toISOString();
    const to = new Date(Date.parse(meta.serverNow) + 7 * 864e5).toISOString();
    const sched = await (await page.request.get(`/api/v1/schedule?facilityId=${facilities[0].id}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)).json();
    const booking = sched.bookings.find((b: { status: string }) => b.status === "CONFIRMED");
    expect(booking, "potwierdzona rezerwacja w seedzie").toBeTruthy();

    await page.goto("/school");
    await expect(page.getByRole("heading", { name: "Harmonogram obiektów" })).toBeVisible();
    await expect(page.getByTestId("schedule-booking").first()).toBeVisible();

    const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", hourCycle: "h23", ...o }).format(new Date(iso));
    await page.getByTestId("add-block").click();
    const dialog = page.getByRole("dialog", { name: "Dodaj blokadę" });
    const resourceSelect = dialog.getByLabel("Zasób", { exact: true });
    if (await resourceSelect.isVisible()) await resourceSelect.selectOption(booking.resourceId);
    await dialog.getByLabel("Rodzaj", { exact: true }).selectOption("SCHOOL");
    await dialog.getByLabel("Dzień", { exact: true }).fill(fmt(booking.startAt, { year: "numeric", month: "2-digit", day: "2-digit" }));
    await dialog.getByLabel("Od", { exact: true }).fill(fmt(booking.startAt, { hour: "2-digit", minute: "2-digit" }));
    await dialog.getByLabel("Do", { exact: true }).fill(fmt(booking.endAt, { hour: "2-digit", minute: "2-digit" }));
    await dialog.getByLabel("Powód", { exact: true }).fill("E2E: zawody szkolne (test konfliktu)");
    await dialog.getByTestId("submit-block").click();
    await expect(dialog.getByText("Konflikt z rezerwacjami")).toBeVisible();
    await expect(dialog.getByText("Nic nie zostało zmienione.")).toBeVisible();
    await expectNoHorizontalScroll(page);
    console.expectClean([/409/]);
  });

  test("szkoła nie wchodzi do panelu operatora", async ({ page }) => {
    await loginAs(page, ACCOUNTS.school);
    await page.goto("/operator");
    await expect(page.getByText("Ta sekcja jest dla innej roli")).toBeVisible();
  });
});

test.describe("operator", () => {
  test("centrum dowodzenia: KPI, mapa z panelem obiektu, wykres, szanse i sieć pilotażowa", async ({ page }) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.operator);
    await page.goto("/operator");
    await expect(page.getByRole("heading", { name: "Centrum dowodzenia", level: 1 })).toBeVisible();
    // dane demonstracyjne zawsze widocznie oznaczone
    await expect(page.getByText("Dane demonstracyjne").first()).toBeVisible();
    await expect(page.getByText("Moc sieci teraz")).toBeVisible();
    // mapa: klik w znacznik obiektu otwiera panel kontekstowy, ✕ go zamyka
    await page.locator(".mk").first().click();
    const panel = page.getByTestId("facility-panel");
    await expect(panel).toBeVisible();
    await panel.getByRole("button", { name: "Zamknij panel" }).click();
    await expect(panel).toHaveCount(0);
    // wykres: przełączenie na koszt energii
    await page.getByRole("button", { name: "Koszt energii, 30 dni" }).click();
    await expect(page.getByText("Suma 30 dni")).toBeVisible();
    // tabela: filtr statusu
    const table = page.locator("section", { has: page.getByRole("heading", { name: "Przegląd obiektów" }) });
    await table.getByRole("button", { name: /^Krytyczne/ }).click();
    await expect(table.locator("tbody tr")).toHaveCount(1);
    // realny przegląd sieci pilotażowej (backend) zachowany pod spodem: awaria kołowrotu basenu + plan B
    await page.getByRole("button", { name: "Pokaż przegląd sieci pilotażowej" }).click();
    const attention = page.locator("#cc-pilot-body").getByRole("heading", { name: /^Wymaga uwagi/ }).locator("xpath=ancestor::section[1]");
    await expect(attention).toContainText("Kołowrót basenu", { timeout: 45_000 });
    await expect(attention).toContainText("plan B");
    await expectNoHorizontalScroll(page);
    console.expectClean();
  });

  test("dopasowanie terminów: algorytm vs FIFO z backendu + harmonogram przed/po", async ({ page }) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.operator);
    await page.goto("/operator/allocation");
    await expect(page.getByRole("heading", { name: "Dopasowanie terminów" })).toBeVisible();
    // wynik liczony przez backend (POST /optimizer/recommend) — sprawdzamy spójność z API, nie stałe liczby
    await expect(page.getByText("Wynik policzony teraz przez backend")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Harmonogram przed i po" })).toBeVisible();
    await expect(page.getByTestId("ba-algo").first()).toBeVisible();
    await page.getByRole("radio", { name: /Wszystkie \(\d+\)/ }).check({ force: true });
    expect(await page.getByTestId("request-row").count()).toBeGreaterThan(0);
    // benchmark na całym zbiorze
    await expect(page.getByTestId("bench-requests")).toContainText(/\d+ vs \d+/, { timeout: 30_000 });
    const bench = await (await page.request.get("/api/v1/optimizer/benchmark")).json();
    const opt = bench.validated?.optimizer.assignedRequests ?? bench.report.optimizer.assignedRequests;
    const fifo = bench.validated?.fifo.assignedRequests ?? bench.report.fifo.assignedRequests;
    await expect(page.getByTestId("bench-requests")).toContainText(`${opt} vs ${fifo}`);
    console.expectClean();
  });

  // Polityka (PLAN §0): dyspozytornia nie otwiera drzwi rezerwacji (POST /access/unlock tylko RESIDENT).
  // Operator może aktywować wyłącznie serwo SERVO_ACCESS ESP32 w szczegółach CONTROL (/operator/devices/[id]),
  // przycisk „Aktywuj serwo (zamek)” nigdy nie zawiera „Otwórz”, a każde polecenie jest audytowane w dzienniku.
  test("dyspozytornia: brak przycisku otwarcia drzwi rezerwacji (serwo tylko w szczegółach CONTROL)", async ({ page }) => {
    await loginAs(page, ACCOUNTS.operator);
    await page.goto("/operator/devices");
    await expect(page.getByRole("heading", { name: "Dziennik zdarzeń" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Otwórz/ })).toHaveCount(0);
  });
});

test.describe("gmina i dostęp", () => {
  test("gmina widzi raport i benchmark (odczyt)", async ({ page }) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.municipal);
    await page.goto("/municipal");
    await expect(page.getByTestId("metric-utilization")).toContainText("%");
    await page.getByRole("link", { name: "Benchmark algorytmu" }).click();
    await expect(page.getByTestId("bench-requests")).toContainText(/\d+ vs \d+/, { timeout: 30_000 });
    console.expectClean();
  });

  test("bez sesji: przekierowanie na wybór konta demo z powrotem po zalogowaniu", async ({ page }) => {
    await page.goto("/operator/allocation");
    await expect(page).toHaveURL(/\/logowanie\?next=%2Foperator%2Fallocation/);
    await page.getByTestId("login-operator-01").click();
    await expect(page).toHaveURL(/\/operator\/allocation$/);
  });
});

test("główne ekrany bez poziomego scrolla (375 px / tablet) @responsive", async ({ page }) => {
  for (const [user, path] of [
    [ACCOUNTS.resident, "/"],
    [ACCOUNTS.resident, "/app?s=tickets"],
    [ACCOUNTS.resident, "/obiekty/pool-01"],
    [ACCOUNTS.school, "/school"],
    [ACCOUNTS.operator, "/operator"],
    [ACCOUNTS.operator, "/operator/allocation"],
  ] as const) {
    await loginAs(page, user);
    await page.goto(path);
    await expectScreenReady(page);
    await expect(page.getByRole("status").filter({ hasText: /Ładowanie|Sprawdzanie|Liczenie/ })).toHaveCount(0, { timeout: 30_000 });
    await expectNoHorizontalScroll(page);
  }
});
