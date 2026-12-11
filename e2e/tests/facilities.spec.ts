import { expect, test } from "@playwright/test";
import { ACCOUNTS, expectNoHorizontalScroll, loginAs, watchConsole } from "./helpers";

/**
 * Uniwersalność infrastruktury: ten sam kreator konfiguruje Orlik (1 zasób na wyłączność),
 * salę (2 niezależne zasoby + przerwa + okres chroniony szkoły) i basen (tory na miejsca, nadzór, token urządzenia).
 * Zapis przez rzeczywiste endpointy v0.3 (/admin/*) — weryfikujemy wynik w GET /facilities i w wyszukiwarce mieszkańca.
 * Uwaga: test tworzy obiekty — uruchamiać na izolowanej bazie E2E (`npm run test:e2e`).
 */

const CASES = [
  { template: "PITCH", label: "Orlik", resources: 1, modes: ["EXCLUSIVE"], requiresStaff: false, token: false, kind: "Orlik" },
  { template: "HALL", label: "Sala", resources: 2, modes: ["EXCLUSIVE", "EXCLUSIVE"], requiresStaff: false, token: false, kind: "Sala" },
  { template: "POOL", label: "Basen", resources: 3, modes: ["CAPACITY", "CAPACITY", "CAPACITY"], requiresStaff: true, token: true, kind: "Basen" },
] as const;

for (const c of CASES) {
  test(`kreator obiektu: ${c.label} — zapis w bazie i widoczność dla mieszkańca`, async ({ page }) => {
    const console = watchConsole(page);
    const name = `${c.label} E2E ${Date.now().toString(36)}`;
    await loginAs(page, ACCOUNTS.operator);
    await page.goto("/operator/facilities");
    await page.getByTestId("add-facility").click();
    await expect(page.getByRole("heading", { name: "Nowy obiekt" })).toBeVisible();

    await page.getByTestId(`template-${c.template}`).click();
    await page.getByTestId("wizard-next").click();

    await page.getByLabel("Nazwa obiektu").fill(name);
    await page.getByLabel("Adres").fill("ul. Testowa 1 (adres fikcyjny)");
    await page.getByTestId("wizard-next").click();
    await page.getByTestId("wizard-next").click(); // strefy i urządzenia z szablonu
    await expect(page.getByTestId("resource-draft")).toHaveCount(c.resources);
    await page.getByTestId("wizard-next").click();
    await page.getByTestId("wizard-next").click(); // godziny
    await expectNoHorizontalScroll(page);

    await page.getByTestId("wizard-save").click();
    await expect(page.getByText(`Obiekt „${name}” jest skonfigurowany`)).toBeVisible({ timeout: 60_000 });
    for (const t of ["facility", "resources", "hours"]) await expect(page.getByTestId(`task-${t}`)).toHaveAttribute("data-state", "done");
    if (c.token) await expect(page.getByText("Tokeny urządzeń — skopiuj teraz")).toBeVisible();

    // weryfikacja w API: zasoby, tryby, nadzór, status
    const all = (await (await page.request.get("/api/v1/facilities")).json()).items as {
      id: string;
      name: string;
      status: string;
      rules: { requiresStaff: boolean };
      resources: { mode: string }[];
    }[];
    const f = all.find((x) => x.name === name);
    expect(f, "obiekt w GET /facilities").toBeTruthy();
    expect(f!.status).toBe("ACTIVE");
    expect(f!.rules.requiresStaff).toBe(c.requiresStaff);
    expect(f!.resources.map((r) => r.mode)).toEqual([...c.modes]);

    // mieszkaniec widzi nowy obiekt w wyszukiwarce
    await loginAs(page, ACCOUNTS.resident);
    await page.goto("/app");
    await page.getByRole("button", { name: "Szukaj obiektu lub sportu" }).click();
    await page.getByRole("searchbox", { name: "Szukaj obiektu lub sportu" }).fill(name);
    // wyszukiwarka dopasowuje pełną nazwę, a wiersz pokazuje krótką nazwę (rodzaj + szkoła), więc
    // sprawdzamy jedyny wynik i to, że otwiera właśnie nowy obiekt
    await expect(page.getByRole("status").filter({ hasText: "Znaleziono 1 obiekt." })).toHaveCount(1);
    const row = page.getByRole("button", { name: / · [\d,]+ k?m$/ });
    await expect(row).toBeVisible();
    await row.click();
    await expect(page).toHaveURL(new RegExp(`s=facility&f=${f!.id}`));
    console.expectClean();
  });
}
