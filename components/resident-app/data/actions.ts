// Asynchroniczne przepływy: zamówienie (hold → płatność), logowanie DEMO, otwieranie furtki.
// Tu jest cała rozmowa z API, która ZMIENIA dane, oraz jedno miejsce mapowania błędów (mapError).
//
// Dlaczego osobno od store.tsx: reducer i nawigacja są synchroniczne i proste, a te przepływy
// mają await-y, wyścigi (użytkownik zamknął arkusz w trakcie holdu) i sprzątanie (anulowanie holdów).
// Każdy przepływ po każdym await sprawdza, czy nadal jest aktualny — inaczej nadpisałby nowszy stan.

import { getApi, isApiError, newRequestId, userMessage, type Booking, type PayResponse, type User } from "@/lib/client";
import {
  BLIK_BANK_WAIT_MS,
  CARD_PROCESSING_MS,
  CODE_DIGITS,
  DEMO_RESIDENT_ID,
  FREE_BOOKING_MS,
  METHOD_NAMES,
  PHONE_DIGITS,
  SEND_CODE_MS,
  VERIFY_CODE_MS,
  BLIK_DIGITS,
  mockPaymentResult,
  onlyDigits,
  saveDemoPhone,
} from "@/lib/demo";
import { GATE_TAPPABLE, PAY_CAPACITY_TEXT, gateBookingId, gatePhase, groupOf, selectOrder, snapshotOf } from "../state/selectors";
import type { AuthState, GateState, OrderSnapshot, PayMethod, PayState, ResidentState } from "../state/types";
import type { ResidentAction } from "../state/store";
import type { ResidentData } from "./useResidentData";

// =====================================================================================
// Stany "zerowe" — wspólne dla store i przepływów
// =====================================================================================

export const PAY_RESET: PayState = {
  step: "none",
  method: 0,
  blik: "",
  bookingIds: [],
  holdExpiresAt: null,
  error: null,
  snapshot: null,
};

export const AUTH_RESET: AuthState = { step: "none", then: "order", phone: "", code: "", error: null };

export const GATE_RESET: GateState = { step: "idle", commandId: null, reason: null };

/** Komunikat serwera dla 410 HOLD_EXPIRED — używamy go też, gdy licznik dojdzie do zera po stronie klienta. */
export const HOLD_EXPIRED_TEXT = "Blokada terminu wygasła — wybierz termin ponownie";

// =====================================================================================
// Mapowanie błędów API → zachowanie UI (jedna funkcja, ARCH "Mapowanie błędów")
// =====================================================================================

/** Polskie teksty powodów odmowy z backendu (details.reason przy 403 / reason komendy). */
export const GRANT_REASON_TEXT: Record<string, string> = {
  // Tekst prototypu dla "Odmowa dostępu" — szkoła zajęła obiekt.
  SCHOOL_POLICY_BLOCK: "Obiekt jest teraz zajęty przez szkołę. Twoja rezerwacja pozostaje ważna.",
  GRANT_NOT_FOUND: "Brak uprawnienia dostępu dla tej rezerwacji.",
  GRANT_REVOKED: "Uprawnienie zostało odwołane.",
  BOOKING_NOT_ACTIVE: "Rezerwacja nie jest aktywna.",
  NOT_YET_VALID: "Bilet nie jest jeszcze ważny.",
  GRANT_EXPIRED: "Bilet wygasł.",
  WRONG_FACILITY: "To urządzenie należy do innego obiektu.",
  WRONG_ZONE: "Bilet nie obejmuje tej strefy.",
  FACILITY_UNAVAILABLE: "Obiekt jest niedostępny.",
};

/** Powody FAILED/EXPIRED komendy, które oznaczają problem z urządzeniem (→ "Furtka nie odpowiada"). */
const DEVICE_REASONS = new Set(["NO_ACK_BEFORE_TTL", "NOT_DELIVERED_BEFORE_TTL", "DEVICE_FAILURE", "ACK_AFTER_TTL"]);

