import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { ACCOUNTS, expectNoHorizontalScroll, expectScreenReady, loginAs, watchConsole } from "./helpers";

/**
 * Zrzuty ekranów wszystkich głównych stron (przegląd wizualny + kontrola konsoli i poziomego scrolla).
 * Uruchamianie: `npm run test:e2e -- --grep @screens @responsive`. Pliki: <tmp>/sportgrid-e2e/screens/<projekt>/.
 */
const OUT = path.join(process.env.E2E_ARTIFACTS ?? path.join(os.tmpdir(), "sportgrid-e2e"), "screens");

const PAGES: [string, string, string][] = [
  ["-", "/", "01-start-gosc"],
  ["-", "/logowanie", "02-logowanie"],
  ["-", "/obiekty/pool-01", "03-obiekt-basen"],
  [ACCOUNTS.resident, "/app?s=tickets", "04-mieszkaniec-rezerwacje"],
  [ACCOUNTS.school, "/school", "05-szkola-harmonogram"],
  [ACCOUNTS.school, "/school/report", "06-szkola-raport"],
  [ACCOUNTS.operator, "/operator", "07-operator-centrum-dowodzenia"],
  [ACCOUNTS.operator, "/operator/allocation", "08-operator-dopasowanie"],
  [ACCOUNTS.operator, "/operator/schedule", "09-operator-harmonogram"],
  [ACCOUNTS.operator, "/operator/devices", "10-operator-dyspozytornia"],
  [ACCOUNTS.operator, "/operator/facilities", "11-operator-obiekty"],
  [ACCOUNTS.operator, "/operator/facilities/new", "12-operator-kreator"],
  // SPORTGRID CONTROL — pozostałe ekrany panelu operatora (dane demonstracyjne + sekcje realne)
  [ACCOUNTS.operator, "/operator/facilities/globus", "12a-operator-obiekt"],
  [ACCOUNTS.operator, "/operator/facilities/pilot", "12b-operator-kreator-pilotazowy"],
  [ACCOUNTS.operator, "/operator/devices/OSW-HG-01", "12c-operator-urzadzenie"],
  [ACCOUNTS.operator, "/operator/automations", "12d-operator-automatyzacje"],
  [ACCOUNTS.operator, "/operator/automations/new", "12e-operator-nowa-automatyzacja"],
  [ACCOUNTS.operator, "/operator/alerts", "12f-operator-alerty"],
  [ACCOUNTS.operator, "/operator/optimization", "12g-operator-optymalizacja"],
  [ACCOUNTS.operator, "/operator/finance", "12h-operator-finanse"],
  [ACCOUNTS.operator, "/operator/report", "12i-operator-raport"],
  [ACCOUNTS.operator, "/operator/occupancy", "12j-operator-oblozenie"],
  [ACCOUNTS.operator, "/operator/incidents", "12k-operator-awarie"],
  [ACCOUNTS.operator, "/operator/maintenance", "12l-operator-przeglady"],
  [ACCOUNTS.operator, "/operator/integrations", "12m-operator-integracje"],
  [ACCOUNTS.operator, "/operator/users", "12n-operator-uzytkownicy"],
  [ACCOUNTS.operator, "/operator/settings", "12o-operator-ustawienia"],
  [ACCOUNTS.municipal, "/municipal/benchmark", "13-gmina-benchmark"],
];

for (const [user, url, name] of PAGES) {
  test(`zrzut ${name} @screens @responsive`, async ({ page }, info) => {
    const console = watchConsole(page);
    if (user !== "-") await loginAs(page, user);
    await page.goto(url);
    await expectScreenReady(page);
    await expect(page.getByRole("status").filter({ hasText: /Ładowanie|Sprawdzanie|Liczenie/ })).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, info.project.name, `${name}.png`), fullPage: true });
    await expectNoHorizontalScroll(page);
    // gość w /app: PublicSessionProvider sprawdza sesję przez GET /me → 401 (oczekiwane; przeglądarka loguje każdy 401)
    console.expectClean(user === "-" ? [/status of 401/] : []);
  });
}

test("zrzut bilet aktywny + otwarcie (zegar demo) @screens @responsive", async ({ page }, info) => {
  await loginAs(page, ACCOUNTS.resident);
  const meta = await (await page.request.get("/api/v1/meta")).json();
  const now = Date.parse(meta.serverNow);
  const items = (await (await page.request.get("/api/v1/bookings?limit=1000")).json()).items as { id: string; status: string; startAt: string; endAt: string }[];
  const active = items.find((b) => b.status === "CONFIRMED" && Date.parse(b.startAt) - 15 * 60000 <= now && now < Date.parse(b.endAt));
  test.skip(!active, "Brak aktywnej rezerwacji (wymaga zegara demo).");
  await page.goto(`/moje/${active!.id}`);
  await expect(page).toHaveURL(new RegExp(`s=ticket&b=${active!.id}`));
  await expect(page.getByRole("region", { name: "Bilet" }).getByRole("img", { name: /^Kod QR biletu / })).toBeVisible();
  await page.screenshot({ path: path.join(OUT, info.project.name, "14-mieszkaniec-bilet.png"), fullPage: true });
});
