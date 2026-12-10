"use client";

import { useEffect, useState } from "react";

/**
 * Odliczanie do `expiresAt` według ZEGARA SERWERA (skewMs z /meta lub serverNow z odpowiedzi hold).
 * Wynik jest informacyjny — o ważności zawsze decyduje serwer (410 HOLD_EXPIRED).
 */
export function useServerCountdown(expiresAt: string | null | undefined, skewMs: number) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!expiresAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  if (!expiresAt) return { remainingMs: 0, expired: false };
  const remainingMs = Date.parse(expiresAt) - (now + skewMs);
  return { remainingMs: Math.max(0, remainingMs), expired: remainingMs <= 0 };
}
