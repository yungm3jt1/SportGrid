import type { ReactNode } from "react";
import { PublicSessionProvider } from "@/components/auth/PublicSession";
import { ConsumerShell } from "@/components/consumer/ConsumerShell";

/** Część publiczna (mieszkańcy): odkrywanie, obiekty, lejek rezerwacji, bilety. Logowanie tylko gdy potrzebne. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <PublicSessionProvider>
      <ConsumerShell>{children}</ConsumerShell>
    </PublicSessionProvider>
  );
}
