"use client";

import { getApi } from "./index";
import { useQuery } from "./hooks";
import type { Facility, Resource, School } from "./types";

export interface Catalog {
  facilities: Facility[];
  schools: School[];
  facilityById: Map<string, Facility>;
  schoolById: Map<string, School>;
  resourceById: Map<string, { resource: Resource; facility: Facility }>;
}

let cached: Promise<Catalog> | null = null;

/** Obiekty + szkoły (dane rzadko zmienne) — pobierane raz na sesję karty. */
export function loadCatalog(force = false): Promise<Catalog> {
  if (!cached || force) {
    const api = getApi();
    cached = Promise.all([api.facilities(), api.schools()])
      .then(([f, s]) => {
        const facilities = [...f.items].sort((a, b) => a.id.localeCompare(b.id));
        return {
          facilities,
          schools: s.items,
          facilityById: new Map(facilities.map((x) => [x.id, x])),
          schoolById: new Map(s.items.map((x) => [x.id, x])),
          resourceById: new Map(facilities.flatMap((fa) => fa.resources.map((r) => [r.id, { resource: r, facility: fa }] as const))),
        };
      })
      .catch((e) => {
        cached = null;
        throw e;
      });
  }
  return cached;
}

export function useCatalog() {
  return useQuery(() => loadCatalog(), []);
}
