import { redirect } from "next/navigation";

export default async function LegacyBooking({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/moje/${encodeURIComponent((await params).id)}`);
}
