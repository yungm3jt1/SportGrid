import { redirect } from "next/navigation";

/** „/obiekty/:id” → ekran obiektu w /app. */
export default async function FacilityPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/app?s=facility&f=${encodeURIComponent((await params).id)}`);
}
