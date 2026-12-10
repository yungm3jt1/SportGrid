import { redirect } from "next/navigation";

/** „/rezerwacja” (stary lejek) → start aplikacji; zamówienie zaczyna się teraz na ekranie obiektu. */
export default function BookingPage() {
  redirect("/app");
}
