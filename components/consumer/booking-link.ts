import type { Slot } from "@/lib/client";

/**
 * Kontekst rezerwacji w adresie URL — przetrwa logowanie, odświeżenie i „wstecz”.
 * /rezerwacja?obiekt=…&zasob=…&od=…&do=…&osoby=…
 */
export function bookingHref(facilityId: string, slot: Pick<Slot, "resourceId" | "startAt" | "endAt">, partySize: number): string {
  const q = new URLSearchParams({ obiekt: facilityId, zasob: slot.resourceId, od: slot.startAt, do: slot.endAt, osoby: String(partySize) });
  return `/rezerwacja?${q.toString()}`;
}

export function facilityHref(facilityId: string, opts: { day?: string; partySize?: number } = {}): string {
  const q = new URLSearchParams();
  if (opts.day) q.set("dzien", opts.day);
  if (opts.partySize) q.set("osoby", String(opts.partySize));
  const s = q.toString();
  return `/obiekty/${encodeURIComponent(facilityId)}${s ? `?${s}` : ""}`;
}
