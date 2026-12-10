import { redirect } from "next/navigation";

/** „/moje” → zakładka „Moje bilety”. */
export default function MyBookingsPage() {
  redirect("/app?s=tickets");
}
