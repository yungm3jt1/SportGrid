import { expect, test, type Page } from "@playwright/test";
import { startEmulator, type EmulatorHandle } from "../../scripts/esp32-emulator";
import { ACCOUNTS, loginAs, watchConsole } from "./helpers";

/**
 * CONTROL / ESP32 end-to-end: rejestracja przez UI → EMULATOR TESTOWY (nie fizyczny ESP32) mówiący
 * dokładnie protokołem płytki (PLAN §3) → polecenia z panelu → ACK → automatyzacja → błąd → wygaśnięcie → offline.
 *
 * Emulator to narzędzie testowe; UI oznacza go plakietką „EMULATOR”, żeby nie udawał prawdziwej płytki.
 * TTL poleceń i próg offline to domyślne 30 s (run-e2e.ts ich nie skraca), stąd długi timeout.
 */

function startEmu(baseUrl: string, deviceId: string, token: string): EmulatorHandle {
  return startEmulator({ baseUrl, deviceId, deviceToken: token, pollMs: 500, heartbeatMs: 2000, log: () => {} });
}

async function clickAndExpectAck(page: Page, outputKey: string, button: string | RegExp, reported: RegExp) {
  const card = page.getByTestId(`output-${outputKey}`);
  await card.getByRole("button", { name: button, exact: typeof button === "string" }).click();
  const status = card.getByTestId(`cmd-status-${outputKey}`);
  // brak optymistycznego sukcesu: najpierw stan pośredni z serwera, potem ACK
  await expect(status).toHaveText(/Oczekuje na urządzenie|Dostarczono|Potwierdzone przez ESP32/);
  await expect(status).toHaveText("Potwierdzone przez ESP32", { timeout: 15_000 });
  await expect(card.getByTestId(`reported-${outputKey}`)).toContainText(reported, { timeout: 10_000 });
}

test.describe("CONTROL — ESP32 (emulator testowy)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(240_000);

  test("rejestracja → polecenia z ACK → automatyzacja → błąd → wygaśnięcie → offline", async ({ page, baseURL }) => {
    const con = watchConsole(page);
    await loginAs(page, ACCOUNTS.operator);

    // 1) rejestracja przez UI, token jednorazowy odczytany ze strony
    const deviceId = `dev-e2e-esp32-${Date.now().toString(36)}`;
    await page.goto("/operator/devices/register");
    await page.getByLabel("Identyfikator (opcjonalnie)").fill(deviceId);
    await page.getByLabel("Nazwa").fill("ESP32 e2e");
    await page.getByRole("button", { name: "Zarejestruj ESP32" }).click();
    const token = (await page.getByTestId("device-token").textContent())?.trim() ?? "";
    expect(token.length).toBeGreaterThan(10);
    await expect(page.getByText(/Token wyświetlany jednorazowo/)).toBeVisible();

    // 2) emulator protokołu ESP32 przeciwko serwerowi e2e
    const emu = startEmu(baseURL!, deviceId, token);
    try {
      await page.getByRole("link", { name: "Przejdź do sterowania urządzeniem" }).click();
      await expect(page.getByTestId("connectivity")).toContainText("Online", { timeout: 20_000 });
      await expect(page.getByText("EMULATOR").first()).toBeVisible();
      await expect(page.getByTestId("verified-led")).toHaveText("niezweryfikowany (brak czujnika)");

      // 3) LED: Włącz / Wyłącz, serwo: Aktywuj → każde dopiero po ACK
      await clickAndExpectAck(page, "led", "Włącz", /ON/);
      await clickAndExpectAck(page, "led", "Wyłącz", /OFF/);
      await clickAndExpectAck(page, "servo", "Aktywuj serwo (zamek)", /LOCKED|UNLOCKED/);

      // 4) automatyzacja „Uruchom teraz” → run ACKED, LED zgłoszony OFF
      await clickAndExpectAck(page, "led", "Włącz", /ON/);
      await page.getByRole("button", { name: "Dodaj", exact: true }).click();
      await page.getByRole("form", { name: "Nowa automatyzacja" }).getByRole("button", { name: "Dodaj automatyzację" }).click();
      await page.getByRole("button", { name: "Uruchom teraz (test)" }).first().click();
      await expect(page.locator("[data-testid^=automation-]").first().getByText("Potwierdzone przez ESP32").first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("reported-led")).toContainText(/OFF/, { timeout: 10_000 });

      // 5) wymuszony błąd wykonania → FAILED + ramka „nie traktujemy jako wykonane”
      emu.failNext("READBACK_MISMATCH");
      await page.getByTestId("output-led").getByRole("button", { name: "Włącz", exact: true }).click();
      await expect(page.getByTestId("cmd-failure-led")).toContainText("Nie traktujemy polecenia jako wykonanego", { timeout: 15_000 });
      await expect(page.getByTestId("cmd-status-led")).toContainText("Błąd wykonania");
    } finally {
      await emu.stop();
    }

    // 6) emulator zatrzymany → polecenie LED wygasa (TTL 30 s), urządzenie przechodzi w Offline
    await page.getByTestId("output-led").getByRole("button", { name: "Ponów polecenie" }).click();
    await expect(page.getByTestId("cmd-status-led")).toContainText("Oczekuje na urządzenie");
    await expect(page.getByTestId("cmd-status-led")).toContainText("Wygasło", { timeout: 60_000 });
    await expect(page.getByTestId("connectivity")).toContainText("Offline", { timeout: 60_000 });
    await expect(page.getByTestId("offline-box")).toContainText("rzeczywisty stan wyjść nieznany");
    await expect(page.getByTestId("output-servo").getByRole("button", { name: "Aktywuj serwo (zamek)" })).toBeDisabled();

    // 409/410/503 to obsłużone odpowiedzi API, nie błędy aplikacji
    con.expectClean([/Failed to load resource/]);
  });
});
