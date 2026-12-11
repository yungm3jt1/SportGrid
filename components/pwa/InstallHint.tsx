"use client";
/**
 * Podpowiedź „Dodaj do ekranu początkowego” — iOS nie ma `beforeinstallprompt`, więc jedyną drogą
 * jest menu Udostępnij. Pokazujemy ją tylko w Safari na iPhonie/iPadzie, poza trybem standalone,
 * po pierwszej udanej akcji (potwierdzona rezerwacja / bilet) albo przy drugiej wizycie.
 * Mała i nieblokująca: nad dolną nawigacją, chowa się, gdy otwarty jest arkusz modalny.
 * Zamknięcie zapamiętujemy w localStorage.
 */
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

const KEY_DISMISSED = "sg-install-hint-dismissed";
const KEY_VISITS = "sg-visits";
const KEY_EARNED = "sg-install-hint-earned";
const SESSION_SEEN = "sg-visit-counted";

/** Ekrany z dolną nawigacją — tylko tam podpowiedź ma gdzie stanąć. */
const SHOWN_ON = new Set(["home", "tickets", "profile"]);
/** Ekrany oznaczające udaną akcję. */
const SUCCESS = new Set(["confirmed", "ticket"]);

function store(kind: "local" | "session") {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null; // tryb prywatny / zablokowane dane witryny
  }
}

function isIosSafariBrowser(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  // Chrome/Firefox/Edge na iOS mają inne menu — instrukcja „Udostępnij →” by nie pasowała.
  const safari = /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = nav.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  return ios && safari && !standalone;
}

export function InstallHint() {
  const params = useSearchParams();
  const screen = params.get("s") ?? "home";
  const [eligible, setEligible] = useState(false);
  const [earned, setEarned] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  // Jednorazowo po montażu: czy to iOS Safari, licznik wizyt (raz na sesję karty).
  useEffect(() => {
    if (!isIosSafariBrowser()) return;
    const ls = store("local");
    const ss = store("session");
    if (!ls || ls.getItem(KEY_DISMISSED) === "1") return;
    let visits = Number(ls.getItem(KEY_VISITS) ?? "0") || 0;
    if (ss && ss.getItem(SESSION_SEEN) !== "1") {
      ss.setItem(SESSION_SEEN, "1");
      visits += 1;
      ls.setItem(KEY_VISITS, String(visits));
    }
    setEligible(true);
    setEarned(visits >= 2 || ls.getItem(KEY_EARNED) === "1");
  }, []);

  useEffect(() => {
    if (!eligible || !SUCCESS.has(screen)) return;
    store("local")?.setItem(KEY_EARNED, "1");
    setEarned(true);
  }, [eligible, screen]);

  // Arkusze AuthSheet/PaySheet to role=dialog aria-modal — podpowiedź ma być pod nimi, więc znika.
  useEffect(() => {
    if (!eligible) return;
    const check = () => setModalOpen(document.querySelector('.sg-app [aria-modal="true"]') !== null);
    check();
    const mo = new MutationObserver(check);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [eligible]);

  if (!eligible || !earned || modalOpen || !SHOWN_ON.has(screen)) return null;

  const dismiss = () => {
    store("local")?.setItem(KEY_DISMISSED, "1");
    setEligible(false);
  };

  return (
    <div
      role="status"
      className="fixed left-1/2 z-[30] flex w-[min(398px,calc(100%-32px))] -translate-x-1/2 animate-[sg-in_260ms_ease_both] items-center gap-[10px] rounded-[8px] bg-sg-surface-2 py-[10px] pl-[14px] pr-[6px] text-[13px] leading-[1.35] text-sg-para shadow-[0_6px_24px_rgba(0,0,0,0.55)]"
      // Nad dolną nawigacją (56 px + pasek gestów) z odstępem 8 px.
      style={{ bottom: "calc(56px + max(20px, var(--sg-sab, 0px)) + 8px)" }}
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-sg-text">
        <path d="M10 2.5v10M6.5 6 10 2.5 13.5 6" />
        <path d="M6.5 9H5v8.5h10V9h-1.5" />
      </svg>
      <span className="grow">
        <span className="font-[600] text-sg-text">Dodaj do ekranu początkowego:</span> Udostępnij → Do ekranu początkowego
      </span>
      <button
        type="button"
        aria-label="Zamknij podpowiedź"
        onClick={dismiss}
        className="flex h-[36px] w-[36px] shrink-0 items-center justify-center border-0 bg-transparent text-sg-text-2"
      >
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3 3l8 8M11 3l-8 8" />
        </svg>
      </button>
    </div>
  );
}
