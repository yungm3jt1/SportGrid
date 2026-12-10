import { Suspense } from "react";
import { ResidentApp } from "@/components/resident-app/ResidentApp";

// Suspense jest wymagany, bo aplikacja czyta parametry adresu (useSearchParams) do głębokich linków.
export default function ResidentAppPage() {
  return (
    <Suspense>
      <ResidentApp />
    </Suspense>
  );
}
