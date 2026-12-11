"use client";

import { useScreenTitle } from "@/components/control-ui";
import { AutomationsScreen } from "@/components/control-screens/automations/AutomationsScreen";

/** Automatyzacje — reguły demo 1:1 z projektu SPORTGRID CONTROL + realne automatyzacje fizycznych ESP32 (G4). */
export default function Page() {
  useScreenTitle("Automatyzacje");
  return <AutomationsScreen />;
}
