import { redirect } from "next/navigation";

/** „/” → aplikacja mieszkańca (mapa i wyszukiwarka). */
export default function HomePage() {
  redirect("/app");
}
