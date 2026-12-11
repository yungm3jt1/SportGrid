"use client";

/**
 * Realny przegląd sieci pilotażowej (dotychczasowy pulpit /operator: NetworkOverview z /api/v1/*) —
 * zachowany pod Centrum dowodzenia jako zwijana sekcja, żeby nie zgubić funkcji (urządzenia offline + plan B,
 * zdarzenia, harmonogram dnia). Montowany dopiero po rozwinięciu — bez zbędnych zapytań przy wejściu na pulpit.
 */
import { useState } from "react";
import { Legacy, sx } from "@/components/control-ui";
import { NetworkOverview } from "@/components/ops/NetworkOverview";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

function PilotNetworkBody() {
  const catalog = useCatalog();
  if (catalog.loading) return <SkeletonList rows={5} label="Ładowanie przeglądu sieci…" />;
  if (catalog.error) return <ErrorState error={catalog.error} onRetry={catalog.refetch} />;
  return <NetworkOverview catalog={catalog.data!} />;
}

export function PilotNetwork() {
  const [open, setOpen] = useState(false);
  return (
    <section className="card" aria-labelledby="cc-pilot-h">
      <div className="ch">
        <div style={sx("display:flex;flex-direction:column;min-width:0")}>
          <h2 className="ct" id="cc-pilot-h" style={{ margin: 0 }}>
            Sieć pilotażowa (dane systemu)
          </h2>
          <span className="dim" style={sx("font-size:11.5px")}>
            Obiekty, urządzenia i zdarzenia z backendu SPORTGRID — nie dane demonstracyjne
          </span>
        </div>
        <button type="button" className="btn bsm" aria-expanded={open} aria-controls="cc-pilot-body" onClick={() => setOpen((v) => !v)}>
          {open ? "Zwiń" : "Pokaż przegląd sieci pilotażowej"}
        </button>
      </div>
      {open && (
        <div id="cc-pilot-body" style={sx("padding:14px")}>
          <Legacy>
            <PilotNetworkBody />
          </Legacy>
        </div>
      )}
    </section>
  );
}
