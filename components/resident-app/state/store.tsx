"use client";

// Jeden store aplikacji mieszkańca: useReducer + Context.
// - reducer = proste "łaty" (patch) na stan — cała logika siedzi w akcjach, nie w reducerze,
// - `actions` są stabilne (tworzone raz w useMemo) i czytają świeży stan z refa,
//   więc ekrany mogą je przekazywać do memo-komponentów bez ponownych renderów,
// - jeden wspólny timer "later" jak w prototypie: każde nowe later() anuluje poprzednie,
//   a "Wstecz" anuluje wszystko, co było zaplanowane (np. reveal po 560 ms).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import { usePublicSession } from "@/components/auth/PublicSession";
import { DEMO_FALLBACK_PHONE, LANE_MAX_PEOPLE, LANE_OFF_PARTY, readDemoPhone } from "@/lib/demo";
import { AUTH_RESET, GATE_RESET, PAY_RESET, createFlows, type FlowSession } from "../data/actions";
import { useResidentData, type ResidentData } from "../data/useResidentData";
import { groupOf, resultsList, selectOrder, selectedResultId, isResultsLoading, resultsKindFor } from "./selectors";
import { buildUrl, parseUrl, sameUrlState, urlStateOf, type UrlState } from "./url";
import type {
  Activity,
  AuthState,
  DayIndex,
  Filters,
  GateState,
  Mode,
  OrderState,
  PayMethod,
  PayState,
  ResidentState,
  ToastState,
} from "./types";

// =====================================================================================
// Stan początkowy i reducer
// =====================================================================================

/** Domyślne filtry prototypu: pływanie, bilet, dziś, 18:00, 2 osoby. */
export const INITIAL_FILTERS: Filters = { activity: "swim", mode: "ticket", dayIndex: 0, hour: 18, party: 2 };

export function initialState(url?: UrlState): ResidentState {
  const u = url ?? { screen: "home", facilityId: null, bookingId: null };
  return {
    screen: u.screen,
    from: "home",
    filters: INITIAL_FILTERS,
    query: "",
    resultsKind: "pool",
    selectedId: u.facilityId,
    facilityId: u.facilityId,
    // Wejście z linku od razu na pełny arkusz — bez animacji dwufazowej.
    reveal: true,
    resultsExpanded: false,
    resultsLoading: false,
    order: { slotStarts: [], durationMin: 60, lane: false },
    photo: 0,
    hoursOpen: false,
    rulesOpen: false,
    pay: PAY_RESET,
    auth: AUTH_RESET,
    ticketBookingId: u.bookingId,
    overlayFrom: "tickets",
    gate: GATE_RESET,
    lastOrder: null,
    toast: null,
    ping: 0,
    userPhone: null,
    routeNonce: 0,
  };
}

export type ResidentAction =
  | { type: "patch"; patch: Partial<ResidentState> }
  | { type: "filters"; patch: Partial<Filters> }
  | { type: "order"; patch: Partial<OrderState> }
  | { type: "pay"; patch: Partial<PayState> }
  | { type: "auth"; patch: Partial<AuthState> }
  | { type: "gate"; patch: Partial<GateState> }
  | { type: "toast"; toast: ToastState | null }
  | { type: "ping" };

/** Reducer jest czysty i trywialny: łączy łatki. Dzięki temu można go wołać "na zapas" (patrz dispatch). */
export function residentReducer(s: ResidentState, a: ResidentAction): ResidentState {
  switch (a.type) {
    case "patch":
      return { ...s, ...a.patch };
    case "filters":
      return { ...s, filters: { ...s.filters, ...a.patch } };
    case "order":
      return { ...s, order: { ...s.order, ...a.patch } };
    case "pay":
      return { ...s, pay: { ...s.pay, ...a.patch } };
    case "auth":
      return { ...s, auth: { ...s.auth, ...a.patch } };
    case "gate":
      return { ...s, gate: { ...s.gate, ...a.patch } };
    case "toast":
      return { ...s, toast: a.toast };
    case "ping":
      return { ...s, ping: s.ping + 1 };
  }
}

