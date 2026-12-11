"use client";

import Link from "next/link";
import { RegisterDeviceForm } from "@/components/control/RegisterDeviceForm";
import { PageHeader } from "@/components/layout/StaffShell";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

/** Rejestracja ESP32 w wybranym obiekcie — przez UI, bez edycji kodu (token jednorazowy). */
export default function RegisterEsp32Page() {
  const catalog = useCatalog();
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href="/operator/devices" className="hover:underline">
            ← Dyspozytornia
          </Link>
        }
        title="Zarejestruj ESP32"
        description="Przypisz płytkę do obiektu i strefy, ustaw wyjścia (LED na GPIO 4, serwo SG90 na GPIO 18) i skopiuj jednorazowy token do config.h."
      />
      {catalog.loading ? (
        <SkeletonList rows={3} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <RegisterDeviceForm facilities={catalog.data!.facilities} />
      )}
    </>
  );
}
