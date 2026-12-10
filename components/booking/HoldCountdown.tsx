"use client";

import { useEffect, useRef } from "react";
import { formatCountdown } from "@/lib/client";
import { cn } from "../ui/cn";
import { useServerCountdown } from "./useServerCountdown";

/** Pasek „Termin zablokowany dla Ciebie 14:32”. Wywołuje onExpire raz po upływie czasu. */
export function HoldCountdown({ expiresAt, skewMs, onExpire }: { expiresAt: string; skewMs: number; onExpire?: () => void }) {
  const { remainingMs, expired } = useServerCountdown(expiresAt, skewMs);
  const urgent = remainingMs < 2 * 60000;
  const firedFor = useRef<string | null>(null);
  const cb = useRef(onExpire);
  cb.current = onExpire;

  useEffect(() => {
    if (expired && firedFor.current !== expiresAt) {
      firedFor.current = expiresAt;
      cb.current?.();
    }
  }, [expired, expiresAt]);

  return (
    <div
      data-testid="hold-countdown"
      className={cn(
        "flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-sm",
        expired ? "border-line bg-sunken text-ink-muted" : urgent ? "border-warn/30 bg-warn-soft text-ink" : "border-brand/20 bg-brand-soft text-brand-ink",
      )}
    >
      <span>{expired ? "Blokada terminu wygasła" : "Termin zablokowany dla Ciebie — dokończ płatność w ciągu"}</span>
      <span className="tabular text-base font-semibold" aria-hidden="true">
        {formatCountdown(remainingMs)}
      </span>
      <span className="sr-only" aria-live="polite">
        {expired ? "Blokada terminu wygasła." : urgent ? "Zostały mniej niż 2 minuty na płatność." : ""}
      </span>
    </div>
  );
}
