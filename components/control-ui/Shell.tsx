"use client";

/**
 * Powłoka SPORTGRID CONTROL 1:1 z projektu: pasek boczny (logo, organizacja, 4 grupy nawigacji z plakietkami,
 * ramka „Dane demonstracyjne”) + pasek górny (okruszki, wyszukiwarka globalna, wybór obiektu, zegar Europe/Warsaw,
 * powiadomienia, użytkownik) + <main>. Poprawki z decyzji 4: popovery zamykane kliknięciem poza / Escape,
 * plakietka powiadomień ukryta przy 0, zegar tylko po stronie klienta, aria-current/aria-expanded.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSession } from "@/components/auth/Session";
import { ROLE_LABEL } from "@/lib/client";
import { useQuery } from "@/lib/client/hooks";
import { loadCatalog } from "@/lib/client/catalog";
import { pluralN, PL, sevColor, warsawClock } from "@/lib/demo/control/format";
import { useControl, useNow } from "./ControlStore";
import { Toast } from "./Page";
import { PopCard, useDismiss } from "./Popover";
import { href, NAV, screenOf, TITLES, type BadgeKey } from "./routes";
import { NavIcon } from "./Table";
import { DemoTag } from "./Tag";
import { ThemeToggle } from "./ThemeToggle";

export function ControlShell({ children }: { children: ReactNode }) {
  return (
    <div className="sgc sgc-root" data-label="SPORTGRID CONTROL">
      <Sidebar />
      <div className="sgc-col">
        <TopBar />
        <main id="sgc-main" className="sgc-main" tabIndex={-1}>
          {children}
        </main>
      </div>
      <Toast />
    </div>
  );
}

// ── Pasek boczny ─────────────────────────────────────────────────────────────

function Sidebar() {
  const pathname = usePathname();
  const { key } = screenOf(pathname);
  const { badges, facilities } = useControl();
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => setNavOpen(false), [pathname]);

  const badgeOf = (b?: BadgeKey) => (b === "alerts" ? badges.alerts : b === "opps" ? badges.opps : b === "tickets" ? badges.tickets : 0);

  return (
    <aside className="sgc-aside" data-nav-open={navOpen ? "true" : "false"} aria-label="Panel boczny">
      <a href="#sgc-main" className="sgc-sr">
        Przejdź do treści
      </a>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 6px" }}>
        <div
          aria-hidden="true"
          style={{ width: 24, height: 24, borderRadius: 6, background: "#EDEDEF", display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 2, padding: 5, flex: "none" }}
        >
          <span style={{ background: "#0A0A0B", borderRadius: 1 }} />
          <span style={{ background: "#0A0A0B", borderRadius: 1 }} />
          <span style={{ background: "#0A0A0B", borderRadius: 1 }} />
          <span style={{ background: "#0A0A0B", borderRadius: 1, opacity: 0.35 }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
          <span style={{ fontWeight: 700, fontSize: 13, letterSpacing: ".04em" }}>SPORTGRID</span>
          <span className="mono" style={{ fontSize: 10, color: "#8A8A93", letterSpacing: ".14em" }}>
            CONTROL
          </span>
        </div>
        <button type="button" className="btn bg bsm sgc-menu-btn" style={{ marginLeft: "auto" }} aria-expanded={navOpen} aria-controls="sgc-nav" onClick={() => setNavOpen((v) => !v)}>
          {navOpen ? "Zamknij menu" : "Menu"}
        </button>
      </div>
      <div style={{ border: "1px solid #1E1E22", borderRadius: 7, padding: "7px 9px", display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 12, fontWeight: 600 }}>MOSiR „Bystrzyca”</span>
        <span style={{ fontSize: 11.5, color: "#8A8A93" }}>Lublin · {pluralN(facilities.length, PL.obiekt)}</span>
      </div>
      <nav id="sgc-nav" className="sgc-nav" aria-label="Nawigacja główna" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {NAV.map((g) => (
          <div key={g.t} style={{ display: "flex", flexDirection: "column", gap: 1 }} role="group" aria-labelledby={`sgc-nav-${g.t}`}>
            <div className="lbl" id={`sgc-nav-${g.t}`} style={{ padding: "0 10px 4px" }}>
              {g.t}
            </div>
            {g.items.map((it) => {
              const on = it.active.includes(key);
              const n = badgeOf(it.badge);
              const crit = it.badge === "alerts" && badges.alertsCrit;
              return (
                <Link key={it.key} href={it.href} className="nv" aria-current={on ? "page" : undefined} style={on ? { background: "#1A1A1E", color: "#EDEDEF" } : { color: "#A1A1AA" }}>
                  <NavIcon name={it.icon} stroke={on ? "#EDEDEF" : "#8A8A93"} />
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.label}</span>
                  {n > 0 && (
                    <span
                      className="mono"
                      style={{
                        fontSize: 10.5,
                        minWidth: 18,
                        height: 18,
                        padding: "0 5px",
                        borderRadius: 9,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        ...(crit ? { background: "rgba(240,99,99,.16)", color: "#F58A8A" } : { background: "#1F1F23", color: "#B4B4BC" }),
                      }}
                    >
                      {n}
                      <span className="sgc-sr">{it.badge === "alerts" ? (crit ? " otwartych, w tym krytyczne" : " otwartych") : it.badge === "opps" ? " do decyzji" : " otwartych"}</span>
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="sgc-demo-box" style={{ marginTop: "auto", border: "1px dashed #2E2E33", borderRadius: 7, padding: "9px 10px", display: "flex", flexDirection: "column", gap: 4 }}>
        <DemoTag style={{ alignSelf: "flex-start" }} />
        <span style={{ fontSize: 11.5, color: "#A1A1AA", lineHeight: 1.4 }}>
          Telemetria, polecenia i finanse w prototypie są symulowane. Wyniki oznaczamy jako zmierzone, szacowane lub prognozy.
        </span>
      </div>
    </aside>
  );
}

// ── Pasek górny ──────────────────────────────────────────────────────────────

function TopBar() {
  const pathname = usePathname();
  const scr = screenOf(pathname);
  const ctl = useControl();
  const { state, facById, facilities } = ctl;
  // Integracja: obiekt spoza danych demo (np. hall-01) → nazwa z katalogu backendu zamiast surowego id
  const realFacId = scr.key === "facility" && scr.id && !facById(scr.id) ? scr.id : null;
  const realFac = useQuery(() => loadCatalog(), [], { enabled: realFacId !== null });
  const realFacName = realFacId ? realFac.data?.facilityById.get(realFacId)?.name : undefined;

  const crumb2 =
    scr.key === "facility"
      ? (facById(scr.id ?? "")?.name ?? realFacName ?? scr.id ?? "")
      : scr.key === "wizard"
        ? scr.id === "pilot"
          ? "Nowy obiekt pilotażowy"
          : state.wiz.editing
            ? "Edycja obiektu"
            : "Nowy obiekt"
        : scr.key === "device"
          ? (scr.id ?? "")
          : scr.key === "devices" && scr.id === "register"
            ? "Rejestracja ESP32"
            : scr.key === "builder"
              ? "Nowa automatyzacja"
              : "";
  const sectionHref = NAV.flatMap((g) => g.items).find((i) => i.active.includes(scr.key))?.href ?? href.cc();

  return (
    <header className="sgc-header">
      <div className="row" style={{ fontSize: 13, minWidth: 0, flex: "1 1 220px" }}>
        <span className="dim">MOSiR</span>
        <span style={{ color: "#3A3A40" }} aria-hidden="true">
          /
        </span>
        {crumb2 ? (
          <Link href={sectionHref} style={{ fontWeight: 500, textDecoration: "none" }}>
            {TITLES[scr.key]}
          </Link>
        ) : (
          <span style={{ fontWeight: 500 }}>{TITLES[scr.key]}</span>
        )}
        {crumb2 && (
          <>
            <span style={{ color: "#3A3A40" }} aria-hidden="true">
              /
            </span>
            <span className="mut" aria-current="page" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {crumb2}
            </span>
          </>
        )}
      </div>
      <GlobalSearch />
      <label htmlFor="topfac" className="sgc-sr">
        Wybór obiektu
      </label>
      <select
        id="topfac"
        className="in"
        style={{ width: "auto", minWidth: 168, maxWidth: "100%" }}
        value={scr.key === "facility" && facilities.some((f) => f.id === scr.id) ? scr.id : "all"}
        onChange={(e) => {
          const v = e.target.value;
          ctl.go(v === "all" ? href.facilities() : href.facility(v));
        }}
      >
        <option value="all">Wszystkie obiekty</option>
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <Clock />
      <Notifications />
      <ThemeToggle />
      <UserBlock />
    </header>
  );
}

export function Clock() {
  const now = useNow(1000);
  // render tylko po zamontowaniu (SSR: pusty) — brak rozjazdu hydratacji
  return (
    <span className="mono dim" style={{ fontSize: 12, minWidth: "5ch" }} aria-label={now ? `Czas w Warszawie: ${warsawClock(now)}` : undefined}>
      {now ? <time dateTime={now.toISOString()}>{warsawClock(now)}</time> : " "}
    </span>
  );
}

interface SearchHit {
  k: string;
  l: string;
  sub: string;
  go: () => void;
}

function GlobalSearch() {
  const ctl = useControl();
  const { state, setUi, facs, devs, fname } = ctl;
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [dismissed, setDismissed] = useState(false);
  const q = state.gq.trim().toLowerCase();
  const open = q.length >= 2 && !dismissed;
  useDismiss(open, wrap, () => setDismissed(true), input);

  const results = useMemo<SearchHit[]>(() => {
    if (q.length < 2) return [];
    const r: SearchHit[] = [];
    facs.forEach((f) => {
      if (f.name.toLowerCase().includes(q)) r.push({ k: "Obiekt", l: f.name, sub: f.type + " · " + f.addr, go: () => ctl.go(href.facility(f.id)) });
    });
    devs.forEach((d) => {
      if ((d.name + " " + d.id).toLowerCase().includes(q)) r.push({ k: "Urządzenie", l: d.id + " · " + d.name, sub: fname(d.fac), go: () => ctl.go(href.device(d.id)) });
    });
    state.alerts.forEach((a) => {
      if ((a.title + " " + a.cat).toLowerCase().includes(q)) r.push({ k: "Alert", l: a.title, sub: fname(a.fac) + " · " + a.time, go: () => ctl.go(href.alerts(), { alertSel: a.id, aOpen: false }) });
    });
    return r.slice(0, 8);
  }, [q, facs, devs, state.alerts, fname, ctl]);

  return (
    <div ref={wrap} style={{ position: "relative", flex: "0 1 300px", minWidth: 180 }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8A93" strokeWidth="1.8" strokeLinecap="round" style={{ position: "absolute", left: 10, top: 8 }} aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      <label htmlFor="gsearch" className="sgc-sr">
        Szukaj w systemie
      </label>
      <input
        ref={input}
        id="gsearch"
        type="text"
        role="searchbox"
        className="in"
        style={{ paddingLeft: 30 }}
        placeholder="Szukaj obiektów, urządzeń, alertów…"
        autoComplete="off"
        aria-controls="gsearch-results"
        value={state.gq}
        onFocus={() => setDismissed(false)}
        onChange={(e) => {
          setDismissed(false);
          setUi({ gq: e.target.value, notif: false });
        }}
      />
      {open && (
        <PopCard id="gsearch-results" label="Wyniki wyszukiwania" style={{ top: 36, left: 0, right: 0, padding: 4, minWidth: 320 }}>
          <span className="sgc-sr" role="status">
            {results.length ? `Wyników: ${results.length}` : "Brak wyników"}
          </span>
          {results.map((r, i) => (
            <button
              key={r.k + r.l + i}
              type="button"
              className="nv"
              style={{ height: "auto", padding: "7px 9px", alignItems: "flex-start", flexDirection: "column", gap: 1, color: "#EDEDEF" }}
              onClick={r.go}
            >
              <span style={{ fontSize: 12.5 }}>{r.l}</span>
              <span style={{ fontSize: 11.5, color: "#8A8A93" }}>
                {r.k} · {r.sub}
              </span>
            </button>
          ))}
          {!results.length && <div style={{ padding: 10, color: "#8A8A93", fontSize: 12 }}>Brak wyników</div>}
        </PopCard>
      )}
    </div>
  );
}

function Notifications() {
  const ctl = useControl();
  const { state, setUi, sortedOpenAlerts, fname, badges } = ctl;
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const open = state.notif;
  useDismiss(open, wrap, () => setUi({ notif: false }), btn);
  const n = badges.alerts;

  return (
    <div ref={wrap} className="sgc-pop-anchor" style={{ position: "relative" }}>
      <button
        ref={btn}
        type="button"
        className="btn bg"
        style={{ width: 32, padding: 0, position: "relative" }}
        aria-label={n ? `Powiadomienia: ${pluralN(n, PL.alert)} nierozwiązanych` : "Powiadomienia: brak nierozwiązanych alertów"}
        aria-expanded={open}
        aria-controls="sgc-notif"
        onClick={() => setUi((s) => ({ notif: !s.notif, gq: "" }))}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#C9C9CF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />
        </svg>
        {n > 0 && (
          <span
            className="mono"
            aria-hidden="true"
            style={{
              position: "absolute",
              top: -3,
              right: -4,
              minWidth: 16,
              height: 16,
              borderRadius: 8,
              background: "#F06363",
              color: "#0A0A0B",
              fontSize: 10,
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "0 4px",
            }}
          >
            {n}
          </span>
        )}
      </button>
      {open && (
        <PopCard id="sgc-notif" className="sgc-notif-pop" label="Nierozwiązane alerty" style={{ right: 0, top: 38, width: 340 }}>
          <div className="ch">
            <span className="ct">Nierozwiązane alerty</span>
            <button type="button" className="lnk" onClick={() => ctl.go(href.alerts(), { aOpen: true, aSev: "all" })}>
              Wszystkie
            </button>
          </div>
          {sortedOpenAlerts.slice(0, 6).map((a) => (
            <button
              key={a.id}
              type="button"
              className="nv"
              style={{ height: "auto", padding: "9px 14px", borderRadius: 0, alignItems: "flex-start", color: "#EDEDEF", borderBottom: "1px solid #1A1A1E" }}
              onClick={() => ctl.go(href.alerts(), { alertSel: a.id })}
            >
              <span className="dot" aria-hidden="true" style={{ marginTop: 5, background: sevColor(a.sev) }} />
              <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
                <span style={{ fontSize: 12.5, whiteSpace: "normal" }}>{a.title}</span>
                <span style={{ fontSize: 11.5, color: "#8A8A93" }}>
                  {fname(a.fac)} · {a.time}
                </span>
              </span>
            </button>
          ))}
          {sortedOpenAlerts.length === 0 && <div style={{ padding: 14, color: "#8A8A93", fontSize: 12 }}>Brak nierozwiązanych alertów</div>}
        </PopCard>
      )}
    </div>
  );
}

function initials(name: string): string {
  const w = name
    .replace(/\(.*?\)/g, "")
    .split(/\s+/)
    .filter((x) => /\p{L}/u.test(x));
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function UserBlock() {
  const { user, logout } = useSession();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useDismiss(open, wrap, () => setOpen(false), btn);
  const role = ROLE_LABEL[user.role];
  return (
    <div ref={wrap} className="sgc-pop-anchor" style={{ position: "relative" }}>
      <button
        ref={btn}
        type="button"
        className="row"
        style={{ gap: 8, appearance: "none", border: 0, background: "transparent", padding: 0, color: "inherit", cursor: "pointer", textAlign: "left", minWidth: 0 }}
        aria-expanded={open}
        aria-controls="sgc-user"
        aria-label={`Konto: ${user.displayName}, ${role}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          aria-hidden="true"
          style={{ width: 28, height: 28, borderRadius: "50%", background: "#232327", border: "1px solid #2E2E33", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 600, flex: "none" }}
        >
          {initials(user.displayName)}
        </span>
        <span aria-hidden="true" style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
          <span style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}>{user.displayName}</span>
          <span style={{ fontSize: 11, color: "#8A8A93" }}>{role}</span>
        </span>
      </button>
      {open && (
        <PopCard id="sgc-user" className="sgc-notif-pop" label="Konto" style={{ right: 0, top: 38, width: 220, padding: 4 }}>
          <button type="button" className="nv" style={{ color: "#EDEDEF" }} onClick={() => void logout()}>
            Wyloguj (zmień konto)
          </button>
        </PopCard>
      )}
    </div>
  );
}
