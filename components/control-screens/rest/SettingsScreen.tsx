"use client";

import { Btn, CardHead, PageHead, Screen, sx, useControl, useScreenTitle } from "@/components/control-ui";
import { DemoStageCard } from "./DemoStageCard";

// G6: Ustawienia — 1:1 z projektu (wartości statyczne, DEMO); zapis to symulacja (toast).

const ORG: readonly (readonly [string, string, boolean?])[] = [
  ["Nazwa", "MOSiR „Bystrzyca” sp. z o.o."],
  ["Strefa czasowa", "Europe/Warsaw"],
  ["Domyślna cena energii", "0,92 zł/kWh", true],
  ["Linia bazowa oszczędności", "12 mies. przed wdrożeniem, korekta pogodowa"],
];
const SAFETY: readonly (readonly [string, string, boolean?])[] = [
  ["Urządzenia krytyczne i bezpieczeństwa", "Zdalne sterowanie zablokowane"],
  ["Urządzenia niekrytyczne", "Sterowanie z listy zatwierdzonej"],
  ["Potwierdzenie wykonania", "Wymagany pomiar stanu po poleceniu"],
  ["Limit czasu potwierdzenia", "5 s", true],
  ["Dziennik poleceń", "Przechowywany 5 lat"],
];

function Section({ title, rows }: { title: string; rows: typeof ORG }) {
  return (
    <section className="card" aria-label={title}>
      <CardHead title={title} />
      <div style={sx("padding:4px 14px 8px")}>
        {rows.map(([l, v, mono]) => (
          <div key={l} className="kvl">
            <span className="mut">{l}</span>
            <span className={mono ? "mono" : undefined}>{v}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function SettingsScreen() {
  useScreenTitle("Ustawienia");
  const ctl = useControl();
  return (
    <Screen style={sx("max-width:860px")}>
      <PageHead title="Ustawienia" sub="Organizacja, bezpieczeństwo sterowania i parametry finansowe" />
      <DemoStageCard />
      <Section title="Organizacja" rows={ORG} />
      <Section title="Bezpieczeństwo sterowania" rows={SAFETY} />
      <div className="row">
        <Btn variant="primary" onClick={() => ctl.flash("Ustawienia zapisane (symulacja)")}>
          Zapisz ustawienia
        </Btn>
      </div>
    </Screen>
  );
}
