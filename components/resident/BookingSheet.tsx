"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useSession } from "../auth/Session";
import {
  formatLongDay,
  formatPrice,
  formatRange,
  getApi,
  isApiError,
  newRequestId,
  userMessage,
  type Facility,
  type Resource,
  type Slot,
} from "@/lib/client";
import { Button } from "../ui/Button";
import { Notice } from "../ui/States";

export interface SlotChoice {
  slot: Slot;
  resource: Resource;
  facility: Facility;
  partySize: number;
}

/**
 * Potwierdzenie wyboru → POST /bookings/hold. Sukces pokazujemy dopiero po odpowiedzi serwera.
 * 409 (zajęte w międzyczasie) → czytelny komunikat + odświeżenie listy terminów.
 */
export function BookingSheetBody({ choice, onConflict, onClose }: { choice: SlotChoice; onConflict: () => void; onClose: () => void }) {
  const router = useRouter();
  const { user } = useSession();
  const { slot, resource, facility, partySize } = choice;
  const [asGroup, setAsGroup] = useState(facility.rules.bookingMode === "GROUPS_ONLY");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const key = useRef(newRequestId());
  const groupsOnly = facility.rules.bookingMode === "GROUPS_ONLY";
  const price = slot.priceGrosze;

  async function hold() {
    setPending(true);
    setError(null);
    try {
      const res = await getApi().hold(
        { resourceId: resource.id, startAt: slot.startAt, endAt: slot.endAt, partySize, ...(asGroup && user.groupId ? { groupId: user.groupId } : {}) },
        key.current,
      );
      router.push(`/app/bookings/${encodeURIComponent(res.booking.id)}`);
    } catch (e) {
      setError(e);
      setPending(false);
      key.current = newRequestId();
      if (isApiError(e) && e.status === 409) onConflict();
    }
  }

  const conflict = isApiError(error) && error.status === 409;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
        <dt className="text-ink-muted">Obiekt</dt>
        <dd className="font-medium">{facility.name}</dd>
        <dt className="text-ink-muted">Część obiektu</dt>
        <dd>{resource.name}</dd>
        <dt className="text-ink-muted">Termin</dt>
        <dd className="tabular">
          {formatLongDay(slot.startAt)}, {formatRange(slot.startAt, slot.endAt)}
        </dd>
        <dt className="text-ink-muted">Osoby</dt>
        <dd>{partySize}</dd>
        <dt className="text-ink-muted">Cena</dt>
        <dd className="font-semibold">
          {formatPrice(price)}
          {resource.mode === "CAPACITY" && price > 0 && <span className="font-normal text-ink-muted"> ({formatPrice(resource.priceGrossGrosze)} / os.)</span>}
        </dd>
      </dl>

      {user.groupId && (
        <label className="flex items-start gap-2 text-[15px]">
          <input type="checkbox" className="mt-1 size-4 accent-brand" checked={asGroup} onChange={(e) => setAsGroup(e.target.checked)} disabled={groupsOnly} />
          <span>
            Rezerwuję w imieniu mojej grupy
            {groupsOnly && <span className="block text-sm text-ink-muted">Ten obiekt przyjmuje wyłącznie zarejestrowane grupy.</span>}
          </span>
        </label>
      )}

      <p className="text-sm text-ink-muted">
        Po kliknięciu termin zostanie zablokowany dla Ciebie na 15 minut — w tym czasie potwierdzisz płatność (symulowaną).
      </p>

      {error ? (
        <Notice tone={conflict ? "warn" : "danger"} title={conflict ? "Ktoś był szybszy" : "Nie udało się zablokować terminu"}>
          {conflict ? "Ten termin został właśnie zajęty. Lista terminów została odświeżona — wybierz inny." : userMessage(error)}
        </Notice>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose}>
          {conflict ? "Wybierz inny termin" : "Anuluj"}
        </Button>
        {!conflict && (
          <Button onClick={hold} loading={pending} data-testid="confirm-hold">
            Zarezerwuj
          </Button>
        )}
      </div>
    </div>
  );
}
