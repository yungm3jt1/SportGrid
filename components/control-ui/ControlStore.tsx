"use client";

/**
 * Wspólny magazyn stanu demo SPORTGRID CONTROL (jeden na cały panel /operator — żyje w layoucie,
 * więc przełączanie ekranów nie gubi stanu: wyłączenie OSW-HG-01 aktualizuje KPI, alert A3, o1 i rejestr).
 * Logika = class Component z prototypu: sendCmd/runCmd/approve/globusOff/saveAuto/publishFac/flash/addLog…
 * Timery są sprzątane przy odmontowaniu. Wszystko tu jest DEMO (symulacja w przeglądarce) — prawdziwe ESP32
 * obsługują komponenty z components/control/* przez /api/v1/control/*.
 */
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEVICES } from "@/lib/demo/control/data";
import { bySev, facName, warsawClock, warsawDate, warsawDayMonth } from "@/lib/demo/control/format";
import {
  IN_FLIGHT,
  OPP_OPEN_BADGE,
  ROI_DEFAULTS,
  allFacilities,
  blankWizard,
  effDevices,
  facilityViews,
  globusOffPatch,
  isOpenAlert,
  ledgerSums,
  newDraftFor,
  publishWizardPatch,
  saveDraftPatch,
  ticketFromAlert,
  wizardForEdit,
  wizardNeed,
  type ControlState,
  type ControlUi,
  type FacView,
} from "@/lib/demo/control/state";
import { initialControlState } from "@/lib/demo/control/state";
import type { Alert, AutoDraft, CmdKind, DevOverride, DeviceEff, Facility, OppSt, RoiInputs, WizardState } from "@/lib/demo/control/types";
import type { TplKey } from "@/lib/demo/control/constants";
import { href } from "./routes";

/** Czasy symulacji polecenia (ms) — z prototypu. */
export const CMD_TIMING = { pending: 700, ack: 1900, confirmed: 3800, failed: 5400 } as const;
export const TOAST_MS = 3800;
export const RULE_TEST_MS = 1500;
export const WIZARD_TEST_MS = 1600;

type Patch<T> = Partial<T> | ((s: ControlState) => Partial<T>);

export interface ControlNetwork {
  facN: number;
  /** suma mocy obiektów mierzących moc (kW, po poleceniach) */
  netKW: number;
  measuredN: number;
  openN: number;
  closedN: number;
  offlineN: number;
  devOn: number;
  devAll: number;
  occSum: number;
  capOpen: number;
  eToday: number;
}

export interface ControlContextValue {
  state: ControlState;

  // ── selektory (memo) ──
  /** obiekty bazowe + edycje + dodane kreatorem */
  facilities: Facility[];
  facs: FacView[];
  facById: (id: string) => FacView | undefined;
  devs: DeviceEff[];
  devById: (id: string) => DeviceEff | undefined;
  /** nazwa obiektu po id (all/pools obsłużone) */
  fname: (id: string) => string;
  openAlerts: Alert[];
  /** otwarte alerty, stabilnie: krytyczne → ostrzeżenia → informacje */
  sortedOpenAlerts: Alert[];
  critN: number;
  badges: { alerts: number; alertsCrit: boolean; opps: number; tickets: number };
  sums: ReturnType<typeof ledgerSums>;
  network: ControlNetwork;

  // ── ogólne ──
  setUi: (patch: Patch<ControlUi>) => void;
  /** furtka dla ekranów: dowolny patch stanu (funkcyjny — bez wyścigów z timerami) */
  update: (fn: (s: ControlState) => Partial<ControlState>) => void;
  flash: (msg: string) => void;
  /** prawdziwy czas Europe/Warsaw „HH:MM” / „HH:MM:SS” — wołać tylko w handlerach/efektach (nie w renderze SSR) */
  clock: (sec?: boolean) => string;
  /** setTimeout sprzątany przy odmontowaniu panelu */
  later: (ms: number, fn: () => void) => void;
  /** nawigacja jak go() w prototypie: zamyka wyszukiwarkę/powiadomienia/popovery, scal patch, przewija na górę */
  go: (path: string, patch?: Partial<ControlUi>) => void;
  /** nazwa wykonującego akcje demo (sesja operatora) */
  actor: string;

