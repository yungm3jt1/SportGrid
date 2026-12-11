"use client";

/**
 * DEMO: ekran „Obiekty” (Main.dc.html 776–849): filtry, widok Lista / Mapa, panel zaznaczonego obiektu.
 * Poprawki: liczebnik „N obiektów/obiekt/obiekty”, pusty stan filtra, nazwa obiektu = prawdziwy link.
 * Pod spodem realne obiekty pilotażowe (system rezerwacji) i wejście do prawdziwego kreatora (data-testid="add-facility").
 */
import { Btn, BtnLink, Chip, Dot, Kvl, PageHead, RowLink, RowTh, Screen, Seg, SrOnly, TableScroll, href, sx, useControl } from "@/components/control-ui";
import { PL, pluralN } from "@/lib/demo/control/format";
import { FacilitiesMap } from "./maps";
import { PilotFacilitiesSection } from "./PilotFacilities";

const TYPES = ["Pływalnia", "Hala sportowa", "Stadion", "Lodowisko", "Boisko", "Kompleks rekreacyjny", "Inny"] as const;

export function FacilitiesScreen() {
  const ctl = useControl();
  const { state: s, facs, setUi, facById, startWizard } = ctl;
  const fq = s.fq.trim().toLowerCase();
  const rows = facs.filter((f) => (s.fType === "all" || f.type === s.fType) && (!fq || (f.name + " " + f.addr + " " + f.mgr).toLowerCase().includes(fq)));
  const ms = s.mapSel ? facById(s.mapSel) : undefined;

  return (
    <Screen>
      <PageHead
        title="Obiekty"
        demo
        sub={`${pluralN(rows.length, PL.obiekt)} · dane obiektów, infrastruktura, systemy i wyniki finansowe`}
        actions={
          <>
            <BtnLink href={href.pilotWizard()} data-testid="add-facility">
              Dodaj obiekt pilotażowy
            </BtnLink>
            <Btn variant="primary" onClick={() => startWizard()}>
              Dodaj obiekt
            </Btn>
          </>
        }
      />

      <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
        <SrOnly as="label" htmlFor="fq">
          Szukaj obiektu
        </SrOnly>
        <input
          id="fq"
          className="in"
          style={sx("width:260px;max-width:100%")}
          placeholder="Nazwa, adres lub kierownik…"
          value={s.fq}
          onChange={(e) => setUi({ fq: e.target.value })}
        />
        <SrOnly as="label" htmlFor="ftype">
          Typ obiektu
        </SrOnly>
        <select id="ftype" className="in" style={sx("width:200px;max-width:100%")} value={s.fType} onChange={(e) => setUi({ fType: e.target.value })}>
          <option value="all">Wszystkie typy</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <div style={{ marginLeft: "auto" }}>
          <Seg
            label="Widok obiektów"
            value={s.fView}
            onChange={(k) => setUi({ fView: k })}
            items={[
              { k: "list", l: "Lista" },
              { k: "map", l: "Mapa" },
            ]}
          />
        </div>
      </div>

      {s.fView === "list" ? (
        <div className="card">
          <TableScroll minWidth={1100} label="Lista obiektów">
            <thead>
              <tr>
                <th scope="col" style={{ width: "20%" }}>
                  Obiekt
                </th>
                <th scope="col" style={{ width: "11%" }}>
                  Typ
                </th>
                <th scope="col" style={{ width: "13%" }}>
                  Status
                </th>
                <th scope="col" style={{ width: "9%", textAlign: "right" }}>
                  Obłożenie
                </th>
                <th scope="col" style={{ width: "8%", textAlign: "right" }}>
                  Moc
                </th>
                <th scope="col" style={{ width: "9%", textAlign: "right" }}>
                  Koszt dziś
                </th>
                <th scope="col" style={{ width: "12%" }}>
                  Kierownik
                </th>
                <th scope="col" style={{ width: "13%" }}>
                  Systemy
                </th>
                <th scope="col" style={{ width: "5%", textAlign: "right" }}>
                  Alerty
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <RowTh>
                    <div style={sx("display:flex;flex-direction:column;gap:1px")}>
                      <RowLink href={href.facility(r.id)}>{r.name}</RowLink>
                      <span style={sx("font-size:11.5px;color:#8A8A93;font-weight:400")}>{r.addr}</span>
                    </div>
                  </RowTh>
                  <td className="mut">{r.type}</td>
                  <td>
                    <span className="row" style={{ gap: 7 }}>
                      <Dot css={r.dot} />
                      {r.stL}
                    </span>
                  </td>
                  <td className="mono" style={{ textAlign: "right" }}>
                    {r.occTxt}
                  </td>
                  <td className="mono" style={{ textAlign: "right" }}>
                    {r.kwTxt}
                  </td>
                  <td className="mono" style={{ textAlign: "right" }}>
                    {r.costTxt}
                  </td>
                  <td>{r.mgr}</td>
                  <td style={sx("white-space:normal;color:#A1A1AA;font-size:12px;min-width:180px")}>{r.sys}</td>
                  <td className="mono" style={sx("text-align:right", r.alertsStyle)}>
                    {r.alerts}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableScroll>
          {rows.length === 0 && <div style={sx("padding:24px;color:#8A8A93")}>Brak obiektów spełniających kryteria wyszukiwania.</div>}
        </div>
      ) : (
        <div style={sx("display:flex;flex-wrap:wrap;gap:16px")}>
          <FacilitiesMap facs={facs} selected={s.mapSel} onPick={(id) => setUi({ mapSel: id })} />
          <section className="card" aria-label="Zaznaczony obiekt" aria-live="polite" style={sx("flex:1 1 300px;align-self:flex-start")}>
            {ms ? (
              <>
                <div style={sx("padding:14px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid #222226")}>
                  <h2 style={sx("font-weight:600;font-size:15px")}>{ms.name}</h2>
                  <span className="dim" style={{ fontSize: 12 }}>
                    {ms.type} · {ms.addr}
                  </span>
                  <Chip style={{ alignSelf: "flex-start" }}>
                    <Dot css={ms.dot} />
                    {ms.stL}
                  </Chip>
                </div>
                <div style={sx("padding:4px 14px")}>
                  <Kvl label="Zużycie teraz" value={ms.kwTxt} />
                  <Kvl label="Obłożenie" value={ms.occTxt} />
                  <Kvl label="Koszt mediów dziś" value={ms.costTxt} />
                  <Kvl label="Kierownik" value={ms.mgr} mono={false} />
                  <Kvl label="Godziny" value={ms.hours} />
                </div>
                <div style={sx("padding:10px 14px 14px")}>
                  <BtnLink href={href.facility(ms.id)} variant="primary" style={{ width: "100%" }}>
                    Otwórz obiekt
                  </BtnLink>
                </div>
              </>
            ) : (
              <div style={sx("padding:20px;color:#8A8A93")}>Wybierz obiekt na mapie</div>
            )}
          </section>
        </div>
      )}

      <PilotFacilitiesSection />
    </Screen>
  );
}
