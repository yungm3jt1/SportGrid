"use client";

/**
 * Tryb prezentacji (demo na scenie) — przełącznik w Ustawieniach. Prawdziwe API: /api/v1/admin/demo-stage.
 * Włączony: bilety konta demo są puste do pierwszego zakupu, każdy kupiony bilet od razu otwiera furtkę
 * (bez czekania na godzinę), a otwarcie zapala oświetlenie i porusza zamkiem na podłączonym ESP32.
 */
import { useState } from "react";
import { Btn, Toggle, sx } from "@/components/control-ui";
import { useQuery } from "@/lib/client/hooks";

interface StageView {
  enabled: boolean;
  available: boolean;
  residentBookings: number;
  activeHolds: number;
  esp32Online: number;
  removed?: number;
}

async function call(method: "GET" | "POST", body?: unknown): Promise<StageView> {
  const res = await fetch("/api/v1/admin/demo-stage", {
    method,
    credentials: "include",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? `Błąd ${res.status}`);
  return data as StageView;
}

export function DemoStageCard() {
  const q = useQuery(() => call("GET"), [], { pollMs: 5000 });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const s = q.data;

  async function act(action: "enable" | "disable" | "reset") {
    setBusy(true);
    setErr("");
    try {
      const r = await call("POST", { action });
      setMsg(
        action === "enable"
          ? `Tryb prezentacji włączony. Wyczyszczono ${r.removed ?? 0} biletów konta demo.`
          : action === "disable"
            ? "Tryb prezentacji wyłączony — obowiązują zwykłe zasady."
            : `Wyczyszczono ${r.removed ?? 0} biletów konta demo.`,
      );
      await q.refetch();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Nie udało się");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="demo-stage-h" style={s?.enabled ? { borderColor: "#46C28E" } : undefined}>
      <div className="ch">
        <h2 className="ct" id="demo-stage-h" style={{ margin: 0 }}>
          Tryb prezentacji
        </h2>
        {s && (
          <div className="row" style={sx("gap:10px")}>
            <Toggle on={s.enabled} disabled={busy || !s.available} onChange={(v) => void act(v ? "enable" : "disable")} label="Tryb prezentacji" />
            <span style={sx("font-size:12.5px")}>{s.enabled ? "Włączony" : "Wyłączony"}</span>
          </div>
        )}
      </div>
      <div style={sx("padding:12px 14px 14px;display:flex;flex-direction:column;gap:10px")}>
        <p className="mut" style={sx("font-size:12.5px;white-space:normal;max-width:680px")}>
          Do pokazu na żywo. Po włączeniu „Moje bilety” konta demo są puste, dopóki nie kupisz biletu. Każdy kupiony bilet od razu otwiera furtkę — bez
          względu na godzinę rezerwacji — a otwarcie zapala oświetlenie boiska i porusza zamkiem na podłączonym ESP32.
        </p>
        {s && (
          <dl style={sx("display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:0")}>
            {[
              ["Bilety konta demo", s.residentBookings],
              ["Wiszące blokady", s.activeHolds],
              ["ESP32 online", s.esp32Online],
            ].map(([l, v]) => (
              <div key={l as string} style={sx("border:1px solid #222226;border-radius:7px;padding:8px 10px")}>
                <dt className="mut" style={sx("font-size:11.5px")}>
                  {l}
                </dt>
                <dd className="mono" style={sx("margin:0;font-size:18px")}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {s && !s.available && <p style={sx("font-size:12px;color:#E8A33D")}>Dostępne tylko w wersji demonstracyjnej (DEMO_MODE).</p>}
        {s?.enabled && s.esp32Online === 0 && (
          <p role="alert" style={sx("font-size:12px;color:#E8A33D")}>
            Żadne ESP32 nie jest teraz online — furtka otworzy się w aplikacji, ale światło na płytce się nie zapali.
          </p>
        )}
        <div className="row" style={sx("gap:8px;flex-wrap:wrap")}>
          <Btn size="sm" onClick={() => void act("reset")} disabled={busy || !s?.available}>
            Wyczyść bilety konta demo
          </Btn>
        </div>
        <p role="status" aria-live="polite" style={sx("font-size:12px;color:#A1A1AA;min-height:1em")}>
          {err ? <span style={{ color: "#F58A8A" }}>{err}</span> : msg}
        </p>
      </div>
    </section>
  );
}
