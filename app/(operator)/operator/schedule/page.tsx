"use client";

import { OccupancyScreen } from "@/components/control-screens/rest/OccupancyScreen";

// G6: Obłożenie i rezerwacje — zakładka „Harmonogram zbiorczy” (realny ScheduleBoard: okna MOSiR, serwis, konflikty 409).
// Adres /operator/schedule zostaje (linkują tu FacilityList/FacilityWizard, e2e screens 09).
export default function Page() {
  return <OccupancyScreen tab="schedule" />;
}
