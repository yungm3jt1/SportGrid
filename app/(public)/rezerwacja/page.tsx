import { Suspense } from "react";
import { BookingFlow } from "@/components/consumer/BookingFlow";

export default function BookingPage() {
  return (
    <Suspense>
      <BookingFlow />
    </Suspense>
  );
}
