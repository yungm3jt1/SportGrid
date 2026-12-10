"use client";

import type { ReactNode } from "react";
import { RoleGate } from "@/components/auth/Session";
import { NAV_ICONS, StaffShell } from "@/components/layout/StaffShell";

const NAV = [
  { href: "/municipal", label: "Raport pilotażu", icon: NAV_ICONS.report, exact: true },
  { href: "/municipal/benchmark", label: "Benchmark algorytmu", icon: NAV_ICONS.bench },
];

export default function MunicipalLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate roles={["MUNICIPAL"]}>
      <StaffShell roleLabel="Gmina — podgląd" nav={NAV}>
        {children}
      </StaffShell>
    </RoleGate>
  );
}
