import { redirect } from "next/navigation";

/** „/moje/:id” → nakładka biletu tej rezerwacji. */
export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/app?s=ticket&b=${encodeURIComponent((await params).id)}`);
}