export type MappedError =
  /** Ktoś zajął miejsca → arkusz płatności w kroku "capacity". */
  | { kind: "capacity"; message: string }
  /** Blokada wygasła → zamknij płatność, wróć do sekcji Termin. */
  | { kind: "holdExpired"; message: string }
  | { kind: "gateOffline"; message: string }
  | { kind: "gateDenied"; message: string }
  | { kind: "gateExpired"; message: string }
  | { kind: "gateEarly"; message: string }
  /** 401 — sesja wygasła. */
  | { kind: "auth"; message: string }
  /** Wszystko inne: pokaż userMessage(e) z role="alert". */
  | { kind: "other"; message: string };

/** Tłumaczy błąd z lib/client (ApiError) na decyzję UI. Nie-ApiError (np. sieć) → "other". */
export function mapError(e: unknown): MappedError {
  if (!isApiError(e)) return { kind: "other", message: userMessage(e) };
  const reason = typeof e.details?.reason === "string" ? e.details.reason : null;
  switch (e.code) {
    case "SLOT_TAKEN":
      return { kind: "capacity", message: PAY_CAPACITY_TEXT };
    case "CAPACITY_EXCEEDED":
      // Z remainingCapacity = zabrakło miejsc w slocie; bez = grupa większa niż limit obiektu (inny problem).
      return e.details && "remainingCapacity" in e.details
        ? { kind: "capacity", message: PAY_CAPACITY_TEXT }
        : { kind: "other", message: userMessage(e) };
    case "HOLD_EXPIRED":
      return { kind: "holdExpired", message: HOLD_EXPIRED_TEXT };
    case "DEVICE_OFFLINE":
      return { kind: "gateOffline", message: "Furtka nie odpowiada" };
    case "COMMAND_EXPIRED":
      return { kind: "gateExpired", message: GRANT_REASON_TEXT.GRANT_EXPIRED };
    case "FORBIDDEN":
      if (reason === "NOT_YET_VALID") return { kind: "gateEarly", message: GRANT_REASON_TEXT.NOT_YET_VALID };
      if (reason === "GRANT_EXPIRED") return { kind: "gateExpired", message: GRANT_REASON_TEXT.GRANT_EXPIRED };
      if (reason) return { kind: "gateDenied", message: GRANT_REASON_TEXT[reason] ?? userMessage(e) };
      return { kind: "other", message: userMessage(e) };
    case "UNAUTHENTICATED":
      return { kind: "auth", message: userMessage(e) };
    default:
      return { kind: "other", message: userMessage(e) };
  }
}

// =====================================================================================
// Kontekst przepływów (wstrzykiwany przez store.tsx)
// =====================================================================================

export interface FlowSession {
  user: User | null;
  login: (userId: string) => Promise<User>;
  logout: () => Promise<void>;
}

export interface FlowCtx {
  /** ZAWSZE świeży stan (store aktualizuje ref synchronicznie przy dispatch) — bez starych domknięć. */
  get: () => ResidentState;
  dispatch: (a: ResidentAction) => void;
  data: () => ResidentData;
  session: () => FlowSession;
  /** Wspólny timer prototypu: nowe later()/wait() anuluje poprzednie (np. "Wstecz" w trakcie). */
  later: (fn: () => void, ms: number) => void;
  /** Jak later, ale jako obietnica: true = minął czas, false = anulowano. */
  wait: (ms: number) => Promise<boolean>;
  cancelLater: () => void;
  toast: (text: string) => void;
}

