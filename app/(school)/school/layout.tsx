"use client";

import type { ReactNode } from "react";
import { RoleGate } from "@/components/auth/Session";
import { NAV_ICONS, StaffShell } from "@/components/layout/StaffShell";

const NAV = [
  { href: "/school", label: "Harmonogram", icon: NAV_ICONS.calendar, exact: true },
  { href: "/school/photos", label: "Zdjęcia", icon: NAV_ICONS.building },
  { href: "/school/report", label: "Raport", icon: NAV_ICONS.report },
];

export default function SchoolLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate roles={["SCHOOL"]}>
      <StaffShell roleLabel="Panel szkoły" nav={NAV}>
        {children}
      </StaffShell>
    </RoleGate>
  );
}
