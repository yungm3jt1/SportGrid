"use client";

import { Suspense } from "react";
import { FinanceScreen } from "@/components/control-screens/finance/FinanceScreen";

// Suspense: ekran czyta ?tab= (useSearchParams), a strona jest prerenderowana.
export default function FinancePage() {
  return (
    <Suspense>
      <FinanceScreen />
    </Suspense>
  );
}
