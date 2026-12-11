"use client";

// DEMO: zakładka „Rejestr oszczędności” — 1:1 z projektu CONTROL (template.html 1741–1768). Wpisy z magazynu
// (np. nowy wpis 58,88 zł po potwierdzonym wyłączeniu OSW-HG-01 jest podświetlony).
import { Chip, RowTh, Seg, sx, useControl } from "@/components/control-ui";
import { ZL } from "@/lib/demo/control/format";
import type { LedgerRow } from "@/lib/demo/control/types";
import { amtStyle, amtText, LEDGER_TYPE } from "./fin";

type LType = "all" | LedgerRow["type"];
const TYPES: readonly { k: LType; l: string }[] = [
  { k: "all", l: "Wszystkie" },
  { k: "meas", l: "Zmierzone" },
  { k: "est", l: "Szacowane" },
  { k: "rev", l: "Przychód" },
  { k: "fcst", l: "Prognozy" },
  { k: "inv", l: "Nakłady" },
];

const BOX = "padding:12px 14px;display:flex;flex-direction:column;gap:4px";

export function FinLedger() {
  const { state, sums, fname, setUi } = useControl();
  const { meas, est, rev, fcst, inv } = sums;
  const lt = state.lType;
  const rows = state.ledger.filter((l) => lt === "all" || l.type === lt);
  return (
    <div style={sx("display:flex;flex-direction:column;gap:12px")}>
      <div style={sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px")}>
        <div className="card" style={sx(BOX, "border-color:rgba(70,194,142,.3)")}>
          <span className="tag tm" style={{ alignSelf: "flex-start" }}>
            Zmierzone
          </span>
          <span className="kv">{ZL(meas)}</span>
          <span className="ks">Liczniki vs. linia bazowa; wliczane do ROI</span>
        </div>
        <div className="card" style={sx(BOX, "border-color:rgba(232,163,61,.3)")}>
          <span className="tag te" style={{ alignSelf: "flex-start" }}>
            Szacowane
          </span>
          <span className="kv" aria-live="polite">
            {ZL(est, est % 1 ? 2 : 0)}
          </span>
          <span className="ks">Uniknięte koszty; nie wliczane do ROI</span>
        </div>
        <div className="card" style={sx(BOX)}>
          <span className="tag" style={sx("align-self:flex-start;color:#C9C9CF;border-color:#3A3A40")}>
            Przychód
          </span>
          <span className="kv">{ZL(rev)}</span>
          <span className="ks">Faktury za wynajem; wliczany do ROI</span>
        </div>
        <div className="card" style={sx(BOX, "border-style:dashed;border-color:rgba(122,162,247,.4)")}>
          <span className="tag tp" style={{ alignSelf: "flex-start" }}>
            Prognoza
          </span>
          <span className="kv" style={{ color: "#9DB8F5" }}>
            {ZL(fcst)}
          </span>
          <span className="ks">Do końca Q4; nigdy jako zrealizowane</span>
        </div>
        <div className="card" style={sx(BOX, "border-color:rgba(240,99,99,.3)")}>
          <span className="tag" style={sx("align-self:flex-start;color:#F58A8A;border-color:rgba(240,99,99,.35)")}>
            Nakłady
          </span>
          <span className="kv">{ZL(inv)}</span>
          <span className="ks">Integracja, sprzęt, wdrożenie</span>
        </div>
      </div>
      <div className="row">
        <Seg items={TYPES} value={lt} onChange={(k) => setUi({ lType: k })} label="Rodzaj wpisu w rejestrze" />
      </div>
      <div className="card scr" tabIndex={0} role="region" aria-label="Rejestr oszczędności">
        <table className="t" style={{ minWidth: 1060 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: "10%" }}>Data</th>
              <th scope="col" style={{ width: "12%" }}>Obiekt</th>
              <th scope="col" style={{ width: "28%" }}>Zdarzenie optymalizacyjne</th>
              <th scope="col" style={{ width: "16%" }}>Rodzaj</th>
              <th scope="col" style={{ width: "10%", textAlign: "right" }}>Kwota</th>
              <th scope="col" style={{ width: "24%" }}>Podstawa wyliczenia</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => {
              const rs = l.isNew ? "background:rgba(232,163,61,.06)" : "";
              const [tL, tS] = LEDGER_TYPE[l.type];
              return (
                <tr key={l.d + l.ev + i}>
                  <RowTh style={sx("font-weight:400;font-size:12px", rs)}>
                    <span className="mono">{l.d}</span>
                  </RowTh>
                  <td style={sx(rs)}>{fname(l.fac)}</td>
                  <td style={sx("white-space:normal", rs)}>{l.ev}</td>
                  <td style={sx(rs)}>
                    <Chip css={tS}>{tL}</Chip>
                  </td>
                  <td className="mono" style={sx("text-align:right", amtStyle(l.type), rs)}>
                    {amtText(l)}
                  </td>
                  <td style={sx("white-space:normal;color:#A1A1AA;font-size:12px", rs)}>{l.basis}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
