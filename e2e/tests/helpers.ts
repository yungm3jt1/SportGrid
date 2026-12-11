import { expect, type Page } from "@playwright/test";

/** Konta demo z seeda (lib/contracts/ids.ts — DEMO_IDS.users). */
export const ACCOUNTS = {
  resident: "res-001",
  groupLeader: "res-002",
  school: "school-04-admin",
  operator: "operator-01",
  municipal: "municipal-01",
} as const;

/** Logowanie demo przez API (cookie sesji trafia do kontekstu przeglądarki). */
export async function loginAs(page: Page, userId: string) {
  const res = await page.request.post("/api/v1/auth/demo-login", { data: { userId } });
  expect(res.ok(), `demo-login ${userId}: ${res.status()}`).toBeTruthy();
}

/** Zbiera błędy konsoli i nieobsłużone wyjątki — główne ekrany muszą być „czyste”. */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return {
    errors,
    /** pomija oczekiwane odpowiedzi 4xx, które UI obsługuje (np. 409 w teście konfliktu) */
    expectClean(allow: RegExp[] = []) {
      const real = errors.filter((e) => !allow.some((r) => r.test(e)));
      expect(real, real.join("\n")).toEqual([]);
    },
  };
}

/** Brak poziomego scrolla strony (tabele/harmonogramy mają własny kontener). */
export async function expectNoHorizontalScroll(page: Page) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const overflow = document.documentElement.scrollWidth - vw;
    // najgłębsze elementy wystające poza ekran (pomijamy kontenery z celowym overflow-x)
    const culprits = [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > vw + 1 && !el.closest("[class*=overflow-x-auto],[class*=overflow-x-scroll]"))
      .filter((el) => ![...el.children].some((c) => c.getBoundingClientRect().right > vw + 1))
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} → ${Math.round(el.getBoundingClientRect().right)}px`);
    return { overflow, culprits };
  });
  expect(r.overflow, `poziomy scroll strony ${page.url()}: ${r.culprits.join(" | ")}`).toBeLessThanOrEqual(1);
}

/**
 * Pierwszy wolny termin w karcie obiektu, sprawdzając kolejne dni (Dziś → +6).
 * Czeka na jawny stan karty (terminy albo „Brak wolnych terminów”), bez `networkidle`.
 */
export async function findSlotInCard(page: Page, facilityId: string) {
  const card = page.getByTestId(`facility-${facilityId}`);
  // odkrywanie: radiogroup z przyciskami dni; strona obiektu: fieldset z polami radio
  const days = page.getByRole("radiogroup", { name: "Dzień" }).or(page.getByRole("group", { name: "Dzień" })).first().getByRole("radio");
  for (let i = 0; i < 7; i++) {
    if (i > 0) await days.nth(i).click({ force: true });
    const slot = card.getByTestId("slot").first();
    await expect(slot.or(card.getByText(/Brak wolnych terminów/))).toBeVisible();
    if (await slot.isVisible()) return slot;
  }
  throw new Error(`Brak wolnych terminów w ${facilityId} w ciągu 7 dni`);
}

/**
 * Ekran gotowy: nagłówek h1, a na starcie aplikacji mieszkańca (/app — mapa + arkusz, bez h1)
 * przycisk wyszukiwarki „Szukaj obiektu lub sportu”.
 */
export async function expectScreenReady(page: Page) {
  await expect(page.locator("h1").or(page.getByRole("button", { name: "Szukaj obiektu lub sportu" })).first()).toBeVisible();
}
