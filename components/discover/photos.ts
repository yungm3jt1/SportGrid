import credits from "@/public/photos/credits.json";
import type { Facility } from "@/lib/client";

export interface Photo {
  src: string;
  /** kadrowanie (object-position) — ten sam plik dla dwóch obiektów wygląda inaczej */
  position: string;
  credit: string;
  source: string;
}

type CreditKey = keyof typeof credits;

function photo(key: CreditKey, position = "center"): Photo {
  const c = credits[key];
  return { src: c.file, position, credit: `${c.author}, ${c.license}`, source: c.source };
}

/**
 * Zdjęcia POGLĄDOWE (Wikimedia Commons, licencje CC0/CC BY/CC BY-SA, atrybucja w UI).
 * Nie przedstawiają obiektów z danych demo — dobrane tak, by nie wskazywały żadnej konkretnej szkoły.
 */
export function facilityPhoto(f: Pick<Facility, "id" | "kind" | "resources">): Photo {
  if (f.id === "pitch-02") return photo("pitch-a", "70% 60%");
  if (f.id === "hall-01") return photo("hall-b", "35% 55%");
  if (f.kind === "PITCH") return photo("pitch-a", "center 65%");
  if (f.kind === "HALL") return photo("hall-b", "center");
  if (f.kind === "POOL") return photo("pool-a", "center 60%");
  const sports = f.resources.flatMap((r) => r.sports);
  if (sports.includes("TENNIS")) return photo("tennis-a", "center");
  return photo("fitness-a", "center");
}
