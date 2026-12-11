"use client";

/**
 * Realne obiekty pilotażowe z systemu rezerwacji (GET /api/v1/facilities) w powłoce CONTROL.
 * To NIE są dane demo: zmiana statusu (PATCH /admin/facilities/:id), zdjęcia i harmonogram działają naprawdę.
 * Logika konfiguracji/statusu pozostaje w FacilityList (Legacy), żeby nie dublować kodu.
 */
import { useState } from "react";
import { FacilityList } from "@/components/facilities/FacilityList";
import { BtnLink, Card, CardHead, Chip, Dot, LnkLink, RowLink, RowTh, TableScroll, href, sx } from "@/components/control-ui";
import { Legacy } from "@/components/control-ui/Page";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { FACILITY_KIND_LABEL, type Facility, type FacilityStatus } from "@/lib/client";
import { useCatalog } from "@/lib/client/catalog";

/** Status obiektu z backendu → etykieta i kolor kropki (paleta CONTROL). */
export const REAL_STATUS: Record<FacilityStatus, [string, string]> = {
  ACTIVE: ["Aktywny", "background:#46C28E"],
  MAINTENANCE: ["Serwis", "background:#E8A33D"],
  DISABLED: ["Wyłączony", "background:transparent;border:1.5px solid #8A8A93;border-radius:2px"],
};

export function RealStatusChip({ st }: { st: FacilityStatus }) {
  const [l, css] = REAL_STATUS[st] ?? REAL_STATUS.DISABLED;
  return (
    <Chip>
      <Dot css={css} />
      {l}
    </Chip>
  );
}

/** liczba wierszy pokazywanych przed „Pokaż wszystkie” */
const PREVIEW = 6;

/** Sekcja „Obiekty pilotażowe (system)” na liście Obiektów. */
export function PilotFacilitiesSection() {
  const catalog = useCatalog();
  const items: Facility[] = catalog.data?.facilities ?? [];
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, PREVIEW);
  return (
    <Card as="section" id="pilot" aria-labelledby="pilot-h">
      <CardHead
        id="pilot-h"
        title="Obiekty pilotażowe (system)"
        sub={catalog.data ? `${items.length} w systemie rezerwacji` : undefined}
        right={
          <BtnLink href={href.pilotWizard()} size="sm">
            Dodaj obiekt pilotażowy
          </BtnLink>
        }
      />
      <p className="dim" style={sx("font-size:12px;padding:10px 14px 0")}>
        Dane rzeczywiste z systemu rezerwacji (nie demonstracyjne): status, zasoby, zdjęcia i harmonogram zapisują się w bazie.
      </p>
      {catalog.loading ? (
        <Legacy style={{ padding: 14 }}>
          <SkeletonList rows={3} />
        </Legacy>
      ) : catalog.error ? (
        <Legacy style={{ padding: 14 }}>
          <ErrorState error={catalog.error} onRetry={catalog.refetch} />
        </Legacy>
      ) : items.length === 0 ? (
        <div style={sx("padding:20px 14px;color:#8A8A93")}>Brak obiektów pilotażowych w systemie.</div>
      ) : (
        <TableScroll minWidth={760} label="Obiekty pilotażowe w systemie rezerwacji">
          <thead>
            <tr>
              <th scope="col" style={{ width: "30%" }}>
                Obiekt
              </th>
              <th scope="col" style={{ width: "16%" }}>
                Rodzaj
              </th>
              <th scope="col" style={{ width: "14%" }}>
                Status
              </th>
              <th scope="col" style={{ width: "10%", textAlign: "right" }}>
                Zasoby
              </th>
              <th scope="col" style={{ width: "30%" }}>
                Działania
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((f) => (
              <tr key={f.id}>
                <RowTh>
                  <div style={sx("display:flex;flex-direction:column;gap:1px")}>
                    <RowLink href={href.facility(f.id)}>{f.name}</RowLink>
                    <span style={sx("font-size:11.5px;color:#8A8A93;font-weight:400")}>{f.addressLabel}</span>
                  </div>
                </RowTh>
                <td className="mut">{FACILITY_KIND_LABEL[f.kind] ?? f.kind}</td>
                <td>
                  <span className="row" style={{ gap: 7 }}>
                    <Dot css={REAL_STATUS[f.status]?.[1]} />
                    {REAL_STATUS[f.status]?.[0] ?? f.status}
                  </span>
                </td>
                <td className="mono" style={{ textAlign: "right" }}>
                  {f.resources.length}
                </td>
                <td>
                  <span className="row" style={{ gap: 12 }}>
                    <LnkLink href={href.facility(f.id)}>Konfiguracja i status</LnkLink>
                    <LnkLink href={href.facilityPhotos(f.id)}>Zdjęcia</LnkLink>
                    <LnkLink href={href.schedule()}>Harmonogram</LnkLink>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </TableScroll>
      )}
      {items.length > PREVIEW && (
        <div style={sx("padding:10px 14px;border-top:1px solid #1A1A1E")}>
          <button type="button" className="lnk" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? "Pokaż mniej" : `Pokaż wszystkie (${items.length})`}
          </button>
        </div>
      )}
    </Card>
  );
}

/** Widok obiektu z backendu pod /operator/facilities/[id] (id spoza danych demo, np. pitch-01). */
export function RealFacilityView({ id }: { id: string }) {
  const catalog = useCatalog();
  const f = catalog.data?.facilityById.get(id);
  return (
    <div style={sx("display:flex;flex-direction:column;gap:16px")}>
      <div>
        <LnkLink href={href.facilities()}>← Wszystkie obiekty</LnkLink>
      </div>
      {catalog.loading ? (
        <Legacy>
          <SkeletonList rows={3} />
        </Legacy>
      ) : catalog.error ? (
        <Legacy>
          <ErrorState error={catalog.error} onRetry={catalog.refetch} />
        </Legacy>
      ) : !f ? (
        <div className="card" role="alert" style={sx("padding:20px 14px;display:flex;flex-direction:column;gap:6px")}>
          <h1 className="ttl">Nie znaleziono obiektu</h1>
          <p className="mut">Obiekt „{id}” nie istnieje w danych demonstracyjnych ani w systemie rezerwacji.</p>
        </div>
      ) : (
        <>
          <div className="row" style={sx("justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px")}>
            <div style={sx("display:flex;flex-direction:column;gap:4px;min-width:0")}>
              <div className="row" style={sx("gap:10px;flex-wrap:wrap")}>
                <h1 className="ttl">{f.name}</h1>
                <RealStatusChip st={f.status} />
                <span className="tag tm">Dane z systemu</span>
              </div>
              <span className="mut">
                {FACILITY_KIND_LABEL[f.kind] ?? f.kind} · {f.addressLabel}
              </span>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <BtnLink href={href.facilityPhotos(f.id)}>Zdjęcia obiektu</BtnLink>
              <BtnLink href={href.schedule()}>Harmonogram zbiorczy</BtnLink>
            </div>
          </div>
          <Legacy>
            <FacilityList catalog={{ ...catalog.data!, facilities: [f] }} onChanged={catalog.refetch} />
          </Legacy>
        </>
      )}
    </div>
  );
}
