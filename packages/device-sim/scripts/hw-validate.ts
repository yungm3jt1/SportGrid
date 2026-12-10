/**
 * Półautomatyczna walidacja FIZYCZNEGO urządzenia SmartGate (ESP32) z prawdziwym backendem.
 * Skrypt steruje API (unlock, status komend, stan urządzenia) i pyta człowieka o to, co widać na stanowisku
 * (np. „czy dioda mrugnęła dokładnie raz?”). Wynik: JSON z PASS / FAIL / SKIPPED / NOT_CONFIRMED.
 *
 *   node scripts/hw-validate.ts --base http://localhost:3000 --device dev-hall-02-entrance \
 *        --user res-001 --booking <bookingId z npm run demo:info> [--out wynik.json] [--yes]
 *
 * Wymaga: serwer z DEMO_MODE=true i DEMO_CLOCK_START w oknie ważności biletu (npm run demo:info, scenariusz B),
 * urządzenie z adapterem HTTP_POLL i wgranym firmware (edge/esp32). Tokeny nie są wypisywane.
 * --yes: tryb bez pytań (potwierdzenia wzrokowe = NOT_CONFIRMED).
 */
import { createInterface } from 'node:readline/promises';
import { writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const arg = (n: string, d?: string) => {
  const i = argv.indexOf(n);
  return i >= 0 ? argv[i + 1] : d;
};
const BASE = (arg('--base', 'http://localhost:3000') as string).replace(/\/+$/, '');
const DEVICE = arg('--device') as string;
const USER = arg('--user') as string;
const BOOKING = arg('--booking') as string;
const NON_INTERACTIVE = argv.includes('--yes');
if (!DEVICE || !USER || !BOOKING) {
  console.error('Wymagane: --device, --user, --booking (zob. nagłówek pliku)');
  process.exit(2);
}

type Status = 'PASS' | 'FAIL' | 'SKIPPED' | 'NOT_CONFIRMED';
const results: { id: string; title: string; status: Status; detail: string; at: string }[] = [];
const record = (id: string, title: string, status: Status, detail = '') => {
  results.push({ id, title, status, detail, at: new Date().toISOString() });
  console.log(`  [${status}] ${id} ${title}${detail ? ` — ${detail}` : ''}`);
};
const rl = createInterface({ input: process.stdin, output: process.stdout });
async function ask(q: string): Promise<boolean | null> {
  if (NON_INTERACTIVE) return null;
  const a = (await rl.question(`  ? ${q} [t/n/s=pomiń] `)).trim().toLowerCase();
  return a === 's' ? null : a.startsWith('t') || a.startsWith('y');
}
async function pause(msg: string) {
  if (!NON_INTERACTIVE) await rl.question(`  >> ${msg} — naciśnij Enter, gdy gotowe `);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const login = async (userId: string) => {
  const r = await api('POST', '/auth/demo-login', undefined, { userId });
  if (r.status !== 200) throw new Error(`demo-login ${userId}: HTTP ${r.status}`);
  return r.body.token as string;
};
const deviceState = async (op: string) => ((await api('GET', '/devices', op)).body?.items ?? []).find((d: any) => d.id === DEVICE);
async function waitStatus(token: string, commandId: string, timeoutMs: number, final = ['ACKED', 'FAILED', 'EXPIRED']) {
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < timeoutMs) {
    last = (await api('GET', `/access/commands/${commandId}`, token)).body?.status ?? '?';
    if (final.includes(last)) return { status: last, ms: Date.now() - t0 };
    await sleep(250);
  }
  return { status: last, ms: Date.now() - t0 };
}
const visual = async (id: string, title: string, q: string) => {
  const a = await ask(q);
  record(id, title, a === null ? 'NOT_CONFIRMED' : a ? 'PASS' : 'FAIL', a === null ? 'brak potwierdzenia wzrokowego' : '');
};

async function main() {
  console.log(`\nWalidacja sprzętu SmartGate — urządzenie ${DEVICE}, API ${BASE}\n`);
  const meta = (await api('GET', '/meta')).body;
  console.log(`  dane: ${meta?.dataSource}, zegar: ${meta?.clockMode}, serverNow: ${meta?.serverNow}`);
  const op = await login('operator-01');
  const user = await login(USER);

  // H1: urządzenie widoczne, HTTP_POLL, heartbeat (uwierzytelnione odpytywanie po stronie płytki)
  const dev = await deviceState(op);
  if (!dev) record('H1', 'urządzenie istnieje', 'FAIL', 'brak w /devices');
  else {
    record('H1', 'urządzenie HTTP_POLL online (heartbeat z tokenem urządzenia przyjęty)', dev.adapter === 'HTTP_POLL' && dev.online ? 'PASS' : 'FAIL', `adapter=${dev.adapter} online=${dev.online} lastSeenAt=${dev.lastSeenAt}`);
  }
  // H2: serwer odrzuca nieuwierzytelnione odpytywanie
  const bad = await api('GET', `/devices/${DEVICE}/commands/next`, 'invalid-token-for-validation');
  record('H2', 'odpytywanie bez ważnego tokenu odrzucone', bad.status === 401 ? 'PASS' : 'FAIL', `HTTP ${bad.status}`);

  // H3: ważna komenda → jeden impuls → ACK
  const rid = `hw-${Date.now()}`;
  const u = await api('POST', '/access/unlock', user, { bookingId: BOOKING, deviceId: DEVICE, requestId: rid });
  if (u.status !== 202) record('H3', 'unlock 202', 'FAIL', `HTTP ${u.status} ${JSON.stringify(u.body?.error ?? {})}`);
  else {
    const s = await waitStatus(user, u.body.commandId, 20_000);
    record('H3', 'komenda → ACK z urządzenia', s.status === 'ACKED' ? 'PASS' : 'FAIL', `status=${s.status} po ${s.ms} ms`);
    await visual('H3v', 'dokładnie jeden impuls', 'Czy element (dioda) zadziałał DOKŁADNIE RAZ?');
    // H4: ponowienie tym samym requestId nie tworzy nowej komendy ani impulsu
    const again = await api('POST', '/access/unlock', user, { bookingId: BOOKING, deviceId: DEVICE, requestId: rid });
    record('H4', 'ponowienie requestId → ta sama komenda', again.body?.commandId === u.body.commandId ? 'PASS' : 'FAIL', `commandId ${again.body?.commandId === u.body.commandId ? 'identyczny' : 'inny'}`);
    await sleep(5000);
    await visual('H4v', 'brak drugiego impulsu', 'Przez ostatnie 5 s element NIE zadziałał ponownie?');
  }

  // H5: stan urządzenia (czujnik drzwi, jeśli jest)
  const caps: string[] = (await deviceState(op))?.capabilities ?? [];
  if (!caps.includes('DOOR_SENSOR')) record('H5', 'raport stanu drzwi', 'SKIPPED', 'urządzenie bez DOOR_SENSOR — ACK potwierdza tylko impuls');
  else if (NON_INTERACTIVE) record('H5', 'raport stanu drzwi', 'SKIPPED', 'wymaga działania człowieka');
  else {
    await pause('Otwórz drzwi/kontaktron');
    await sleep(6000);
    const o = (await deviceState(op))?.doorState;
    await pause('Zamknij drzwi/kontaktron');
    await sleep(6000);
    const c = (await deviceState(op))?.doorState;
    record('H5', 'raport stanu drzwi w heartbeat', o === 'OPEN' && c === 'CLOSED' ? 'PASS' : 'FAIL', `otwarte→${o}, zamknięte→${c}`);
  }

  // H6: utrata sieci → komenda wygasa, brak impulsu po powrocie sieci
  if (NON_INTERACTIVE) record('H6', 'utrata sieci i TTL', 'SKIPPED', 'wymaga działania człowieka');
  else {
    await pause('Odłącz płytkę od sieci (wyłącz punkt dostępowy lub odłącz zasilanie routera demo), NIE resetuj płytki');
    const n = await api('POST', '/access/unlock', user, { bookingId: BOOKING, deviceId: DEVICE, requestId: `hw-net-${Date.now()}` });
    if (n.status === 503) record('H6', 'urządzenie offline → 503 (brak fałszywego sukcesu)', 'PASS', 'backend uznał urządzenie za offline');
    else if (n.status === 202) {
      const s = await waitStatus(user, n.body.commandId, 25_000);
      record('H6', 'komenda bez sieci wygasa (TTL)', ['EXPIRED', 'FAILED'].includes(s.status) ? 'PASS' : 'FAIL', `status=${s.status}`);
    } else record('H6', 'utrata sieci', 'FAIL', `HTTP ${n.status}`);
    await pause('Przywróć sieć');
    await sleep(15_000);
    await visual('H6v', 'brak impulsu po powrocie sieci', 'Po przywróceniu sieci element NIE zadziałał?');
    const back = await deviceState(op);
    record('H6b', 'urządzenie wraca online (heartbeat)', back?.online ? 'PASS' : 'FAIL', `online=${back?.online}`);
  }

  // H7: restart → stan bezpieczny, brak powtórzenia starej komendy
  if (NON_INTERACTIVE) record('H7', 'restart', 'SKIPPED', 'wymaga działania człowieka');
  else {
    await pause('Naciśnij RESET/EN na płytce');
    await sleep(15_000);
    await visual('H7v', 'po restarcie brak impulsu wykonawczego (poza 3 mrugnięciami selftestu LED, jeśli włączony)', 'Po restarcie element pozostał w stanie spoczynku (bez impulsu od komendy)?');
    const after = await deviceState(op);
    record('H7', 'urządzenie online po restarcie', after?.online ? 'PASS' : 'FAIL', `lastSeenAt=${after?.lastSeenAt}`);
  }

  rl.close();
  const summary = {
    kind: 'PHYSICAL_HARDWARE_VALIDATION',
    device: DEVICE,
    api: BASE,
    serverClock: meta?.clockMode,
    finishedAt: new Date().toISOString(),
    counts: Object.fromEntries((['PASS', 'FAIL', 'SKIPPED', 'NOT_CONFIRMED'] as Status[]).map((s) => [s, results.filter((r) => r.status === s).length])),
    results,
  };
  const out = arg('--out');
  if (out) writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(`\n${JSON.stringify(summary.counts)}${out ? ` → ${out}` : ''}\n`);
  process.exit(results.some((r) => r.status === 'FAIL') ? 1 : 0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
