"use client";

import { useParams, useSearchParams } from "next/navigation";
import { FAC_TABS, useControl, useScreenTitle, type FacTab } from "@/components/control-ui";
import { FacilityDetail } from "@/components/control-screens/facilities/FacilityDetail";
import { RealFacilityView } from "@/components/control-screens/facilities/PilotFacilities";

/**
 * Obiekt (CONTROL, G2): 8 zakładek w URL (?tab=…) dla obiektów demo; id spoza demo (np. pitch-01)
 * → realny obiekt pilotażowy z systemu rezerwacji (status, konfiguracja, zdjęcia, harmonogram).
 */
export default function FacilityPage() {
  const { id } = useParams<{ id: string }>();
  const facId = decodeURIComponent(id);
  const tabParam = useSearchParams().get("tab");
  const tab: FacTab = FAC_TABS.some((t) => t[0] === tabParam) ? (tabParam as FacTab) : "overview";
  const f = useControl().facById(facId);
  useScreenTitle(f?.name ?? "Obiekt");
  return f ? <FacilityDetail f={f} tab={tab} /> : <RealFacilityView id={facId} />;
}
