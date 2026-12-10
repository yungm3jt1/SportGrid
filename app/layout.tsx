import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "SportGrid — sport po dzwonku (demo)", template: "%s · SportGrid (demo)" },
  description: "Rezerwacje i dopasowanie terminów w małych obiektach przyszkolnych po lekcjach. Dane demonstracyjne (syntetyczne).",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f766e",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
