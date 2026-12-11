"use client";

import { useEffect } from "react";
import { useResident } from "../../state/store";
import { selectOrder } from "../../state/selectors";
import { RouteBand } from "../../map/RouteBand";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Spinner } from "../../ui/Spinner";
import { FacilityHeader } from "./FacilityHeader";
import { FacilitySummary } from "./FacilitySummary";
import { FacilityGallery } from "./FacilityGallery";
import { FacilityTerm } from "./FacilityTerm";
import { FacilityAbout, FacilityAmenities, FacilityEntry, FacilityHours, FacilityPrice, FacilityRules } from "./FacilityInfo";
import { FacilityFooter, footerBottomCss } from "./FacilityFooter";
import { FacilityDataSource } from "./FacilityInfo";
import { SheetFooter } from "../../sheet/SheetFooter";
import { scrollToTerm } from "./shared";

// Ekran obiektu — faza 2 otwarcia. Faza 1 (arkusz 96 px, kamera leci do obiektu i rysuje trasę)
// nie renderuje nic: Sheet montuje ten komponent dopiero, gdy `state.reveal` = true (po 560 ms).
//
// Układ: przewijana lista sekcji + stopka przyklejona do dołu. Lista kończy się `footerHeight` nad dołem,
// więc stopka niczego nie zasłania. Root ma inset 0 (nie 18 px jak inne ekrany) — w prototypie
// pełnoekranowy obiekt przykrywa uchwyt arkusza, a nagłówek ma własne 56 px u góry (--sg-top).
export function Facility() {
  const { state, actions, data } = useResident();
  const o = selectOrder(state, data);

  // Błąd zamówienia po zamknięciu płatności (np. blokada wygasła) → pokaż go przy wyborze terminu.
  const orderError = state.pay.step === "none" ? state.pay.error : null;
  useEffect(() => {
    if (orderError) scrollToTerm();
  }, [orderError]);

  if (!o) return <FacilityFallback />;

  // Hold założony (serwer trzyma miejsca) → w stopce licznik; bez tego licznik byłby „15:00” bez pokrycia.
  const holdExpiresAt = state.pay.bookingIds.length > 0 ? state.pay.holdExpiresAt : null;

  return (
    <div className="absolute inset-0 animate-[sg-fade_320ms_ease] bg-sg-canvas">
      <div
        className="sg-noscroll absolute left-0 right-0 top-0 overflow-y-auto scroll-smooth"
        // Dynamiczne: z przyciskiem toru i z licznikiem blokady stopka jest wyższa.
        style={{ bottom: footerBottomCss(o, Boolean(holdExpiresAt)) }}
      >
        <FacilityHeader o={o} onBack={actions.back} />
        <RouteBand facilityId={o.fv.id} walkLabel={o.walkLabel} replayKey={state.routeNonce} />
        <FacilitySummary o={o} />
        <FacilityGallery photos={o.fv.photos} kind={o.fv.kind} photo={state.photo} onPhoto={actions.setPhoto} />
        <FacilityTerm
          o={o}
          days={data.days}
          dayIndex={state.filters.dayIndex}
          party={state.filters.party}
          error={orderError}
          actions={actions}
        />
        <FacilityPrice o={o} />
        <FacilityAbout o={o} />
        <FacilityAmenities o={o} />
        <FacilityHours o={o} open={state.hoursOpen} onToggle={actions.toggleHours} />
        <FacilityEntry o={o} />
        <FacilityRules o={o} open={state.rulesOpen} onToggle={actions.toggleRules} />
        <FacilityDataSource o={o} />
      </div>
      {/* Stopka w slocie arkusza: przy reveal (96 px → pełny) stoi od razu przy dole, jak w prototypie. */}
      <SheetFooter className="animate-[sg-fade_320ms_ease]">
        <FacilityFooter o={o} holdExpiresAt={holdExpiresAt} skewMs={data.skewMs} actions={actions} />
      </SheetFooter>
    </div>
  );
}

/**
 * Obiekt jeszcze nieznany (katalog się ładuje, np. wejście z linku ?s=facility&f=…) albo błąd API.
 * Prototyp nie ma takiego stanu — dajemy minimum: "Wróć", a do tego spinner albo komunikat z ponowieniem.
 */
function FacilityFallback() {
  const { actions, data } = useResident();
  return (
    <div className="absolute inset-0 animate-[sg-fade_320ms_ease] bg-sg-canvas">
      <div className="flex flex-col px-[16px] pb-[14px] pt-[var(--sg-top,56px)]">
        <button
          type="button"
          aria-label="Wróć"
          onClick={actions.back}
          className="-ml-[12px] flex size-[44px] items-center justify-center border-0 bg-transparent text-sg-text"
        >
          <Icon name="back" />
        </button>
        {data.status === "error" ? (
          <div className="mt-[20px] flex flex-col gap-[14px]">
            <p role="alert" className="m-0 text-[15px] leading-[1.5] text-sg-error">
              Nie udało się wczytać obiektu.
            </p>
            <Button variant="secondary" onClick={() => data.retry()}>
              Spróbuj ponownie
            </Button>
          </div>
        ) : data.status === "ready" ? (
          // Katalog wczytany, a obiektu brak (np. stary link do obiektu, który nie jest już ACTIVE).
          <p role="alert" className="m-0 mt-[20px] text-[15px] leading-[1.5] text-sg-text-2">
            Ten obiekt jest teraz niedostępny.
          </p>
        ) : (
          <div role="status" aria-label="Wczytujemy obiekt" className="mt-[20px] flex">
            <Spinner variant="on-dark" />
          </div>
        )}
      </div>
    </div>
  );
}
