import { redirect } from "next/navigation";

/** Stary adres obiektu → ekran obiektu w /app. */
export default async function LegacyFacility({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/app?s=facility&f=${encodeURIComponent((await params).id)}`);
}
