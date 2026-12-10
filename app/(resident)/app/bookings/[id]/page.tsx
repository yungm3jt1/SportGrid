import { redirect } from "next/navigation";

/** Stary adres biletu → nakładka biletu w /app (stan startowy z parametrów adresu). */
export default async function LegacyBooking({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/app?s=ticket&b=${encodeURIComponent((await params).id)}`);
}
