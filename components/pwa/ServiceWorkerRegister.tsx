"use client";
/**
 * Rejestracja service workera — tylko w buildzie produkcyjnym. W dev (i gdy NEXT_PUBLIC_DISABLE_SW=1)
 * wyrejestrowujemy pozostałości, bo SW z wcześniejszego `next start` na tym samym porcie
 * podawałby stare chunki pod `next dev`.
 * Wersja w adresie (?v=) pochodzi z next.config.ts (moment builda) → każdy build to nowy SW i nowy cache.
 */
import { useEffect } from "react";

const SW_VERSION = process.env.NEXT_PUBLIC_SW_VERSION ?? "0";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DISABLE_SW === "1") {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => void r.unregister()))
        .catch(() => {});
      return;
    }
    const register = () => {
      navigator.serviceWorker
        .register(`/sw.js?v=${encodeURIComponent(SW_VERSION)}`, { scope: "/", updateViaCache: "none" })
        .catch(() => {
          // Brak SW = aplikacja działa normalnie, tylko bez strony offline.
        });
    };
    // Po `load`, żeby rejestracja i precache nie konkurowały z pierwszym renderem mapy.
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);
  return null;
}
