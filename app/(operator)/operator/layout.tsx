"use client";

import type { ReactNode } from "react";
import { RoleGate } from "@/components/auth/Session";
import { NAV_ICONS, StaffShell } from "@/components/layout/StaffShell";

const NAV = [
  { href: "/operator", label: "Przegląd sieci", icon: NAV_ICONS.dashboard, exact: true, group: "Operacje" },
  { href: "/operator/devices", label: "Dyspozytornia", icon: NAV_ICONS.device, group: "Operacje" },
  { href: "/operator/schedule", label: "Harmonogram", icon: NAV_ICONS.calendar, group: "Operacje" },
  { href: "/operator/allocation", label: "Dopasowanie terminów", icon: NAV_ICONS.match, group: "Planowanie" },
  { href: "/operator/facilities", label: "Obiekty", icon: NAV_ICONS.building, group: "Planowanie" },
  { href: "/operator/report", label: "Raport", icon: NAV_ICONS.report, group: "Analiza" },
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
