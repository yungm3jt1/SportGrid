import type { Metadata } from "next";
import { Suspense } from "react";
import { DemoLogin } from "@/components/auth/DemoLogin";

export const metadata: Metadata = { title: "Wybierz konto demo" };

export default function Home() {
  return (
    <Suspense>
      <DemoLogin />
    </Suspense>
  );
}
