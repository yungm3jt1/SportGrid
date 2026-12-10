"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { FacilityDetail } from "@/components/consumer/FacilityDetail";

export default function FacilityPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense>
      <FacilityDetail id={id} />
    </Suspense>
  );
}
