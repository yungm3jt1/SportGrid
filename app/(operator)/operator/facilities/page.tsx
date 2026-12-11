"use client";

import { useScreenTitle } from "@/components/control-ui";
import { FacilitiesScreen } from "@/components/control-screens/facilities/FacilitiesScreen";

/**
 * Obiekty (CONTROL, G2): lista/mapa obiektów demo 1:1 z projektu + sekcja realnych obiektów pilotażowych.
 * data-testid="add-facility" → prawdziwy kreator /operator/facilities/pilot (e2e facilities.spec).
 */
export default function FacilitiesPage() {
  useScreenTitle("Obiekty");
  return <FacilitiesScreen />;
}