  // ── urządzenia demo ──
  sendCmd: (id: string, kind: CmdKind, val: string, label: string) => void;
  approveCmd: (id: string) => void;
  retryCmd: (id: string) => void;
  patchDev: (id: string, p: DevOverride) => void;

  // ── alerty ──
  assignAlert: (id: string, who: string) => void;
  ackAlert: (id: string) => void;
  resolveAlert: (id: string) => void;
  /** tworzy zgłoszenie z alertu; zwraca id zgłoszenia */
  alertToTicket: (id: string) => string | null;

  // ── rekomendacje ──
  setOppStatus: (id: string, st: OppSt, msg?: string) => void;
  /** „Zatwierdź działanie”: o1 → panel OSW-HG-01 + toast; inne → Zatwierdzona */
  approveOpp: (id: string) => void;
  /** „Wdróż”: z urządzeniem → panel urządzenia, bez → W trakcie wdrożenia */
  implementOpp: (id: string) => void;

  // ── automatyzacje ──
  toggleAuto: (id: string) => void;
  /** nowy szkic z szablonu i przejście do /operator/automations/new */
  newDraft: (key: TplKey, fac?: string, dev?: string) => void;
  /** sam szkic bez nawigacji (np. wejście bezpośrednio na /automations/new) */
  ensureDraft: () => void;
  setDraft: (p: Partial<AutoDraft>) => void;
  runTest: () => void;
  saveAuto: () => void;

  // ── kreator obiektu (demo) ──
  setWiz: (p: Partial<WizardState> | ((w: WizardState) => Partial<WizardState>)) => void;
  /** nowy kreator (opcjonalnie od kroku/patcha) i przejście do /operator/facilities/new */
  startWizard: (patch?: Partial<WizardState>) => void;
  /** edycja obiektu w kreatorze (zapis aktualizuje, nie duplikuje) */
  editFacility: (id: string) => void;
  wizTest: () => void;
  /** draft=true: zapis szkicu; false: publikacja → /operator/facilities */
  publishFac: (draft: boolean) => void;

  // ── zgłoszenia / finanse ──
  closeTicket: (id: string) => void;
  setRoi: (p: Partial<RoiInputs>) => void;
  resetRoi: () => void;
}

const Ctx = createContext<ControlContextValue | null>(null);

export function useControl(): ControlContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useControl poza <ControlProvider>");
  return v;
}

