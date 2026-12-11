"use client";
/**
 * Screen Wake Lock, gdy `active` (bilet / bramka): ekran nie gaśnie przy skanowaniu QR.
 * iOS 16.4+ (w aplikacji z ekranu początkowego od 18.4). System zwalnia blokadę, gdy karta
 * znika z ekranu — pobieramy ją ponownie po powrocie. Brak wsparcia lub odmowa = cicho nic.
 */
import { useEffect } from "react";

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let disposed = false;

    const acquire = async () => {
      if (disposed || document.visibilityState !== "visible") return;
      if (sentinel && !sentinel.released) return;
      try {
        const s = await navigator.wakeLock.request("screen");
        // Efekt mógł zostać posprzątany w trakcie oczekiwania — nie zostawiaj wiszącej blokady.
        if (disposed) {
          void s.release().catch(() => {});
          return;
        }
        sentinel = s;
      } catch {
        // NotAllowedError (np. tryb oszczędzania energii) — bilet działa i bez tego.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void acquire();
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => {});
      sentinel = null;
    };
  }, [active]);
}