// =====================================================================================
// Akcje
// =====================================================================================

/** Czasy z prototypu (ms). */
export const REVEAL_MS = 560;
export const SKELETON_MIN_MS = 650;
export const TOAST_MS = 2300;

export interface ResidentActions {
  // nawigacja
  openSearch(): void;
  closeSearch(): void;
  back(): void;
  goHome(): void;
  openTickets(): void;
  openProfile(): void;
  // wyszukiwarka
  setQuery(q: string): void;
  setFilters(patch: Partial<Filters>): void;
  pickActivity(a: Activity): void;
  pickMode(m: Mode): void;
  pickDay(i: DayIndex): void;
  runSearch(): void;
  /** Chip na home: jak prototyp `quick` (pływanie → bilety, reszta → na wyłączność, min. 6 osób). */
  quickSearch(a: Activity): void;
  goResults(kind: "pool" | "venue", filtersPatch?: Partial<Filters>): void;
  // wyniki
  selectResult(id: string): void;
  toggleResults(): void;
  /** "Wybierz …" — otwiera zaznaczony (albo pierwszy) wynik. */
  chooseResult(): void;
  // obiekt
  openFacility(id: string, from: "home" | "results"): void;
  setPhoto(n: number): void;
  toggleHours(): void;
  toggleRules(): void;
  pickHour(h: number): void;
  pickDuration(min: 60 | 90): void;
  tapSlot(startIso: string): void;
  setLane(on: boolean): void;
  toggleLane(): void;
  setParty(n: number): void;
  incParty(): void;
  decParty(): void;
  startOrder(): void;
  clearOrderError(): void;
  // płatność
  pickMethod(m: PayMethod): void;
  setBlik(raw: string): void;
  submitPay(): void;
  closePay(): void;
  // logowanie
  setPhone(raw: string): void;
  sendCode(): void;
  setCode(raw: string): void;
  backToPhone(): void;
  closeAuth(): void;
  loginFromProfile(): void;
  logout(): void;
  // bilety / furtka
  openTicket(bookingId: string): void;
  openGate(bookingId: string): void;
  /** "Pokaż bilet" / "Otwórz rezerwację" na ekranie potwierdzenia. */
  openAccess(): void;
  gateOpen(): void;
  closeOverlay(): void;
  showRoute(): void;
  // mapa / drobne
  locate(): void;
  showToast(text: string): void;
}

export interface ResidentContextValue {
  state: ResidentState;
  dispatch: (a: ResidentAction) => void;
  actions: ResidentActions;
  data: ResidentData;
}

const Ctx = createContext<ResidentContextValue | null>(null);

export function useResident(): ResidentContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useResident poza <ResidentProvider>");
  return v;
}

