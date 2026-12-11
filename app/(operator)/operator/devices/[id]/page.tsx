"use client";

import { useParams } from "next/navigation";
import { useControl, useScreenTitle } from "@/components/control-ui";
import { DemoDeviceDetail } from "@/components/control-screens/devices/DemoDeviceDetail";
import { RealDeviceDetail } from "@/components/control-screens/devices/RealDeviceDetail";
import { useCatalog } from "@/lib/client/catalog";
import { sx } from "@/components/control-ui";

/**
 * Urządzenie: id z danych demo (np. OSW-HG-01) → szczegóły CONTROL z symulacją (DEMO);
 * każde inne id → fizyczny ESP32 z backendu (polecenia ze statusami serwera, sukces dopiero po ACK).
 */
export default function DevicePage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const { devById } = useControl();
  const demo = devById(id);
  useScreenTitle(demo ? demo.name : id);
  if (demo) return <DemoDeviceDetail d={demo} />;
  return <RealDevice id={id} />;
}

function RealDevice({ id }: { id: string }) {
  const catalog = useCatalog();
  if (catalog.loading)
    return (
      <div role="status" className="card" style={sx("padding:14px;color:#8A8A93;font-size:12.5px")}>
        Ładowanie urządzenia…
      </div>
    );
  // katalog obiektów potrzebny tylko do przeniesienia urządzenia (Konfiguracja) — błąd nie blokuje sterowania
  return <RealDeviceDetail deviceId={id} facilities={catalog.data?.facilities ?? []} />;
}
