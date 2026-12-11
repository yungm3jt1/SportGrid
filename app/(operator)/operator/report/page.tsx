"use client";

import { Suspense } from "react";
import { FinanceScreen } from "@/components/control-screens/finance/FinanceScreen";

// [CONTROL] realny raport pilotażu (ReportView) jako zakładka „Raport pilotażu” ekranu Finanse; URL zostaje.
export default function OperatorReportPage() {
  return (
    <Suspense>
      <FinanceScreen report />
    </Suspense>
  );
}
