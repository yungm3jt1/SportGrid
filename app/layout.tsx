import type { ReactNode } from "react";
import "./globals.css";

// Minimalny root layout (Agent 2). Agent 1 przejmuje wygląd — ten plik można rozbudować.
export const metadata = {
  title: "SPORTGRID — sport po dzwonku (demo)",
  description: "Rezerwacje i dopasowanie terminów w obiektach przyszkolnych. Dane demonstracyjne.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
