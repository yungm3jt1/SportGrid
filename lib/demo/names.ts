// DEMO: krótkie nazwy i adresy obiektów jak w prototypie ("Basen ZS 105") — usunie je pole `displayName`/`shortName` w Facility z /api/v1.
// Seed ma długie nazwy z dopiskiem "(demo)", które nie mieszczą się w pinezce ani w nagłówku arkusza.
// Obiekty z OSM mają już `shortName` z importu ("Basen SP 23") — wtedy nic nie wyliczamy.

import type { Facility, School } from "@/lib/client";

/** Krótka etykieta rodzaju (FACILITY_KIND_LABEL z lib/client ma długie "Sala gimnastyczna"). */
const KIND_SHORT: Record<string, string> = { POOL: "Basen", HALL: "Sala", PITCH: "Orlik", OTHER: "Obiekt" };

/** Dopisek przy adresie, którego import nie potwierdził (OSM bez ulicy przy obiekcie ani szkole). */
export const UNVERIFIED_ADDRESS = "adres do potwierdzenia";

/**
 * "Orlik „Północ” przy SP 101 (demo)" + SP 101 → "Orlik Północ SP 101";
 * "Basen szkolny ZS 105 (demo)" → "Basen ZS 105". Nazwa własna w cudzysłowie zostaje.
 * Gdy API podaje `shortName` (obiekty z OSM), wygrywa ono — import pilnuje unikalności.
 */
export function facilityShortName(facility: Facility, school: School | undefined): string {
  if (facility.shortName) return facility.shortName;
  const kind = KIND_SHORT[facility.kind] ?? "Obiekt";
  const quoted = /[„"«]([^”"»]+)[”"»]/.exec(facility.name)?.[1];
  const parts = [kind, quoted, school?.shortName].filter(Boolean);
  // Bez szkoły i nazwy własnej zostawiamy oryginał bez dopisku "(demo)".
  return parts.length > 1 ? parts.join(" ") : facility.name.replace(/\s*\(demo\)\s*$/i, "");
}

/**
 * Adres w stylu prototypu = nazwa szkoły bez dopisków:
 * "Zespół Szkół nr 105 z basenem (fikcyjny, demo)" → "Zespół Szkół nr 105".
 * Obiekty z OSM mają prawdziwy adres ("ul. Podzamcze 9, 20-126 Lublin") — pokazujemy go wprost,
 * a niepotwierdzony („Lublin”) uczciwie oznaczamy.
 */
export function facilityAddress(facility: Facility, school: School | undefined): string {
  if (facility.origin?.source === "OSM") {
    // Kod pocztowy i „Lublin” nic nie mówią mieszkańcowi Lublina, a zawijały linię pod nazwą — zostaje ulica.
    const street = facility.addressLabel.replace(/,\s*\d{2}-\d{3}\s+Lublin\s*$/i, "").trim() || facility.addressLabel;
    return facility.origin.addressVerified ? street : `${street} · ${UNVERIFIED_ADDRESS}`;
  }
  if (!school) return facility.addressLabel;
  return school.name
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/\s+z basenem$/i, "")
    .trim();
}
