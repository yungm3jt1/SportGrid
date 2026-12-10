import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { PublicSessionProvider } from "@/components/auth/PublicSession";

// `absolute` — tytuł z prototypu bez szablonu "%s · SportGrid (demo)" z głównego layoutu.
export const metadata: Metadata = {
  title: { absolute: "SPORTGRID" },
};

// Pasek systemowy telefonu w kolorze tła aplikacji (ciemny motyw), nie teal z paneli personelu.
export const viewport: Viewport = {
  themeColor: "#09090B",
};

/**
 * Aplikacja mieszkańca: sesja opcjonalna (przeglądanie bez konta, logowanie dopiero przy zakupie).
 * `.sg-app` włącza ciemny motyw i reguły z styles/resident.css tylko w tym drzewie;
 * tło na całą wysokość, żeby na desktopie poza ramką 430 px nie prześwitywał jasny papier civic.
 */
export default function ResidentAppLayout({ children }: { children: ReactNode }) {
  return (
    <PublicSessionProvider>
      <div className="sg-app min-h-dvh bg-sg-canvas">{children}</div>
    </PublicSessionProvider>
  );
}
