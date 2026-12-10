import type { ReactNode } from "react";
import { RoleGate } from "@/components/auth/Session";
import { ResidentShell } from "@/components/layout/ResidentShell";

export default function ResidentLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate roles={["RESIDENT"]}>
      <ResidentShell>{children}</ResidentShell>
    </RoleGate>
  );
}
