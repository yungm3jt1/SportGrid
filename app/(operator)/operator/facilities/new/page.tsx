"use client";

import { useScreenTitle } from "@/components/control-ui";
import { WizardScreen } from "@/components/control-screens/facilities/WizardScreen";

/**
 * Kreator obiektu CONTROL (6 kroków, DEMO — stan w useControl().state.wiz).
 * Prawdziwy zapis obiektu pilotażowego (/api/v1/admin/*) jest pod /operator/facilities/pilot.
 */
export default function WizardPage() {
  useScreenTitle("Nowy obiekt");
  return <WizardScreen />;
}
