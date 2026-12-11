"use client";

import type { ReactNode } from "react";
import { RoleGate, useSession } from "@/components/auth/Session";
import { ControlProvider } from "@/components/control-ui/ControlStore";
import { ControlShell } from "@/components/control-ui/Shell";

/**
 * Panel operatora MOSiR = SPORTGRID CONTROL. Jeden ControlProvider na całą sekcję (stan demo przeżywa
 * nawigację między ekranami), powłoka CONTROL zamiast StaffShell (StaffShell zostaje dla /school i /municipal).
 */
export default function OperatorLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate roles={["OPERATOR"]}>
      <OperatorControl>{children}</OperatorControl>
    </RoleGate>
  );
}

function OperatorControl({ children }: { children: ReactNode }) {
  const { user } = useSession();
  return (
    <ControlProvider actor={user.displayName}>
      <ControlShell>{children}</ControlShell>
    </ControlProvider>
  );
}
