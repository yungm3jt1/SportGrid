import { redirect } from "next/navigation";

/** Stary adres (v1/v2) → publiczne odkrywanie. */
export default function LegacyApp() {
  redirect("/");
}
