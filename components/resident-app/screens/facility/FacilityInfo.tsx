"use client";

import { OSM_ATTRIBUTION } from "@/lib/client";
import type { OrderView } from "../../state/selectors";
import { Accordion } from "../../ui/Accordion";
import { SectionTitle } from "./shared";

// Sekcje informacyjne pod terminem, w kolejności prototypu:
// Cena i aktywności → O obiekcie → Na miejscu → Godziny otwarcia → Wejście → Zasady obiektu.
// Teksty opisowe to DEMO z lib/demo/content (fv.content) — selektor tylko je przekazuje.
// Obiekty z OpenStreetMap to prawdziwe miejsca z wymyślonym grafikiem: dostają jawne oznaczenia
// „dane demonstracyjne” pod podsumowaniem i na końcu listy (z atrybucją ODbL). Pilot wygląda jak w prototypie.

export function FacilityPrice({ o }: { o: OrderView }) {
  return (
    <section className="flex flex-col gap-[14px] px-[16px] pt-[32px]">
      <SectionTitle>Cena i aktywności</SectionTitle>
      <div className="flex items-baseline gap-[8px]">
        <span className="text-[28px] font-[700] tracking-[-0.025em]">{o.priceBig}</span>
        <span className="text-[14px] text-sg-text-2">{o.priceUnit}</span>
      </div>
      {/* Lista dyscyplin to tylko etykiety, nie filtry — stąd <span>, nie przyciski. */}
      <div className="flex flex-wrap gap-[8px]">
        {o.sports.map((x) => (
          <span
            key={x}
            className="flex h-[34px] items-center rounded-[8px] px-[12px] text-[14px] font-[500] shadow-[inset_0_0_0_1px_#262629]"
          >
            {x}
          </span>
        ))}
      </div>
    </section>
  );
}

export function FacilityAbout({ o }: { o: OrderView }) {
  return (
    <section className="flex flex-col gap-[10px] px-[16px] pt-[32px]">
      <SectionTitle>O obiekcie</SectionTitle>
      <p className="m-0 text-[15px] leading-[1.55] text-sg-para">{o.fv.content.about}</p>
    </section>
  );
}

export function FacilityAmenities({ o }: { o: OrderView }) {
  return (
    <section className="flex flex-col px-[16px] pt-[32px]">
      <SectionTitle className="mb-[6px]">Na miejscu</SectionTitle>
      {o.fv.content.amenities.map(([k, v]) => (
        // box-content: w prototypie 46 + 1 px linii (bez border-box) — wiersz ma 47 px.
        <div key={k} className="box-content flex h-[46px] items-center justify-between border-b border-sg-line text-[15px]">
          <span>{k}</span>
          {/* „Tak” pogrubione, a „Nie”/„Brak”/opis szarym — oko od razu wyłapuje, czego brakuje. */}
          <span className={v === "Tak" ? "font-[600]" : "text-sg-text-2"}>{v}</span>
        </div>
      ))}
    </section>
  );
}

export function FacilityHours({ o, open, onToggle }: { o: OrderView; open: boolean; onToggle: () => void }) {
  return (
    <section className="flex flex-col px-[16px] pt-[20px]">
      {/* Prototyp miał na sztywno "Dziś do 21:00"; tu liczone z godzin szkoły na dziś (lib/demo/content). */}
      <Accordion title="Godziny otwarcia" open={open} onToggle={onToggle} aside={o.fv.content.hoursToday}>
        <div className="flex animate-[sg-fade_220ms_ease] flex-col">
          {o.fv.content.hoursRows.map(([k, v]) => (
            <div key={k} className="flex h-[42px] items-center justify-between text-[15px]">
              <span className="text-sg-text-2">{k}</span>
              <span className="font-[500]">{v}</span>
            </div>
          ))}
        </div>
      </Accordion>
    </section>
  );
}

export function FacilityEntry({ o }: { o: OrderView }) {
  return (
    <section className="flex flex-col gap-[8px] px-[16px] pt-[28px]">
      <SectionTitle>Wejście</SectionTitle>
      <p className="m-0 text-[17px] font-[600]">{o.entryTitle}</p>
      <p className="m-0 text-[15px] leading-[1.5] text-sg-text-2">{o.entryText}</p>
    </section>
  );
}

export function FacilityRules({ o, open, onToggle }: { o: OrderView; open: boolean; onToggle: () => void }) {
  return (
    // Ostatnia sekcja ma dolny padding 28 px — oddech nad stopką.
    <section className="flex flex-col px-[16px] pb-[28px] pt-[20px]">
      <Accordion title="Zasady obiektu" open={open} onToggle={onToggle}>
        <ul className="m-0 flex animate-[sg-fade_220ms_ease] list-none flex-col p-0 pt-[8px]">
          {o.fv.content.rules.map((t) => (
            <li key={t} className="py-[9px] text-[15px] leading-[1.45] text-sg-para">
              {t}
            </li>
          ))}
        </ul>
      </Accordion>
    </section>
  );
}

/** Klasa linku w wyciszonym bloku źródeł: podkreślenie (nie tylko kolor) i cel dotyku ≥ 24 px. */
const SOURCE_LINK = "inline-flex min-h-[24px] items-center underline decoration-[rgba(245,245,245,0.45)] underline-offset-[3px]";

/**
 * Źródło danych prawdziwego obiektu (tylko OSM): godziny i ceny są demonstracyjne, a nazwa, adres
 * i położenie pochodzą z OpenStreetMap — licencja ODbL wymaga widocznej atrybucji z linkiem.
 */
export function FacilityDataSource({ o }: { o: OrderView }) {
  const origin = o.fv.facility.origin;
  if (origin?.source !== "OSM") return null;
  return (
    <section aria-label="Źródło danych" className="flex flex-col gap-[6px] px-[16px] pb-[28px] text-[13px] leading-[1.45] text-sg-text-2">
      <p className="m-0">{o.fv.content.dataNote}</p>
      {!origin.addressVerified ? <p className="m-0">Dokładny adres nie jest potwierdzony w OpenStreetMap — położenie pokazuje mapa.</p> : null}
      <p className="m-0">
        Dane obiektu:{" "}
        {origin.osmUrl ? (
          <a href={origin.osmUrl} target="_blank" rel="noopener noreferrer" className={SOURCE_LINK}>
            obiekt w OpenStreetMap
          </a>
        ) : (
          "OpenStreetMap"
        )}{" "}
        ·{" "}
        <a href={OSM_ATTRIBUTION.url} target="_blank" rel="noopener noreferrer" className={SOURCE_LINK}>
          {OSM_ATTRIBUTION.label}
        </a>{" "}
        ({OSM_ATTRIBUTION.licence})
      </p>
    </section>
  );
}