/** Zwykłe opóźnienie (nie anuluje wspólnego timera — do minimalnych czasów animacji). */
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createFlows(ctx: FlowCtx) {
  const api = getApi();
  /** Trwający hold — "Zapłać" może zostać kliknięte, zanim serwer odpowie. */
  let holdTask: Promise<Booking[]> | null = null;
  /** Zwiększany przy każdym nowym otwieraniu furtki / zamknięciu ekranu — stary polling sam się kończy. */
  let gateToken = 0;

  const setPay = (patch: Partial<PayState>) => ctx.dispatch({ type: "pay", patch });
  const setAuth = (patch: Partial<AuthState>) => ctx.dispatch({ type: "auth", patch });
  const setGate = (patch: Partial<GateState>) => ctx.dispatch({ type: "gate", patch });

  /** Zwalnia holdy w tle (best effort): po 15 min i tak wygasną same. */
  function release(ids: string[]) {
    for (const id of ids) api.cancel(id, "Zamówienie przerwane w aplikacji").catch(() => undefined);
  }

  /** Jeden hold na slot (backend: hold = dokładnie jeden slot). Gdy któryś padnie — cofamy utworzone. */
  async function placeHolds(snap: OrderSnapshot): Promise<Booking[]> {
    const created: Booking[] = [];
    try {
      for (const s of snap.slots) {
        const r = await api.hold(
          {
            resourceId: snap.resourceId,
            startAt: s.startAt,
            endAt: s.endAt,
            partySize: snap.partySize,
            ...(snap.groupId ? { groupId: snap.groupId } : {}),
          },
          newRequestId(),
        );
        created.push(r.booking);
      }
      return created;
    } catch (e) {
      release(created.map((b) => b.id));
      throw e;
    }
  }

  /** Płaci każdą rezerwację osobno — nowy klucz idempotencji na każdą próbę (ponowienie po błędzie to nowa akcja). */
  async function payAll(ids: string[], result: "SUCCESS" | "FAILURE"): Promise<PayResponse[]> {
    const out: PayResponse[] = [];
    for (const id of ids) out.push(await api.pay(id, result, newRequestId()));
    return out;
  }

  /** Sukces: wrzuć rezerwacje i bilety do danych od razu (bez czekania na GET) i pokaż "potwierdzone". */
  function complete(snap: OrderSnapshot, res: PayResponse[], methodLabel: string) {
    const d = ctx.data();
    d.mergeBookings(res.map((r) => r.booking));
    for (const r of res) if (r.ticket) d.putTicket(r.ticket);
    const s = ctx.get();
    ctx.dispatch({
      type: "patch",
      patch: {
        screen: "confirmed",
        pay: PAY_RESET,
        order: { ...s.order, slotStarts: [] },
        lastOrder: {
          bookingIds: res.map((r) => r.booking.id),
          facilityId: snap.facilityId,
          exclusive: snap.exclusive,
          methodLabel,
          startAt: snap.displayStartAt,
          endAt: snap.displayEndAt,
          partySize: snap.partySize,
          totalGrosze: snap.totalGrosze,
          ymd: snap.ymd,
        },
      },
    });
    d.refreshAvailability();
    d.refreshBookings();
  }

  /** Blokada wygasła: zamykamy płatność, czyścimy wybór terminu i mówimy dlaczego. */
  function holdExpiredReset(message: string) {
    const s = ctx.get();
    ctx.dispatch({ type: "patch", patch: { pay: { ...PAY_RESET, error: message }, order: { ...s.order, slotStarts: [] } } });
    ctx.toast(message);
    ctx.data().refreshAvailability();
  }

  /** Błąd przy zakładaniu holdu. `sheet` = arkusz płatności jest otwarty (płatne zamówienie). */
  function failOrder(e: unknown, sheet: boolean) {
    const m = mapError(e);
    if (m.kind === "holdExpired") return holdExpiredReset(m.message);
    ctx.data().refreshAvailability();
    if (m.kind === "capacity") {
      if (sheet) setPay({ step: "capacity", error: null, bookingIds: [], holdExpiresAt: null });
      else {
        setPay({ ...PAY_RESET, error: m.message });
        ctx.toast(m.message);
      }
      return;
    }
    // Np. limit 3 aktywnych blokad, obiekt tylko dla grup, sieć: zamykamy arkusz i pokazujemy powód.
    setPay({ ...PAY_RESET, error: m.message });
    ctx.toast(m.message);
  }

  /** Błąd przy płaceniu. */
  function failPay(e: unknown) {
    const m = mapError(e);
    if (m.kind === "holdExpired") return holdExpiredReset(m.message);
    if (m.kind === "capacity") return setPay({ step: "capacity", error: null });
    setPay({ step: "failed", error: m.message });
  }

  // --------------------------------------------------------------------- zamówienie

  /** CTA "Kup …" / "Zarezerwuj …": bez konta → logowanie (potem kontynuacja), z kontem → hold. */
  function startOrder() {
    const s = ctx.get();
    if (s.pay.step !== "none") return; // m.in. "Rezerwujemy" — prototyp ignoruje kolejne kliknięcia
    const o = selectOrder(s, ctx.data());
    if (!o || o.ctaOff) return;
    if (!ctx.session().user) {
      setAuth({ ...AUTH_RESET, step: "phone", then: "order" });
      return;
    }
    void proceedOrder();
  }

  /** Właściwe zamówienie. `user` przekazujemy prosto z logowania, bo ref sesji odświeży się dopiero po renderze. */
  async function proceedOrder(user?: User) {
    const s = ctx.get();
    const o = selectOrder(s, ctx.data());
    if (!o || o.ctaOff) return;
    const u = user ?? ctx.session().user;
    const snap = snapshotOf(o, s.filters.party, u?.groupId ?? undefined);
    if (!snap) return;

    if (o.free) {
      // Bezpłatnie: bez arkusza — spinner "Rezerwujemy" min. 700 ms, potem od razu potwierdzenie.
      // Backend i tak wymaga POST /pay (SUCCESS) także dla 0 zł.
      setPay({ ...PAY_RESET, step: "free", snapshot: snap });
      const t0 = Date.now();
      try {
        const booked = await placeHolds(snap);
        if (ctx.get().pay.snapshot !== snap) return release(booked.map((b) => b.id));
        const res = await payAll(
          booked.map((b) => b.id),
          "SUCCESS",
        );
        const rest = FREE_BOOKING_MS - (Date.now() - t0);
        if (rest > 0) await sleep(rest);
        if (ctx.get().pay.snapshot !== snap) {
          // Użytkownik wyszedł w trakcie — rezerwacja już jest potwierdzona, więc tylko odświeżamy listę.
          ctx.data().refreshBookings();
          return;
        }
        complete(snap, res, "");
      } catch (e) {
        if (ctx.get().pay.snapshot === snap) failOrder(e, false);
      }
      return;
    }

    // Płatnie: arkusz otwiera się od razu (jak w prototypie), hold dzieje się w tle.
    setPay({ ...PAY_RESET, step: "method", method: s.pay.method, snapshot: snap });
    const task = placeHolds(snap);
    holdTask = task;
    task.then(
      (booked) => {
        // Arkusz zamknięto, zanim serwer odpowiedział → oddajemy miejsca.
        if (ctx.get().pay.snapshot !== snap) return release(booked.map((b) => b.id));
        const expires = booked
          .map((b) => b.holdExpiresAt)
          .filter((x): x is string => Boolean(x))
          .sort()[0];
        setPay({ bookingIds: booked.map((b) => b.id), holdExpiresAt: expires ?? null });
      },
      (e: unknown) => {
        if (ctx.get().pay.snapshot === snap) failOrder(e, true);
      },
    );
  }

  function pickMethod(method: PayMethod) {
    const p = ctx.get().pay;
    if (p.step === "processing" || p.step === "bank") return;
    setPay({ method, step: p.step === "failed" ? "method" : p.step, error: null });
  }

  function setBlik(raw: string) {
    setPay({ blik: onlyDigits(raw, BLIK_DIGITS) });
  }

  /** Główny przycisk arkusza płatności — maszyna stanów z prototypu `pay()`. */
  async function submitPay() {
    const p = ctx.get().pay;
    if (p.step === "processing" || p.step === "bank") return;
    if (p.step === "capacity") return closePay(true); // "Zmień termin"
    if (p.step === "blik") {
      if (p.blik.length < BLIK_DIGITS) return;
      setPay({ step: "bank", error: null });
      if (!(await ctx.wait(BLIK_BANK_WAIT_MS))) return;
      // DEMO: kod "000000" = odrzucona płatność (lib/demo/payment.ts).
      return finishPay(mockPaymentResult(0, p.blik));
    }
    if (p.method === 0) return setPay({ step: "blik", blik: "", error: null }); // "Dalej" → kod BLIK
    setPay({ step: "processing", error: null });
    if (!(await ctx.wait(CARD_PROCESSING_MS))) return;
    return finishPay("SUCCESS");
  }

  async function finishPay(result: "SUCCESS" | "FAILURE") {
    const snap = ctx.get().pay.snapshot;
    if (!snap) return;
    // Hold mógł jeszcze trwać — czekamy na niego zamiast płacić "w próżnię".
    if (ctx.get().pay.bookingIds.length === 0 && holdTask) await holdTask.catch(() => undefined);
    const ids = ctx.get().pay.bookingIds;
    if (ctx.get().pay.snapshot !== snap || ids.length === 0) return;
    try {
      const res = await payAll(ids, result);
      if (ctx.get().pay.snapshot !== snap) return;
      // FAILURE to HTTP 200 z rezerwacją nadal w HOLD — błąd rozpoznajemy po statusie, nie po wyjątku.
      if (res.some((r) => r.booking.status !== "CONFIRMED")) return setPay({ step: "failed", error: null });
      complete(snap, res, METHOD_NAMES[ctx.get().pay.method]);
    } catch (e) {
      if (ctx.get().pay.snapshot === snap) failPay(e);
    }
  }

  /** Zamknięcie arkusza (tło / "Zmień termin"): oddaj miejsca. W trakcie płacenia nie da się zamknąć. */
  function closePay(changeTerm = false) {
    const s = ctx.get();
    if (s.pay.step === "processing" || s.pay.step === "bank") return;
    release(s.pay.bookingIds);
    ctx.dispatch({
      type: "patch",
      patch: { pay: PAY_RESET, order: changeTerm ? { ...s.order, slotStarts: [] } : s.order },
    });
    if (changeTerm) ctx.data().refreshAvailability();
  }

  /** Wyjście z obiektu/aplikacji z otwartym arkuszem: oddaj miejsca (wołane przez back/goHome). */
  function abandonOrder() {
    const p = ctx.get().pay;
    if (p.bookingIds.length && p.step !== "free") release(p.bookingIds);
  }

  /** Licznik holdu doszedł do zera (timer w store). Trwającej płatności nie przerywamy — zdecyduje serwer (410). */
  function holdExpired() {
    const p = ctx.get().pay;
    if (p.step === "method" || p.step === "blik" || p.step === "failed" || p.step === "capacity") {
      holdExpiredReset(HOLD_EXPIRED_TEXT);
    }
  }

  // --------------------------------------------------------------------- logowanie (DEMO SMS)

  function setPhone(raw: string) {
    if (ctx.get().auth.step !== "phone") return;
    setAuth({ phone: onlyDigits(raw, PHONE_DIGITS), error: null });
  }

  function sendCode() {
    const a = ctx.get().auth;
    if (a.phone.length !== PHONE_DIGITS || a.step !== "phone") return;
    setAuth({ step: "sending", error: null });
    ctx.later(() => setAuth({ step: "code", code: "" }), SEND_CODE_MS);
  }

  /** Czwarta cyfra uruchamia weryfikację automatycznie (bez przycisku — jak w prototypie). */
  function setCode(raw: string) {
    const a = ctx.get().auth;
    if (a.step !== "code") return;
    const code = onlyDigits(raw, CODE_DIGITS);
    if (code.length < CODE_DIGITS) return setAuth({ code, error: null });
    setAuth({ code, step: "verifying", error: null });
    ctx.later(() => void verify(), VERIFY_CODE_MS);
  }

  async function verify() {
    const a = ctx.get().auth;
    if (a.step !== "verifying") return;
    let user: User;
    try {
      // DEMO: dowolny kod loguje na konto mieszkańca z seeda (POST /auth/demo-login).
      user = await ctx.session().login(DEMO_RESIDENT_ID);
    } catch (e) {
      setAuth({ step: "code", code: "", error: userMessage(e) });
      return;
    }
    saveDemoPhone(a.phone);
    ctx.dispatch({ type: "patch", patch: { userPhone: a.phone } });
    setAuth({ step: "none", error: null });
    ctx.toast("Zalogowano");
    if (a.then === "order") void proceedOrder(user);
  }

  /** "Zmień numer". */
  function backToPhone() {
    if (ctx.get().auth.step !== "code") return;
    setAuth({ step: "phone", phone: "", code: "", error: null });
  }

  /** Tło arkusza logowania — nie w trakcie wysyłania/sprawdzania. */
  function closeAuth() {
    const step = ctx.get().auth.step;
    if (step !== "phone" && step !== "code") return;
    ctx.cancelLater();
    setAuth({ step: "none", error: null });
  }

  function loginFromProfile() {
    setAuth({ ...AUTH_RESET, step: "phone", then: "profile" });
  }

  async function logout() {
    await ctx.session().logout();
    saveDemoPhone(null);
    ctx.dispatch({ type: "patch", patch: { userPhone: null } });
    ctx.toast("Wylogowano");
  }

  // --------------------------------------------------------------------- furtka

  /** Odmowa/porażka komendy → stan furtki. Powody urządzenia = "nie odpowiada", powody uprawnień = odmowa. */
  function applyGateReason(reason: string | null | undefined) {
    if (reason === "NOT_YET_VALID") return setGate({ step: "early", reason: null });
    if (reason === "GRANT_EXPIRED") return setGate({ step: "expired", reason: null });
    if (reason && GRANT_REASON_TEXT[reason]) return setGate({ step: "denied", reason: GRANT_REASON_TEXT[reason] });
    if (!reason || DEVICE_REASONS.has(reason)) return setGate({ step: "offline", reason: null });
    setGate({ step: "denied", reason });
  }

  /**
   * "Otwórz furtkę": POST /access/unlock → polling GET /access/commands/:id co 500 ms (max ~16 s).
   * Sukces pokazujemy DOPIERO po ACK; "Furtka otwarta" tylko gdy czujnik zgłosił OPEN.
   */
  async function gateOpen() {
    const s = ctx.get();
    const d = ctx.data();
    const now = d.serverNow();
    const phase = gatePhase(s, d, now);
    if (!phase || !GATE_TAPPABLE.has(phase)) return;
    const g = groupOf(s.ticketBookingId, d);
    if (!g) return;
    const bookingId = gateBookingId(g, now);
    const token = ++gateToken;
    ctx.cancelLater(); // np. reset po 6 s z poprzedniego otwarcia
    const alive = () => token === gateToken && ctx.get().screen === "gate";

    setGate({ step: "connecting", commandId: null, reason: null });
    try {
      // "Łączę" trwa min. 800 ms (prototyp) — szybka odpowiedź nie powinna mignąć.
      const [devs] = await Promise.all([api.devices({ facilityId: g.facilityId }), sleep(800)]);
      if (!alive()) return;
      const ticket = d.tickets.get(bookingId) ?? (await d.loadTicket(bookingId).catch(() => undefined));
      const unlockable = devs.items.filter((x) => x.capabilities.includes("UNLOCK"));
      // Preferujemy urządzenie w strefie, którą obejmuje bilet (sala SP 104 ma wejście główne i fitness).
      const device = unlockable.find((x) => ticket?.authorizedZoneIds.includes(x.zoneId)) ?? unlockable[0];
      if (!alive()) return;
      if (!device) return setGate({ step: "offline", reason: null });

      const res = await api.unlock({ bookingId, deviceId: device.id, requestId: newRequestId() });
      if (!alive()) return;
      setGate({ step: "opening", commandId: res.commandId });

      const deadline = Date.now() + 16_000;
      while (Date.now() < deadline) {
        await sleep(500);
        if (!alive()) return;
        let st;
        try {
          st = await api.command(res.commandId);
        } catch {
          continue; // chwilowy błąd sieci — pytamy dalej do terminu
        }
        if (!alive()) return;
        if (st.status === "ACKED") {
          try {
            navigator.vibrate?.(30);
          } catch {
            /* brak wibracji (desktop/iOS) */
          }
          setGate({ step: st.reportedDoorState === "OPEN" ? "open" : "acked" });
          // Po 6 s przycisk wraca do "Otwórz furtkę" (prototyp).
          ctx.later(() => {
            if (token === gateToken) setGate({ step: "idle", commandId: null, reason: null });
          }, 6000);
          return;
        }
        if (st.status === "FAILED" || st.status === "EXPIRED") return applyGateReason(st.reason);
      }
      if (alive()) setGate({ step: "offline", reason: null });
    } catch (e) {
      if (!alive()) return;
      const m = mapError(e);
      if (m.kind === "gateOffline") return setGate({ step: "offline", reason: null });
      if (m.kind === "gateEarly") return setGate({ step: "early", reason: null });
      if (m.kind === "gateExpired") return setGate({ step: "expired", reason: null });
      setGate({ step: "denied", reason: m.message });
    }
  }

  /** Zatrzymuje polling furtki (zamknięcie nakładki). */
  function stopGate() {
    gateToken++;
  }

  return {
    startOrder,
    proceedOrder,
    pickMethod,
    setBlik,
    submitPay,
    closePay,
    abandonOrder,
    holdExpired,
    setPhone,
    sendCode,
    setCode,
    backToPhone,
    closeAuth,
    loginFromProfile,
    logout,
    gateOpen,
    stopGate,
  };
}

export type Flows = ReturnType<typeof createFlows>;
