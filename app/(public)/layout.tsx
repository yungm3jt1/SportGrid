import type { ReactNode } from "react";

/**
 * Dawne publiczne adresy mieszkańca (v3). Każda strona tylko przekierowuje do /app,
 * więc nie ma tu powłoki ConsumerShell ani sesji — redirect dzieje się po stronie serwera.
 */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return children;
}
