import type { Metadata } from "next";
import { Suspense } from "react";
import { DemoLogin } from "@/components/auth/DemoLogin";

export const metadata: Metadata = { title: "Logowanie" };

export default function LoginPage() {
  return (
    <Suspense>
      <DemoLogin />
    </Suspense>
  );
}
