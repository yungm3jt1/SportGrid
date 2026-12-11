"use client";

import { RegisterDeviceForm } from "@/components/control/RegisterDeviceForm";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";
import { Legacy, LnkLink, PageHead, Screen, href, useScreenTitle } from "@/components/control-ui";

/** Rejestracja fizycznego ESP32 w wybranym obiekcie — przez UI, bez edycji kodu (token jednorazowy). Formularz: Legacy (e2e esp32.spec). */
export default function RegisterEsp32Page() {
  useScreenTitle("Zarejestruj ESP32");
  const catalog = useCatalog();
  return (
    <Screen>
      <PageHead
        crumb={<LnkLink href={href.devices()} style={{ alignSelf: "flex-start", marginBottom: 6 }}>← Urządzenia</LnkLink>}
        title="Zarejestruj ESP32"
        sub="Przypisz płytkę do obiektu i strefy, ustaw wyjścia (LED na GPIO 4, serwo SG90 na GPIO 18) i skopiuj jednorazowy token do config.h."
      />
      <Legacy>
        {catalog.loading ? (
          <SkeletonList rows={3} />
        ) : catalog.error ? (
          <ErrorState error={catalog.error} onRetry={catalog.refetch} />
        ) : (
          <RegisterDeviceForm facilities={catalog.data!.facilities} />
        )}
      </Legacy>
    </Screen>
  );
}
