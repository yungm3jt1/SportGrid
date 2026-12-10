// DEMO: ranking wyników po stronie klienta — usunie go endpoint rekomendacji dla mieszkańca (np. GET /api/v1/recommendations), gdy backend udostępni obłożenie.
//
// Idea z prototypu: "Najpierw pokazujemy obiekty, w których jest luźniej i do których masz blisko".
// score = W_OCC · (średnie obłożenie − obłożenie obiektu) + W_PROX · bliskość
// — obiekt luźniejszy od średniej dostaje plus, a bliskość dokłada mniejszą wagę.
// Wag NIGDY nie pokazujemy w UI (to szczegół implementacji, nie obietnica dla użytkownika).

export const RANKING_WEIGHTS = { W_OCC: 70, W_PROX: 30 };

export interface RankInput {
  id: string;
  /** Obłożenie 0..1 (0 = pusto, 1 = pełno). */
  occupancy: number;
  /** Odległość od użytkownika w metrach. */
  distanceM: number;
  /** false = brak pasującego terminu — taki obiekt zawsze ląduje na końcu. */
  available: boolean;
}

export interface Ranked {
  id: string;
  score: number;
  /** true tylko dla zwycięzcy wśród dostępnych → etykieta "Polecany". */
  top: boolean;
}

/** Sortuje malejąco po wyniku; niedostępne obiekty na końcu. */
export function rankFacilities(items: RankInput[], weights = RANKING_WEIGHTS): Ranked[] {
  if (items.length === 0) return [];
  const avgOcc = items.reduce((s, x) => s + x.occupancy, 0) / items.length;
  const maxDist = Math.max(...items.map((x) => x.distanceM));
  const scored = items.map((x) => {
    // Gdy obiekt jest jeden albo wszystkie są w tym samym miejscu, bliskość nie różnicuje — dajemy 1.
    const proximity = maxDist > 0 ? 1 - x.distanceM / maxDist : 1;
    return { ...x, score: weights.W_OCC * (avgOcc - x.occupancy) + weights.W_PROX * proximity };
  });
  scored.sort(
    (a, b) => Number(b.available) - Number(a.available) || b.score - a.score || a.id.localeCompare(b.id),
  );
  return scored.map((x, i) => ({ id: x.id, score: x.score, top: i === 0 && x.available }));
}
