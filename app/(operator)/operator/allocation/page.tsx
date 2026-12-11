"use client";

import { OptimizationScreen } from "@/components/control-screens/optimization/OptimizationScreen";

// [CONTROL] realne dopasowanie terminów (AllocationCompare + BenchmarkPanel) jako sekcja Optymalizacji; URL zostaje (e2e).
export default function AllocationPage() {
  return <OptimizationScreen section="allocation" />;
}
