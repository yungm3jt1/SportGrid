"use client";

/**
 * DEMO: panel zaznaczonego obiektu na mapie (cc.ms w prototypie, Main.dc.html 657-667).
 * Wspólny dla Centrum dowodzenia i widoku mapy w Obiektach (G2) — przekaż jako `panel` do <FacilityMap>.
 */
import { BtnLink, Chip, Dot, Kvl, sx, useControl } from "@/components/control-ui";
import { href } from "@/components/control-ui/routes";
import { sevColor } from "@/lib/demo/control/format";

export function MapSidePanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { facById, openAlerts } = useControl();
  const f = facById(id);
  if (!f) return null;
  const alerts = openAlerts.filter((a) => a.fac === f.id);
  return (
    <section
      className="card"
      data-testid="facility-panel"
      aria-label={`Obiekt na mapie: ${f.name}`}
      style={sx("position:absolute;top:12px;right:12px;width:272px;max-width:calc(100% - 24px);background:#111113;box-shadow:0 16px 40px rgba(0,0,0,.55)")}
    >
      <div style={sx("padding:12px 14px 10px;display:flex;flex-direction:column;gap:6px;border-bottom:1px solid #222226")}>
        <div className="row" style={sx("justify-content:space-between;align-items:flex-start")}>
          <div style={sx("display:flex;flex-direction:column;gap:1px;min-width:0")}>
            <h3 style={sx("font-weight:600;font-size:14px;margin:0")}>{f.name}</h3>
            <span className="dim" style={sx("font-size:11.5px")}>
              {f.type} · {f.addr}
            </span>
          </div>
          <button type="button" className="btn bg bsm" style={sx("width:24px;padding:0;flex:none")} aria-label="Zamknij panel" onClick={onClose}>
            ✕
          </button>
        </div>
        <Chip style={sx("align-self:flex-start")}>
          <Dot css={f.dot} />
          {f.stL}
        </Chip>
      </div>
      <div style={sx("padding:4px 14px")}>
        <Kvl label="Zużycie teraz" value={f.kwTxt} />
        <Kvl label="Obłożenie" value={f.occTxt} />
        <Kvl label="Koszt mediów dziś" value={f.costTxt} />
        <Kvl label="Urządzenia online" value={f.devTxt} />
      </div>
      <div style={sx("padding:8px 14px 12px;display:flex;flex-direction:column;gap:6px;border-top:1px solid #222226")}>
        <span className="lbl">Alerty</span>
        {alerts.map((a) => (
          <div key={a.id} className="row" style={sx("align-items:flex-start;font-size:12px")}>
            <Dot style={{ marginTop: 5, background: sevColor(a.sev) }} />
            <span>{a.title}</span>
          </div>
        ))}
        {alerts.length === 0 && (
          <span className="dim" style={sx("font-size:12px")}>
            Brak otwartych alertów
          </span>
        )}
        <BtnLink href={href.facility(f.id)} variant="primary" style={sx("margin-top:6px;width:100%")}>
          Otwórz obiekt
        </BtnLink>
      </div>
    </section>
  );
}
