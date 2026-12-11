import os from "node:os";
import path from "node:path";
import { expect, request as pwRequest, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { ACCOUNTS, expectNoHorizontalScroll, loginAs, watchConsole } from "./helpers";

/**
 * Ścieżka mieszkańca w aplikacji /app (jedna strona z mapą i arkuszem) na rzeczywistym API, bez mocków:
 * gość → wyszukiwarka → obiekt → termin → logowanie w miejscu (demo SMS → POST /auth/demo-login)
 * → blokada (POST /bookings/hold) → odrzucona płatność (BLIK 000000 → /pay FAILURE, rezerwacja dalej HOLD)
 * → płatność → potwierdzenie → bilet (kod + QR).
 * Anulowania nie ma w UI mieszkańca (/app) — test sprząta przez API i sprawdza, że bilet pokazuje „Anulowany”.
 * Selektory dostępnościowe (role, nazwy) — stare data-testid z poprzedniego UI nie istnieją.
 * Zrzuty kroków: <tmp>/sportgrid-e2e/journey/<projekt>/.
 */
const SHOTS = path.join(process.env.E2E_ARTIFACTS ?? path.join(os.tmpdir(), "sportgrid-e2e"), "journey");
const shot = (page: Page, info: TestInfo, name: string) => page.screenshot({ path: path.join(SHOTS, info.project.name, `${name}.png`) });

type ApiBooking = { id: string; status: string; resourceId: string; startAt: string; endAt: string };

/** Etykiety dni w sekcji „Termin”: Dziś, Jutro, Śr., Czw. … */
const DAY_NAME = /^(Dziś|Jutro|Pon\.|Wt\.|Śr\.|Czw\.|Pt\.|Sob\.|Niedz\.)$/;

function termSection(page: Page): Locator {
  return page.locator("section", { has: page.getByRole("heading", { level: 2, name: "Termin" }) });
}

/**
 * Szuka terminu, dla którego CTA zamówienia jest aktywne: kolejne dni, a w dniu kolejne godziny
 * (bilety: chipy godzin; na wyłączność: wiersze slotów — zajęte są wyłączone).
 * Po zmianie dnia czekamy na odpowiedź GET /availability tego obiektu — w trakcie ładowania
 * ekran pokazuje puste sloty („0 miejsc”/„Zajęte”), więc wcześniejszy odczyt dawałby fałszywe „brak”.
 */
async function pickBookableTerm(page: Page, facilityId: string) {
  const term = termSection(page);
  const days = term.getByRole("button", { name: DAY_NAME });
  await expect(days.first()).toBeVisible();
  const cta = page.getByRole("button", { name: /^(Kup |Zarezerwuj ·|Zarezerwuj bezpłatnie)/ });
  const none = page.getByRole("button", { name: /^(Brak wolnych terminów|Za mało miejsc|Najwyżej)/ });
  const ready = async () => (await cta.count()) > 0 && (await cta.isEnabled());
  const nDays = await days.count();
  for (let i = 0; i < nDays; i++) {
    const day = days.nth(i);
    if ((await day.getAttribute("aria-pressed")) === "true") {
      // dzień już wybrany (np. dane jeszcze się wczytują po wejściu) — dajemy chwilę na dostępność
      await expect.poll(ready, { timeout: 5_000 }).toBe(true).catch(() => undefined);
    } else {
      const loaded = page.waitForResponse((r) => r.url().includes("/api/v1/availability") && r.url().includes(`facilityId=${facilityId}&`));
      await day.click();
      await loaded;
    }
    await expect(cta.or(none)).toBeVisible();
    if (await ready()) return cta;
    const options = term.getByRole("button", { name: /^\d{1,2}:\d{2}/ });
    const n = await options.count();
    for (let j = 0; j < n; j++) {
      const o = options.nth(j);
      if (!(await o.isEnabled())) continue;
      await o.click();
      await expect(cta.or(none)).toBeVisible();
      if (await ready()) return cta;
    }
  }
  throw new Error(`Brak wolnego terminu w ${facilityId} w zakresie dni aplikacji`);
}

/** Booking w API nie ma facilityId — mapujemy po zasobach obiektu z GET /facilities. */
async function resourcesOf(page: Page, facilityId: string): Promise<Set<string>> {
  const items = (await (await page.request.get("/api/v1/facilities")).json()).items as { id: string; resources: { id: string }[] }[];
  return new Set(items.find((f) => f.id === facilityId)?.resources.map((r) => r.id) ?? []);
}

async function myBookings(page: Page): Promise<ApiBooking[]> {
  const res = await page.request.get("/api/v1/bookings?limit=1000");
  expect(res.ok(), `GET /bookings ${res.status()}`).toBeTruthy();
  return (await res.json()).items as ApiBooking[];
}

test.describe("mieszkaniec (/app)", () => {
  test("pełna ścieżka: gość → szukaj → obiekt → termin → logowanie w lejku → odrzucona płatność → płatność → bilet z kodem i QR @responsive", async ({ page }, info) => {
    const console = watchConsole(page);
    await page.goto("/");
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByText("Co chcesz robić?")).toBeVisible(); // gość przegląda bez logowania
    await shot(page, info, "01-start-gosc");

    // wyszukiwanie po słowach (nazwa + numer szkoły)
    await page.getByRole("button", { name: "Szukaj obiektu lub sportu" }).click();
    await page.getByRole("searchbox", { name: "Szukaj obiektu lub sportu" }).fill("basen 105");
    await expect(page.getByRole("status").filter({ hasText: /Znaleziono 1 obiekt/ })).toHaveCount(1);
    await shot(page, info, "02-wyszukiwanie");
    await page.getByRole("button", { name: /Basen ZS 105/ }).click();

    // ekran obiektu (pool-01: bilety wstępu, wejście z kodem QR)
    await expect(page).toHaveURL(/s=facility&f=pool-01/);
    await expect(page.getByRole("heading", { level: 1, name: "Basen ZS 105" })).toBeVisible();
    const cta = await pickBookableTerm(page, "pool-01");
    await expect(cta).toHaveText(/^Kup (\d+ )?bilet(y|ów)? · /);
    await shot(page, info, "03-obiekt-termin");
    await cta.click();

    // logowanie w miejscu (demo SMS) — po nim zamówienie leci dalej bez ponownego klikania
    const auth = page.getByRole("dialog", { name: "Podaj numer telefonu" });
    await expect(auth).toBeVisible();
    await auth.getByRole("textbox", { name: "Numer telefonu" }).fill("600100200");
    await auth.getByRole("button", { name: "Wyślij kod" }).click();
    const code = page.getByRole("dialog", { name: "Wpisz kod z SMS-a" });
    const holdRes = page.waitForResponse((r) => r.url().endsWith("/api/v1/bookings/hold") && r.request().method() === "POST", { timeout: 30_000 });
    await code.getByRole("textbox", { name: "Kod z SMS-a" }).fill("1234");

    // blokada na serwerze: arkusz płatności + licznik czasu serwera
    const pay = page.getByRole("dialog", { name: "Płatność" });
    await expect(pay).toBeVisible({ timeout: 20_000 });
    await expect(pay).toContainText(/trzymamy miejsca 1[45]:\d\d/);
    const held = await holdRes;
    expect(held.status(), await held.text()).toBe(201);
    const hold = (await held.json()).booking as ApiBooking;
    expect(hold.status).toBe("HOLD");
    expect(await resourcesOf(page, "pool-01")).toContain(hold.resourceId);
    await shot(page, info, "04-platnosc");

    // odrzucona płatność (BLIK 000000) — rezerwacja zostaje zablokowana, nic nie pobrano
    await pay.getByRole("button", { name: "Dalej" }).click();
    const blik = page.getByRole("dialog", { name: "BLIK" });
    await blik.getByRole("textbox", { name: /kod BLIK/ }).fill("000000");
    await blik.getByRole("button", { name: /^Zapłać/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Płatność nie przeszła. Nie pobraliśmy pieniędzy." })).toBeVisible({ timeout: 15_000 });
    expect((await myBookings(page)).find((b) => b.id === hold.id)?.status).toBe("HOLD");
    await shot(page, info, "05-platnosc-odrzucona");

    // ponowienie → sukces
    await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await page.getByRole("dialog", { name: "BLIK" }).getByRole("textbox", { name: /kod BLIK/ }).fill("123456");
    await page.getByRole("dialog", { name: "BLIK" }).getByRole("button", { name: /^Zapłać/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Bilet kupiony" })).toBeVisible({ timeout: 20_000 });
    expect((await myBookings(page)).find((b) => b.id === hold.id)?.status).toBe("CONFIRMED");
    await shot(page, info, "06-potwierdzenie");

    // bilet: kod tekstowy + QR, ten sam kod co w API
    const t = await page.request.get(`/api/v1/bookings/${hold.id}/ticket`);
    expect(t.ok(), `GET ticket ${t.status()}`).toBeTruthy();
    const ticketCode = String((await t.json()).code ?? "");
    expect(ticketCode).not.toBe("");
    await page.getByRole("button", { name: "Pokaż bilet" }).click();
    await expect(page).toHaveURL(new RegExp(`s=ticket&b=${hold.id}`));
    const ticket = page.getByRole("region", { name: "Bilet" });
    await expect(ticket.getByRole("img", { name: `Kod QR biletu ${ticketCode}` })).toBeVisible();
    await expect(ticket.getByText(ticketCode, { exact: true })).toBeVisible();
    await expect(ticket).toContainText("Basen ZS 105");
    await shot(page, info, "07-bilet");
    await expectNoHorizontalScroll(page);
    // jedyny dozwolony błąd konsoli: sesja gościa sprawdzana przez GET /me → 401 (przeglądarka loguje każdy 401)
    console.expectClean([/status of 401/]);

    // anulowanie: brak przycisku w /app — sprzątamy przez API, bilet po odświeżeniu jest „Anulowany”
    const c = await page.request.post(`/api/v1/bookings/${hold.id}/cancel`, { data: { reason: "E2E sprzątanie" } });
    expect(c.ok(), `cancel ${c.status()}`).toBeTruthy();
    await page.reload();
    // (bilet anulowanej rezerwacji: GET /ticket → 409 INVALID_STATE, kod QR nie jest już wydawany)
    await expect(page.getByRole("region", { name: "Bilet" }).getByText("Anulowany")).toBeVisible();
  });

  test("konflikt: ktoś zajął termin między wyborem a potwierdzeniem (409) → komunikat, nic nie zarezerwowano", async ({ page, baseURL }, info) => {
    const console = watchConsole(page);
    await loginAs(page, ACCOUNTS.resident);
    // obiekt na wyłączność z wolnym slotem w 4 dniach aplikacji (seed e2e: Orlik bywa w pełni zajęty; hall-01 przyjmuje tylko grupy, a res-001 nie ma grupy)
    let cta: Locator | null = null;
    for (const id of ["hall-02", "pitch-02", "pitch-01"]) {
      await page.goto(`/obiekty/${id}`);
      await expect(page).toHaveURL(new RegExp(`/app\\?s=facility&f=${id}`));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      cta = await pickBookableTerm(page, id).catch(() => null);
      if (cta) break;
    }
    expect(cta, "wolny slot na wyłączność").not.toBeNull();

    // drugi mieszkaniec zajmuje DOKŁADNIE ten slot tuż przed żądaniem z przeglądarki
    const other = await pwRequest.newContext({ baseURL });
    const login = await other.post("/api/v1/auth/demo-login", { data: { userId: ACCOUNTS.groupLeader } });
    expect(login.ok()).toBeTruthy();
    const loginJson = await login.json();
    const token = loginJson.token as string;
    const otherGroupId = (loginJson.user?.groupId ?? null) as string | null;
    let heldId: string | null = null;
    let target: { resourceId: string; startAt: string; endAt: string } | null = null;
    await page.route(
      "**/api/v1/bookings/hold",
      async (route) => {
        const body = route.request().postDataJSON() as { resourceId: string; startAt: string; endAt: string; partySize: number; groupId?: string };
        target = { resourceId: body.resourceId, startAt: body.startAt, endAt: body.endAt };
        const held = await other.post("/api/v1/bookings/hold", {
          // obiekty „tylko dla grup” — drugi lider rezerwuje na swoją grupę
          data: { ...target, partySize: body.partySize, ...(body.groupId && otherGroupId ? { groupId: otherGroupId } : {}) },
          headers: { "Idempotency-Key": `e2e-conflict-${Date.now()}`, Authorization: `Bearer ${token}` },
        });
        expect(held.ok(), `${held.status()} ${await held.text()}`).toBeTruthy();
        heldId = (await held.json()).booking.id;
        await route.continue();
      },
      { times: 1 },
    );
    const conflict = page.waitForResponse((r) => r.url().endsWith("/api/v1/bookings/hold") && r.request().method() === "POST");
    await cta!.click();
    expect((await conflict).status()).toBe(409);

    await expect(page.getByText("Ktoś był szybszy i na tę godzinę zabrakło miejsc. Wybierz inny termin.").first()).toBeVisible();
    await shot(page, info, "08-konflikt");
    // nic nie zostało zablokowane ani pobrane dla res-001 na tym slocie
    const mine = (await myBookings(page)).filter((b) => b.resourceId === target!.resourceId && b.startAt === target!.startAt && (b.status === "HOLD" || b.status === "CONFIRMED"));
    expect(mine).toEqual([]);

    if (heldId) await other.post(`/api/v1/bookings/${heldId}/cancel`, { data: { reason: "E2E sprzątanie" }, headers: { Authorization: `Bearer ${token}` } });
    await other.dispose();
    console.expectClean([/409/]);
  });

  test("furtka: Otwórz furtkę → oczekiwanie → sukces dopiero po ACK urządzenia (zegar demo, scenariusz B) @responsive", async ({ page }, info) => {
    await loginAs(page, ACCOUNTS.resident);
    const meta = await (await page.request.get("/api/v1/meta")).json();
    const now = Date.parse(meta.serverNow);
    const active = (await myBookings(page)).find((b) => b.status === "CONFIRMED" && Date.parse(b.startAt) - 15 * 60000 <= now && now < Date.parse(b.endAt));
    test.skip(!active, "Brak aktywnej rezerwacji teraz — uruchom serwer z DEMO_CLOCK_START ze scenariusza B (npm run demo:info).");

    const console = watchConsole(page);
    await page.goto("/moje");
    await expect(page).toHaveURL(/\/app\?s=tickets/);
    await expect(page.getByRole("heading", { level: 1, name: "Moje bilety" })).toBeVisible();
    // aktywna rezerwacja jest w sekcji „Teraz” — jeden dotyk do furtki
    await page.getByRole("button", { name: "Otwórz furtkę" }).first().click();
    await expect(page).toHaveURL(new RegExp(`s=gate&b=`));
    await expect(page.getByText("Możesz wejść")).toBeVisible();
    await shot(page, info, "09-furtka");

    const unlock = page.waitForResponse((r) => r.url().endsWith("/api/v1/access/unlock") && r.request().method() === "POST", { timeout: 15_000 });
    const button = page.getByRole("button", { name: "Otwórz furtkę" }).last();
    await button.click();
    const status = page.getByRole("status").filter({ hasText: /Sprawdzam rezerwację|Polecenie wysłane|Furtka odebrała polecenie|Furtka otwarta/ });
    // brak sukcesu przed ACK: najpierw stan pośredni, przycisk zablokowany (bez wielokrotnych komend)
    await expect(status).toContainText(/Sprawdzam rezerwację|Polecenie wysłane/);
    await expect(page.getByRole("button", { name: /^(Łączę|Otwieram)$/ })).toBeDisabled();
    const commandId = String((await (await unlock).json()).commandId);
    await shot(page, info, "10-oczekiwanie");
    await expect(status).toContainText(/Furtka odebrała polecenie|Furtka otwarta/, { timeout: 20_000 });
    // UI pokazał sukces → serwer MUSI mieć ACK tej komendy
    const st = await (await page.request.get(`/api/v1/access/commands/${commandId}`)).json();
    expect(st.status).toBe("ACKED");
    await shot(page, info, "11-furtka-ack");
    console.expectClean();
  });

  test("stare adresy przekierowują do /app", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/app$/);
    await page.goto("/obiekty/pool-01");
    await expect(page).toHaveURL(/\/app\?s=facility&f=pool-01$/);
    await page.goto("/app/facility/pool-01");
    await expect(page).toHaveURL(/\/app\?s=facility&f=pool-01$/);
    await page.goto("/moje");
    await expect(page).toHaveURL(/\/app\?s=tickets$/);
    await page.goto("/rezerwacja?obiekt=hall-02");
    await expect(page).toHaveURL(/\/app$/);
  });
});
