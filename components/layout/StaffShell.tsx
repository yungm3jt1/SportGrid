"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "../auth/Session";
import { Clock, UserBlock } from "../control-ui/Shell";
import { Legacy } from "../control-ui/Page";
import { DemoTag } from "../control-ui/Tag";
import { ThemeToggle } from "../control-ui/ThemeToggle";
import { useCatalog } from "@/lib/client/catalog";

export interface NavItem {
  href: string;
  label: string;
  /** zawartość <svg viewBox="0 0 24 24"> (ścieżki) */
  icon: ReactNode;
  /** dokładne dopasowanie ścieżki (dla strony głównej sekcji) */
  exact?: boolean;
  /** nagłówek grupy w nawigacji (np. „Operacje”) — pokazywany przy pierwszej pozycji grupy */
  group?: string;
}

function Icon({ children, on }: { children: ReactNode; on: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={on ? "#EDEDEF" : "#8A8A93"} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      {children}
    </svg>
  );
}

/** Znak SPORTGRID — ten sam co w panelu MOSiR (SPORTGRID CONTROL). */
function Brand({ sub }: { sub: string }) {
  return (
    <>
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
          {sub}
        </span>
      </div>
    </>
  );
}

/**
 * Układ personelu poza MOSiR (szkoła, gmina) — ta sama powłoka, paleta, typografia i komponenty co SPORTGRID CONTROL
 * (klasy .sgc z styles/control.css). Treść stron (komponenty Tailwind) jest osadzona w Legacy, czyli z tokenami CONTROL.
 */
export function StaffShell({ roleLabel, nav, children }: { roleLabel: string; nav: NavItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const { user } = useSession();
  const catalog = useCatalog();
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => setNavOpen(false), [pathname]);

  const isActive = (item: NavItem) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
  const current = nav.find(isActive);
  const school = user.schoolId ? catalog.data?.schoolById.get(user.schoolId) : undefined;
  const ownCount = user.schoolId ? (catalog.data?.facilities.filter((f) => f.schoolId === user.schoolId).length ?? 0) : 0;
  const crumbRoot = user.role === "SCHOOL" ? "Szkoła" : roleLabel;

  return (
    <div className="sgc sgc-root" data-label={`SPORTGRID · ${roleLabel}`}>
      <aside className="sgc-aside" data-nav-open={navOpen ? "true" : "false"} aria-label="Panel boczny">
        <a href="#sgc-main" className="sgc-sr">
          Przejdź do treści
        </a>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 6px" }}>
          <Brand sub={user.role === "SCHOOL" ? "SZKOŁA" : "PANEL"} />
          <button type="button" className="btn bg bsm sgc-menu-btn" style={{ marginLeft: "auto" }} aria-expanded={navOpen} aria-controls="sgc-nav" onClick={() => setNavOpen((v) => !v)}>
            {navOpen ? "Zamknij menu" : "Menu"}
          </button>
        </div>
        <div style={{ border: "1px solid #1E1E22", borderRadius: 7, padding: "7px 9px", display: "flex", flexDirection: "column", gap: 1 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>{school?.name ?? roleLabel}</span>
          <span style={{ fontSize: 11.5, color: "#8A8A93" }}>
            {user.role === "SCHOOL" ? `Lublin · obiekty: ${ownCount} · pierwszeństwo w godzinach lekcji` : "Lublin · pilotaż Sport po dzwonku"}
          </span>
        </div>
        <nav id="sgc-nav" className="sgc-nav" aria-label="Nawigacja główna" style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {nav.map((item, i) => {
            const on = isActive(item);
            return (
              <div key={item.href} style={{ display: "flex", flexDirection: "column" }}>
                {item.group && item.group !== nav[i - 1]?.group && (
                  <div className="lbl" style={{ padding: `${i > 0 ? 13 : 0}px 10px 4px` }}>
                    {item.group}
                  </div>
                )}
                <Link href={item.href} className="nv" aria-current={on ? "page" : undefined} style={on ? { background: "#1A1A1E", color: "#EDEDEF" } : { color: "#A1A1AA" }}>
                  <Icon on={on}>{item.icon}</Icon>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.label}</span>
                </Link>
              </div>
            );
          })}
        </nav>
        <div className="sgc-demo-box" style={{ marginTop: "auto", border: "1px dashed #2E2E33", borderRadius: 7, padding: "9px 10px", display: "flex", flexDirection: "column", gap: 4 }}>
          <DemoTag style={{ alignSelf: "flex-start" }} />
          <span style={{ fontSize: 11.5, color: "#A1A1AA", lineHeight: 1.4 }}>Dane syntetyczne (stałe ziarno). Rezerwacje, płatności i urządzenia działają na demonstracyjnym zbiorze danych.</span>
        </div>
      </aside>
      <div className="sgc-col">
        <header className="sgc-header">
          <div className="row" style={{ fontSize: 13, minWidth: 0, flex: "1 1 220px" }}>
            <span className="dim">{crumbRoot}</span>
            <span style={{ color: "#3A3A40" }} aria-hidden="true">
              /
            </span>
            <span style={{ fontWeight: 500 }} aria-current="page">
              {current?.label ?? roleLabel}
            </span>
          </div>
          <Clock />
          <ThemeToggle />
          <UserBlock />
        </header>
        <main id="sgc-main" className="sgc-main" tabIndex={-1}>
          <Legacy style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>{children}</Legacy>
        </main>
      </div>
    </div>
  );
}

/** Nagłówek strony — typografia CONTROL (h1.ttl + opis .mut), ten sam co PageHead w panelu MOSiR. */
export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 4 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
        {eyebrow && <div className="dim" style={{ fontSize: 12.5 }}>{eyebrow}</div>}
        <h1 className="ttl">{title}</h1>
        {description && <p className="mut" style={{ maxWidth: 820 }}>{description}</p>}
      </div>
      {actions && (
        <div className="row" style={{ flexWrap: "wrap" }}>
          {actions}
        </div>
      )}
    </div>
  );
}

/** Ikony nawigacji (ścieżki SVG 24×24, stroke). */
export const NAV_ICONS = {
  dashboard: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  calendar: <path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  match: <path d="M4 6h7M4 12h4M4 18h7M14 6l3 3 3-3M17 9v9M13 15h8" />,
  device: <path d="M12 3v3M5.6 5.6l2.1 2.1M3 12h3M18 12h3M16.3 7.7l2.1-2.1M8 21h8M10 17h4M12 9a4 4 0 0 1 2 7.5V17h-4v-.5A4 4 0 0 1 12 9Z" />,
  report: <path d="M5 20V10M12 20V4M19 20v-7" />,
  bench: <path d="M4 18h16M7 18V9M12 18V6M17 18v-4" />,
  building: <path d="M4 20h16M6 20V8l6-4 6 4v12M10 20v-5h4v5M9 11h.01M15 11h.01" />,
};
