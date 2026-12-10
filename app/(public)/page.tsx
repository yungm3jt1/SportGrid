import { Suspense } from "react";
import { Discover } from "@/components/consumer/Discover";

export default function HomePage() {
  return (
    <Suspense>
      <Discover />
    </Suspense>
  );
}
