"use client";

import { useScreenTitle } from "@/components/control-ui";
import { BuilderScreen } from "@/components/control-screens/automations/BuilderScreen";

/** Nowa automatyzacja — kreator reguły GDY / JEŻELI / TO 1:1 z projektu (demo, G4). */
export default function Page() {
  useScreenTitle("Nowa automatyzacja");
  return <BuilderScreen />;
}
