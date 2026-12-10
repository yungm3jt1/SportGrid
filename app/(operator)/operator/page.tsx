"use client";

import { NetworkOverview } from "@/components/ops/NetworkOverview";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function OperatorOverviewPage() {
  const catalog = useCatalog();
  if (catalog.loading) return <SkeletonList rows={5} label="Ładowanie przeglądu sieci…" />;
  if (catalog.error) return <ErrorState error={catalog.error} onRetry={catalog.refetch} />;
  return <NetworkOverview catalog={catalog.data!} />;
}
