"use client";

import { useScreenTitle } from "@/components/control-ui";
import { CommandCenter } from "@/components/control-screens/cc/CommandCenter";

/** Centrum dowodzenia (cc) — ekran startowy panelu operatora SPORTGRID CONTROL. */
export default function Page() {
  useScreenTitle("Centrum dowodzenia");
  return <CommandCenter />;
}
