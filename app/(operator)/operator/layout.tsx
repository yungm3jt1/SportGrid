"use client";

import type { ReactNode } from "react";
import { RoleGate } from "@/components/auth/Session";
import { NAV_ICONS, StaffShell } from "@/components/layout/StaffShell";

const NAV = [
  { href: "/operator", label: "Pulpit", icon: NAV_ICONS.dashboard, exact: true },
  { href: "/operator/allocation", label: "Dopasowanie terminów", icon: NAV_ICONS.match },
  { href: "/operator/schedule", label: "Harmonogram", icon: NAV_ICONS.calendar },
  { href: "/operator/facilities", label: "Obiekty", icon: NAV_ICONS.building },
  { href: "/operator/devices", label: "Dyspozytornia", icon: NAV_ICONS.device },
  { href: "/operator/report", label: "Raport", icon: NAV_ICONS.report },
];

export default function OperatorLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate roles={["OPERATOR"]}>
      <StaffShell roleLabel="Operator MOSiR" nav={NAV}>
        {children}
      </StaffShell>
    </RoleGate>
  );
}
