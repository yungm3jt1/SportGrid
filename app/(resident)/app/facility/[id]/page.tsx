import { redirect } from "next/navigation";

export default async function LegacyFacility({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/obiekty/${encodeURIComponent((await params).id)}`);
}
