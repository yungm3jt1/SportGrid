"use client";

import { BenchmarkPanel } from "@/components/allocation/BenchmarkPanel";
import { PageHeader } from "@/components/layout/StaffShell";

export default function MunicipalBenchmarkPage() {
  return (
    <>
      <PageHeader
        title="Benchmark algorytmu alokacji"
        description="Ile zgłoszeń mieszkańców i grup można obsłużyć przy tych samych zasobach: algorytm alokacji vs przydział w kolejności zgłoszeń (FIFO). Liczone na żywo."
      />
      <BenchmarkPanel />
    </>
  );
}
