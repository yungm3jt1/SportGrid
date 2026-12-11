"use client";

import { useParams } from "next/navigation";
import { DeviceControlPanel } from "@/components/control/DeviceControlPanel";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

/** Szczegóły sterownika ESP32 (CONTROL). Tu — i tylko tu — są przyciski poleceń; lista dyspozytorni pozostaje tylko do odczytu. */
export default function ControlDevicePage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const catalog = useCatalog();
  if (catalog.loading) return <SkeletonList rows={4} />;
  if (catalog.error) return <ErrorState error={catalog.error} onRetry={catalog.refetch} />;
  return <DeviceControlPanel deviceId={id} facilities={catalog.data!.facilities} />;
}