/** Aktualny czas po zamontowaniu (null w SSR i pierwszym renderze → brak rozjazdu hydratacji). */
export function useNow(intervalMs = 1000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function ControlProvider({ children, actor = "K. Lewandowska" }: { children: ReactNode; actor?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<ControlState>(initialControlState);
  const stateRef = useRef(state);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    const set = timers.current;
    return () => {
      set.forEach((t) => clearTimeout(t));
      set.clear();
    };
  }, []);

  // każda zmiana ekranu (także przez <Link>) zamyka wyszukiwarkę, powiadomienia i popovery — jak go() w prototypie
  useEffect(() => {
    setState((s) => (s.gq || s.notif || s.modeOpen || s.schedOpen ? { ...s, gq: "", notif: false, modeOpen: false, schedOpen: false } : s));
  }, [pathname]);

  const update = useCallback((fn: (s: ControlState) => Partial<ControlState>) => setState((s) => ({ ...s, ...fn(s) })), []);
  const setUi = useCallback((patch: Patch<ControlUi>) => setState((s) => ({ ...s, ...(typeof patch === "function" ? patch(s) : patch) })), []);

  const later = useCallback((ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  }, []);

  const clock = useCallback((sec = false) => warsawClock(new Date(), sec), []);

  const flash = useCallback(
    (m: string) => {
      setState((s) => ({ ...s, toast: m }));
      later(TOAST_MS, () => setState((s) => (s.toast === m ? { ...s, toast: "" } : s)));
    },
    [later],
  );

  const go = useCallback(
    (path: string, patch?: Partial<ControlUi>) => {
      setState((s) => ({ ...s, gq: "", notif: false, modeOpen: false, schedOpen: false, ...patch }));
      router.push(path);
      try {
        window.scrollTo(0, 0);
      } catch {
        /* brak okna (test) */
      }
    },
    [router],
  );

  // ── urządzenia ──
  const patchDev = useCallback((id: string, p: DevOverride) => setState((s) => ({ ...s, dev: { ...s.dev, [id]: { ...s.dev[id], ...p } } })), []);

  const stamp = useCallback(
    (id: string, phase: NonNullable<DevOverride["phase"]>, extra?: DevOverride) => {
      const t = clock(true);
      setState((s) => {
        const c: DevOverride = { ...s.dev[id] };
        c.phase = phase;
        c.times = { ...c.times, ...(phase ? { [phase]: t } : {}) };
        Object.assign(c, extra);
        return { ...s, dev: { ...s.dev, [id]: c } };
      });
    },
    [clock],
  );

  const addLog = useCallback(
    (id: string, a: string, r: string) => {
      const t = clock(true);
      setState((s) => ({ ...s, log: [{ dev: id, t, a, by: actor, r }, ...s.log] }));
    },
    [clock, actor],
  );

  const globusOff = useCallback(() => {
    const now = new Date();
    const hhmm = warsawClock(now);
    const today = warsawDate(now);
    setState((s) => ({ ...s, ...globusOffPatch(s, hhmm, today, actor) }));
    flash("Oświetlenie hali wyłączone; stan potwierdzony pomiarem 2,1 kW");
  }, [flash, actor]);

  const runCmd = useCallback(
    (id: string, cmd: { kind?: CmdKind; val?: string; label?: string }) => {
      const d = DEVICES.find((x) => x.id === id);
      if (!d) return;
      later(CMD_TIMING.pending, () => stamp(id, "pending"));
      if (d.fail) {
        later(CMD_TIMING.failed, () => {
          stamp(id, "failed");
          addLog(id, cmd.label ?? "", "Brak potwierdzenia w 5 s, stan rzeczywisty nieznany");
        });
        return;
      }
      later(CMD_TIMING.ack, () => stamp(id, "ack"));
      later(CMD_TIMING.confirmed, () => {
        const p: DevOverride = {};
        if (cmd.kind === "power") {
          p.st = cmd.val === "off" ? "off" : "on";
          p.kw = cmd.val === "off" ? (d.res ?? null) : d.kw;
        }
        if (cmd.kind === "mode") p.mode = cmd.val;
        if (cmd.kind === "sched") p.sched = cmd.val;
        stamp(id, "confirmed", p);
        addLog(id, cmd.label ?? "", "Potwierdzono pomiarem");
        if (id === "OSW-HG-01" && cmd.kind === "power" && cmd.val === "off") globusOff();
      });
    },
    [later, stamp, addLog, globusOff],
  );

  const sendCmd = useCallback(
    (id: string, kind: CmdKind, val: string, label: string) => {
      const d = DEVICES.find((x) => x.id === id);
      if (!d) return;
      // obrona w głębi: UI i tak blokuje przyciski dla tych przypadków
      if (!(d.ctl === "control" || d.ctl === "approval") || !d.online) return;
      const cur = stateRef.current.dev[id];
      if (cur?.phase && IN_FLIGHT.includes(cur.phase)) return;
      const t = clock(true);
      setState((s) => ({ ...s, modeOpen: false, schedOpen: false }));
      if (d.ctl === "approval") {
        patchDev(id, { phase: "approval", kind, val, label, times: { requested: t } });
        addLog(id, label, "Oczekuje na zatwierdzenie kierownika");
        return;
      }
      patchDev(id, { phase: "requested", kind, val, label, times: { requested: t } });
      addLog(id, label, "Polecenie utworzone");
      runCmd(id, { kind, val, label });
    },
    [clock, patchDev, addLog, runCmd],
  );

  const approveCmd = useCallback(
    (id: string) => {
      const c = stateRef.current.dev[id] ?? {};
      if (c.phase !== "approval") return;
      addLog(id, c.label ?? "", "Zatwierdzone przez: " + actor);
      stamp(id, "requested");
      runCmd(id, { kind: c.kind, val: c.val, label: c.label });
    },
    [addLog, stamp, runCmd, actor],
  );

  const retryCmd = useCallback(
    (id: string) => {
      const c = stateRef.current.dev[id] ?? {};
      if (!c.kind || c.val === undefined) return;
      patchDev(id, { phase: "" });
      // sendCmd czyta stateRef — faza „” musi być widoczna od razu
      stateRef.current = { ...stateRef.current, dev: { ...stateRef.current.dev, [id]: { ...c, phase: "" } } };
      sendCmd(id, c.kind, c.val, (c.label ?? "") + " (ponowienie)");
    },
    [patchDev, sendCmd],
  );

  // ── alerty ──
  const updA = useCallback((id: string, p: Partial<Alert> | ((a: Alert) => Partial<Alert>)) => {
    setState((s) => ({ ...s, alerts: s.alerts.map((x) => (x.id === id ? { ...x, ...(typeof p === "function" ? p(x) : p) } : x)) }));
  }, []);
  const assignAlert = useCallback(
    (id: string, who: string) => {
      updA(id, (a) => ({ who, st: a.st === "Nowy" ? "Przypisany" : a.st }));
      flash("Przypisano: " + who);
    },
    [updA, flash],
  );
  const ackAlert = useCallback((id: string) => updA(id, { st: "Potwierdzony" }), [updA]);
  const resolveAlert = useCallback(
    (id: string) => {
      updA(id, { st: "Rozwiązany", resN: "Rozwiązany ręcznie o " + clock() });
      flash("Alert oznaczony jako rozwiązany");
    },
    [updA, flash, clock],
  );
  const alertToTicket = useCallback(
    (id: string) => {
      const s0 = stateRef.current;
      const a = s0.alerts.find((x) => x.id === id);
      if (!a || a.ticket) return a?.ticket ?? null;
      const now = new Date();
      const tk = ticketFromAlert(s0, a, warsawDayMonth(now) + " " + warsawClock(now));
      setState((s) => ({
        ...s,
        tickets: [tk, ...s.tickets],
        alerts: s.alerts.map((x) => (x.id === id ? { ...x, ticket: tk.id, st: x.st === "Nowy" ? "Przypisany" : x.st } : x)),
      }));
      // natychmiast widoczne dla kolejnego kliknięcia (unikalny numer)
      stateRef.current = { ...s0, tickets: [tk, ...s0.tickets], alerts: s0.alerts.map((x) => (x.id === id ? { ...x, ticket: tk.id } : x)) };
      flash("Utworzono zgłoszenie " + tk.id);
      return tk.id;
    },
    [flash],
  );

  // ── rekomendacje ──
  const setOppStatus = useCallback(
    (id: string, st: OppSt, msg?: string) => {
      setState((s) => ({ ...s, opps: s.opps.map((o) => (o.id === id ? { ...o, st } : o)) }));
      if (msg) flash(msg);
    },
    [flash],
  );
  const approveOpp = useCallback(
    (id: string) => {
      if (id === "o1") {
        go(href.device("OSW-HG-01"));
        flash("Działanie zatwierdzone. Wykonaj polecenie w panelu urządzenia.");
        return;
      }
      setOppStatus(id, "Zatwierdzona");
    },
    [go, flash, setOppStatus],
  );
  const implementOpp = useCallback(
    (id: string) => {
      const o = stateRef.current.opps.find((x) => x.id === id);
      if (!o) return;
      if (o.dev) {
        go(href.device(o.dev));
        return;
      }
      setOppStatus(id, "W trakcie wdrożenia", "Rozpoczęto wdrożenie");
    },
    [go, setOppStatus],
  );

  // ── automatyzacje ──
  const toggleAuto = useCallback(
    (id: string) => {
      const a = stateRef.current.autos.find((x) => x.id === id);
      if (!a) return;
      setState((s) => ({ ...s, autos: s.autos.map((x) => (x.id === id ? { ...x, on: !x.on } : x)) }));
      flash((a.on ? "Wyłączono: " : "Włączono: ") + a.name);
    },
    [flash],
  );
  const newDraft = useCallback(
    (key: TplKey, fac?: string, dev?: string) => {
      setState((s) => ({ ...s, test: "", draft: newDraftFor(key, fac, dev) }));
      go(href.builder());
    },
    [go],
  );
  const ensureDraft = useCallback(() => setState((s) => (s.draft ? s : { ...s, test: "", draft: newDraftFor("light", "globus", "OSW-HG-01") })), []);
  const setDraft = useCallback((p: Partial<AutoDraft>) => setState((s) => (s.draft ? { ...s, draft: { ...s.draft, ...p }, test: "" } : s)), []);
  const runTest = useCallback(() => {
    setState((s) => ({ ...s, test: "running" }));
    later(RULE_TEST_MS, () => setState((s) => (s.test === "running" ? { ...s, test: "done" } : s)));
  }, [later]);
  const saveAuto = useCallback(() => {
    const res = saveDraftPatch(stateRef.current, clock(), actor);
    if (!res) return;
    const hhmm = clock();
    setState((s) => {
      const r = saveDraftPatch(s, hhmm, actor);
      return r ? { ...s, ...r.patch } : s;
    });
    go(href.automations());
    flash("Automatyzacja „" + res.auto.name + "” jest aktywna");
  }, [clock, go, flash, actor]);

  // ── kreator ──
  const setWiz = useCallback(
    (p: Partial<WizardState> | ((w: WizardState) => Partial<WizardState>)) => setState((s) => ({ ...s, wiz: { ...s.wiz, ...(typeof p === "function" ? p(s.wiz) : p) } })),
    [],
  );
  const startWizard = useCallback(
    (patch?: Partial<WizardState>) => {
      setState((s) => ({ ...s, wiz: blankWizard(patch) }));
      go(href.wizard());
    },
    [go],
  );
  const editFacility = useCallback(
    (id: string) => {
      const f = allFacilities(stateRef.current).find((x) => x.id === id);
      if (!f) return;
      setState((s) => ({ ...s, wiz: wizardForEdit(f) }));
      go(href.wizard());
    },
    [go],
  );
  const wizTest = useCallback(() => {
    setWiz({ test: "running" });
    later(WIZARD_TEST_MS, () => setState((s) => (s.wiz.test === "running" ? { ...s, wiz: { ...s.wiz, test: String(wizardNeed(s.wiz)).trim() ? "ok" : "fail" } } : s)));
  }, [setWiz, later]);
  const publishFac = useCallback(
    (draft: boolean) => {
      if (draft) {
        const t = clock();
        setWiz({ saved: t });
        flash("Szkic zapisany o " + t);
        return;
      }
      const res = publishWizardPatch(stateRef.current);
      setState((s) => ({ ...s, ...publishWizardPatch(s).patch }));
      go(href.facilities());
      flash(res.created ? "Obiekt „" + res.name + "” dodany; status: w konfiguracji" : "Zapisano zmiany obiektu „" + res.name + "”");
    },
    [clock, setWiz, flash, go],
  );

  // ── zgłoszenia / finanse ──
  const closeTicket = useCallback(
    (id: string) => {
      setState((s) => ({ ...s, tickets: s.tickets.map((t) => (t.id === id ? { ...t, st: "Zamknięte" } : t)) }));
      flash("Zamknięto " + id);
    },
    [flash],
  );
  const setRoi = useCallback((p: Partial<RoiInputs>) => setState((s) => ({ ...s, roi: { ...s.roi, ...p } })), []);
  const resetRoi = useCallback(() => setState((s) => ({ ...s, roi: { ...ROI_DEFAULTS } })), []);

  // ── selektory ──
  const derived = useMemo(() => {
    const facilities = allFacilities(state);
    const devs = effDevices(state);
    const facs = facilityViews(state, devs);
    const fname = (id: string) => facName(facilities, id);
    const openAlerts = state.alerts.filter(isOpenAlert);
    const sortedOpenAlerts = openAlerts.slice().sort(bySev);
    const critN = openAlerts.filter((a) => a.sev === "crit").length;
    const measured = facs.filter((f) => f.kw != null);
    const openNow = facs.filter((f) => !["closed", "offline", "setup"].includes(f.st));
    const network: ControlNetwork = {
      facN: facs.length,
      netKW: measured.reduce((a, f) => a + (f.kw ?? 0), 0),
      measuredN: measured.length,
      openN: openNow.length,
      closedN: facs.filter((f) => f.st === "closed").length,
      offlineN: facs.filter((f) => f.st === "offline").length,
      devOn: facs.reduce((a, f) => a + f.raw.dOn, 0),
      devAll: facs.reduce((a, f) => a + f.raw.dAll, 0),
      occSum: facs.reduce((a, f) => a + (f.occ || 0), 0),
      capOpen: openNow.reduce((a, f) => a + (f.raw.cap || 0), 0),
      eToday: facs.reduce((a, f) => a + (f.raw.eToday || 0), 0),
    };
    return {
      facilities,
      devs,
      facs,
      fname,
      facById: (id: string) => facs.find((f) => f.id === id),
      devById: (id: string) => devs.find((d) => d.id === id),
      openAlerts,
      sortedOpenAlerts,
      critN,
      badges: {
        alerts: openAlerts.length,
        alertsCrit: critN > 0,
        opps: state.opps.filter((o) => OPP_OPEN_BADGE.includes(o.st)).length,
        tickets: state.tickets.filter((t) => t.st !== "Zamknięte").length,
      },
      sums: ledgerSums(state),
      network,
    };
  }, [state]);

  const value = useMemo<ControlContextValue>(
    () => ({
      state,
      ...derived,
      setUi,
      update,
      flash,
      clock,
      later,
      go,
      actor,
      sendCmd,
      approveCmd,
      retryCmd,
      patchDev,
      assignAlert,
      ackAlert,
      resolveAlert,
      alertToTicket,
      setOppStatus,
      approveOpp,
      implementOpp,
      toggleAuto,
      newDraft,
      ensureDraft,
      setDraft,
      runTest,
      saveAuto,
      setWiz,
      startWizard,
      editFacility,
      wizTest,
      publishFac,
      closeTicket,
      setRoi,
      resetRoi,
    }),
    [
      state,
      derived,
      setUi,
      update,
      flash,
      clock,
      later,
      go,
      actor,
      sendCmd,
      approveCmd,
      retryCmd,
      patchDev,
      assignAlert,
      ackAlert,
      resolveAlert,
      alertToTicket,
      setOppStatus,
      approveOpp,
      implementOpp,
      toggleAuto,
      newDraft,
      ensureDraft,
      setDraft,
      runTest,
      saveAuto,
      setWiz,
      startWizard,
      editFacility,
      wizTest,
      publishFac,
      closeTicket,
      setRoi,
      resetRoi,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
