import { redirect } from "next/navigation";

/** Stary adres listy rezerwacji → zakładka „Moje bilety” w aplikacji jednostronicowej. */
export default function LegacyBookings() {
  redirect("/app?s=tickets");
}
