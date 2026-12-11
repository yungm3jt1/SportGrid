"use client";

import { useScreenTitle } from "@/components/control-ui";
import { AlertsScreen } from "@/components/control-screens/alerts/AlertsScreen";

/** Alerty — alerty demo 1:1 z projektu + realne zdarzenia systemu z backendu (G4). */
export default function Page() {
  useScreenTitle("Alerty");
  return <AlertsScreen />;
}
