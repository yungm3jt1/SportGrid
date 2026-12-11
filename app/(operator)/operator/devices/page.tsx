"use client";

import { useScreenTitle } from "@/components/control-ui";
import { DevicesScreen } from "@/components/control-screens/devices/DevicesScreen";

/**
 * Urządzenia (CONTROL, G3): tabela 17 urządzeń demonstracyjnych 1:1 z projektu + fizyczne ESP32 z backendu
 * + dotychczasowe panele systemu (urządzenia pilotażu, „Dziennik zdarzeń”). Bez przycisku „Otwórz” (e2e staff.spec).
 */
export default function DevicesPage() {
  useScreenTitle("Urządzenia");
  return <DevicesScreen />;
}