/** prefers-reduced-motion → bez dwufazowego otwierania obiektu (reveal od razu). */
function reducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function ResidentProvider({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  const session = usePublicSession();
  const [state, rawDispatch] = useReducer(residentReducer, params, (p) => initialState(parseUrl(p)));

  // Ref ze świeżym stanem: dispatch aktualizuje go od razu (reducer jest czysty, więc liczenie
  // "na zapas" daje ten sam wynik, który React policzy przy renderze). Akcje czytają zawsze aktualność,
  // co usuwa błąd prototypu ze starym domknięciem w onCode (#14 w digeście).
  const stateRef = useRef(state);
  stateRef.current = state;
  const dispatch = useCallback((a: ResidentAction) => {
    stateRef.current = residentReducer(stateRef.current, a);
    rawDispatch(a);
  }, []);

  const data = useResidentData(state);
  const dataRef = useRef(data);
  dataRef.current = data;
  const sessionRef = useRef<FlowSession>(session);
  sessionRef.current = session;

  // --- wspólny timer "later" ---
  const laterRef = useRef<{ id: ReturnType<typeof setTimeout> | null; resolve: ((ok: boolean) => void) | null }>({
    id: null,
    resolve: null,
  });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastSeq = useRef(0);

  const { actions, flows } = useMemo(() => {
    const get = () => stateRef.current;
    const data = () => dataRef.current;
    const patch = (p: Partial<ResidentState>) => dispatch({ type: "patch", patch: p });

    const cancelLater = () => {
      const t = laterRef.current;
      if (t.id) clearTimeout(t.id);
      const r = t.resolve;
      laterRef.current = { id: null, resolve: null };
      r?.(false);
    };
    const later = (fn: () => void, ms: number) => {
      cancelLater();
      laterRef.current.id = setTimeout(() => {
        laterRef.current = { id: null, resolve: null };
        fn();
      }, ms);
    };
    const wait = (ms: number) =>
      new Promise<boolean>((resolve) => {
        cancelLater();
        laterRef.current = {
          id: setTimeout(() => {
            laterRef.current = { id: null, resolve: null };
            resolve(true);
          }, ms),
          resolve,
        };
      });

    const showToast = (text: string) => {
      // Nowe id = nowy klucz elementu = animacja sg-toast startuje od początku (zamiast triku z 30 ms).
      dispatch({ type: "toast", toast: { id: ++toastSeq.current, text } });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => dispatch({ type: "toast", toast: null }), TOAST_MS);
    };

    const flows = createFlows({
      get,
      dispatch,
      data,
      session: () => sessionRef.current,
      later,
      wait,
      cancelLater,
      toast: showToast,
    });

    /** Limit osób w bieżącym kontekście: na obiekcie z danych (tor 8, sala maxPeople), w wyszukiwarce 30. */
    const partyMax = () => {
      const s = get();
      if (s.screen !== "facility") return 30;
      return selectOrder(s, data())?.partyMax ?? 30;
    };
    const clampParty = (n: number) => Math.max(1, Math.min(partyMax(), Math.round(n)));

    const goResults = (kind: "pool" | "venue", filtersPatch?: Partial<Filters>) => {
      const s = get();
      patch({
        screen: "results",
        resultsKind: kind,
        filters: { ...s.filters, ...filtersPatch },
        order: { ...s.order, slotStarts: [] },
        selectedId: null,
        resultsExpanded: false,
        resultsLoading: true,
        query: "",
      });
      // Minimum 650 ms szkieletu; jeśli API odpowie później, isResultsLoading() trzyma szkielet dłużej.
      later(() => patch({ resultsLoading: false }), SKELETON_MIN_MS);
    };

    const openFacility = (id: string, from: "home" | "results") => {
      // Otwarty (np. niewidoczny po „wstecz” w trakcie logowania) hold nie może przepaść przy resecie pay.
      flows.abandonOrder();
      const s = get();
      const fv = data().facilityById.get(id);
      // Tor DEMO: z listy basenów przy "Pływanie → Na wyłączność".
      const lane = from === "results" && fv?.facility.kind === "POOL" && s.filters.activity === "swim" && s.filters.mode === "excl";
      const instant = reducedMotion();
      patch({
        screen: "facility",
        facilityId: id,
        selectedId: id,
        from,
        reveal: instant,
        photo: 0,
        pay: PAY_RESET,
        hoursOpen: false,
        rulesOpen: false,
        order: { slotStarts: [], durationMin: 60, lane },
        filters: lane ? { ...s.filters, party: Math.min(s.filters.party, LANE_MAX_PEOPLE) } : s.filters,
      });
      // Limit osób obiektu egzekwujemy od razu (np. 30 osób w wyszukiwarce, a sala mieści 24).
      const max = selectOrder(get(), data())?.partyMax;
      if (max && get().filters.party > max) dispatch({ type: "filters", patch: { party: max } });
      if (!instant) later(() => patch({ reveal: true }), REVEAL_MS);
    };

    const leaveOrder = () => {
      flows.abandonOrder();
    };

    const closeOverlay = () => {
      cancelLater();
      flows.stopGate();
      const s = get();
      patch({ screen: s.overlayFrom, gate: GATE_RESET });
    };

    const back = () => {
      const s = get();
      if (s.screen === "ticket" || s.screen === "gate") return closeOverlay();
      cancelLater();
      leaveOrder();
      const to =
        s.screen === "search" || s.screen === "facility" ? (s.from === "results" ? "results" : "home") : "home";
      patch({ screen: to, pay: PAY_RESET, auth: AUTH_RESET, reveal: true, query: "", resultsLoading: false });
    };

    const openOverlay = (screen: "ticket" | "gate", bookingId: string) => {
      const s = get();
      cancelLater();
      flows.stopGate();
      patch({
        screen,
        ticketBookingId: bookingId,
        overlayFrom: s.screen === "confirmed" ? "confirmed" : "tickets",
        gate: GATE_RESET,
      });
    };

    const actions: ResidentActions = {
      openSearch: () => {
        const s = get();
        patch({ screen: "search", from: s.screen === "results" ? "results" : "home", query: "" });
      },
      closeSearch: back,
      back,
      goHome: () => {
        cancelLater();
        leaveOrder();
        patch({ screen: "home", pay: PAY_RESET });
      },
      openTickets: () => {
        leaveOrder();
        patch({ screen: "tickets", pay: PAY_RESET });
      },
      openProfile: () => {
        leaveOrder();
        patch({ screen: "profile", pay: PAY_RESET });
      },

      setQuery: (q) => patch({ query: q }),
      setFilters: (p) => {
        dispatch({ type: "filters", patch: p });
        // Zmiana dnia lub godziny unieważnia wybrane sloty (to były sloty innego dnia/godziny).
        if (p.dayIndex !== undefined || p.hour !== undefined) dispatch({ type: "order", patch: { slotStarts: [] } });
      },
      pickActivity: (a) => {
        const f = get().filters;
        dispatch({
          type: "filters",
          patch: { activity: a, mode: a === "swim" ? "ticket" : "excl", party: a === "swim" ? f.party : Math.max(f.party, 6) },
        });
      },
      pickMode: (m) => dispatch({ type: "filters", patch: { mode: m } }),
      pickDay: (i) => {
        dispatch({ type: "filters", patch: { dayIndex: i } });
        dispatch({ type: "order", patch: { slotStarts: [] } });
      },
      runSearch: () => goResults(resultsKindFor(get().filters)),
      quickSearch: (a) => {
        const f = get().filters;
        goResults(a === "swim" ? "pool" : "venue", {
          activity: a,
          mode: a === "swim" ? "ticket" : "excl",
          party: a === "swim" ? f.party : Math.max(f.party, 6),
        });
      },
      goResults,

      selectResult: (id) => patch({ selectedId: id }),
      toggleResults: () => patch({ resultsExpanded: !get().resultsExpanded }),
      chooseResult: () => {
        const s = get();
        if (isResultsLoading(s, data())) return;
        const id = selectedResultId(s, resultsList(s, data()));
        if (id) openFacility(id, "results");
      },

      openFacility,
      // Liczba zdjęć zależy od obiektu (1…n) — górną granicę pilnuje galeria, tu tylko nieujemna liczba całkowita.
      setPhoto: (n) => {
        const photo = Math.max(0, Math.round(n));
        if (photo !== get().photo) patch({ photo });
      },
      toggleHours: () => patch({ hoursOpen: !get().hoursOpen }),
      toggleRules: () => patch({ rulesOpen: !get().rulesOpen }),
      pickHour: (h) => {
        dispatch({ type: "filters", patch: { hour: h } });
        dispatch({ type: "order", patch: { slotStarts: [] } });
      },
      pickDuration: (min) => dispatch({ type: "order", patch: { durationMin: min } }),
      tapSlot: (startIso) => {
        const o = selectOrder(get(), data());
        if (!o || !o.exclusive) return;
        const rows = o.rows;
        const i = rows.findIndex((r) => r.startAt === startIso);
        if (i < 0 || !rows[i].free || (o.lane && rows[i].remaining < get().filters.party)) return;
        const sel = o.selected.map((r) => rows.indexOf(r)).filter((x) => x >= 0);
        const min = Math.min(...sel);
        const max = Math.max(...sel);
        let next: number[];
        // Reguła ciągłości z prototypu: dotknięcie wybranego zwija do niego, sąsiad przedłuża, inny = nowy wybór.
        if (sel.includes(i)) next = sel.length === 1 ? sel : [i];
        else if (sel.length && (i === max + 1 || i === min - 1)) {
          // Backend pozwala na max 3 aktywne holdy na użytkownika → max 3 sloty w zamówieniu.
          if (sel.length >= 3) {
            showToast("Możesz zarezerwować najwyżej 3 terminy naraz.");
            return;
          }
          next = i === max + 1 ? [...sel, i] : [i, ...sel];
        } else next = [i];
        dispatch({ type: "order", patch: { slotStarts: next.map((k) => rows[k].startAt) } });
      },
      setLane: (on) => {
        const f = get().filters;
        dispatch({ type: "order", patch: { lane: on, slotStarts: [] } });
        // Prototyp: włączenie toru ogranicza do 8 osób, wyłączenie wraca do 2.
        dispatch({ type: "filters", patch: { party: on ? Math.min(f.party, LANE_MAX_PEOPLE) : LANE_OFF_PARTY } });
      },
      toggleLane: () => {
        const s = get();
        const on = !s.order.lane;
        dispatch({ type: "order", patch: { lane: on, slotStarts: [] } });
        dispatch({ type: "filters", patch: { party: on ? Math.min(s.filters.party, LANE_MAX_PEOPLE) : LANE_OFF_PARTY } });
      },
      setParty: (n) => dispatch({ type: "filters", patch: { party: clampParty(n) } }),
      incParty: () => dispatch({ type: "filters", patch: { party: clampParty(get().filters.party + 1) } }),
      decParty: () => dispatch({ type: "filters", patch: { party: clampParty(get().filters.party - 1) } }),
      startOrder: flows.startOrder,
      clearOrderError: () => dispatch({ type: "pay", patch: { error: null } }),

      pickMethod: flows.pickMethod,
      setBlik: flows.setBlik,
      submitPay: () => void flows.submitPay(),
      closePay: () => flows.closePay(false),

      setPhone: flows.setPhone,
      sendCode: flows.sendCode,
      setCode: flows.setCode,
      backToPhone: flows.backToPhone,
      closeAuth: flows.closeAuth,
      loginFromProfile: flows.loginFromProfile,
      logout: () => void flows.logout(),

      openTicket: (id) => openOverlay("ticket", id),
      openGate: (id) => openOverlay("gate", id),
      openAccess: () => {
        const s = get();
        const o = s.lastOrder;
        if (!o || !o.bookingIds.length) return;
        const fv = data().facilityById.get(o.facilityId);
        openOverlay(o.exclusive && fv?.access === "gate" ? "gate" : "ticket", o.bookingIds[0]);
      },
      gateOpen: () => void flows.gateOpen(),
      closeOverlay,
      showRoute: () => {
        const s = get();
        cancelLater();
        flows.stopGate();
        const facilityId = groupOf(s.ticketBookingId, data())?.facilityId ?? s.lastOrder?.facilityId ?? s.facilityId;
        if (!facilityId) return;
        patch({
          screen: "facility",
          facilityId,
          selectedId: facilityId,
          from: "home",
          reveal: true,
          gate: GATE_RESET,
          pay: PAY_RESET,
          routeNonce: s.routeNonce + 1,
        });
      },

      locate: () => dispatch({ type: "ping" }),
      showToast,
    };
    return { actions, flows };
  }, [dispatch]);

  // --- licznik holdu: po 0 zamykamy płatność (prototyp liczył do 0:00 i nic nie robił) ---
  const holdExpiresAt = state.pay.holdExpiresAt;
  useEffect(() => {
    if (!holdExpiresAt) return;
    // Czas serwera, nie przeglądarki — zegar telefonu może się spieszyć lub spóźniać.
    const ms = Date.parse(holdExpiresAt) - dataRef.current.serverNow();
    const t = setTimeout(() => {
      if (stateRef.current.pay.holdExpiresAt === holdExpiresAt) flows.holdExpired();
    }, Math.max(0, ms));
    return () => clearTimeout(t);
  }, [holdExpiresAt, flows]);

  // --- numer telefonu DEMO: odczyt po montażu (sessionStorage nie istnieje na serwerze) ---
  const userId = session.user?.id ?? null;
  useEffect(() => {
    if (session.status !== "ready") return;
    if (!userId) {
      if (stateRef.current.userPhone) dispatch({ type: "patch", patch: { userPhone: null } });
      return;
    }
    if (!stateRef.current.userPhone) dispatch({ type: "patch", patch: { userPhone: readDemoPhone() ?? DEMO_FALLBACK_PHONE } });
  }, [session.status, userId, dispatch]);

  // --- głęboki link do nieistniejącego/nieaktywnego obiektu → home ---
  useEffect(() => {
    if (data.status !== "ready") return;
    const s = stateRef.current;
    if (s.screen === "facility" && s.facilityId && !data.facilityById.has(s.facilityId)) actions.goHome();
  }, [data.status, data.facilityById, state.screen, actions]);

  // --- bilet z linku, gdy rezerwacji nie ma (inne konto / anulowana) → lista biletów ---
  useEffect(() => {
    const s = stateRef.current;
    if ((s.screen !== "ticket" && s.screen !== "gate") || !s.ticketBookingId || !data.bookings) return;
    if (!groupOf(s.ticketBookingId, data)) patch({ screen: "tickets", gate: GATE_RESET });
    function patch(p: Partial<ResidentState>) {
      dispatch({ type: "patch", patch: p });
    }
  }, [data, state.screen, state.ticketBookingId, dispatch]);

  // --- URL ↔ ekran ---
  const lastUrl = useRef<UrlState>(urlStateOf(state));
  useEffect(() => {
    const onPop = () => {
      actions.back();
      // Po "Wstecz" zapisujemy stan w BIEŻĄCYM wpisie historii (replace), żeby nie dokładać nowego.
      const u = urlStateOf(stateRef.current);
      lastUrl.current = u;
      // null jako state: Next.js (app router) sam dokłada swój stan routera do wpisu historii.
      window.history.replaceState(null, "", buildUrl(u, window.location.pathname));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [actions]);
  const urlNow = urlStateOf(state);
  useEffect(() => {
    if (sameUrlState(urlNow, lastUrl.current)) return;
    lastUrl.current = urlNow;
    window.history.pushState(null, "", buildUrl(urlNow, window.location.pathname));
    // urlNow pochodzi z tych trzech pól — porównanie wartości zamiast obiektu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlNow.screen, urlNow.facilityId, urlNow.bookingId]);

  // --- sprzątanie timerów przy odmontowaniu ---
  useEffect(
    () => () => {
      // Polling furtki sam by się nie zatrzymał (alive() czyta zamrożony stateRef ze screen "gate") —
      // stopGate unieważnia jego token, a rozwiązanie oczekującego wait() kończy np. submitPay.
      flows.stopGate();
      const t = laterRef.current;
      if (t.id) clearTimeout(t.id);
      laterRef.current = { id: null, resolve: null };
      t.resolve?.(false);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [flows],
  );

  const value = useMemo<ResidentContextValue>(() => ({ state, dispatch, actions, data }), [state, dispatch, actions, data]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
