import type { Facility, User } from "@/lib/client";

/** Czy mieszkaniec może rezerwować w tym obiekcie (reguły widoczne w UI; serwer i tak je egzekwuje). */
export function bookingBlocker(f: Facility, user: User | null, partySize: number): string | null {
  if (f.status !== "ACTIVE") return f.statusReason ?? "Obiekt jest chwilowo niedostępny.";
  if (f.rules.bookingMode === "GROUPS_ONLY" && !user?.groupId) return "Tylko dla zarejestrowanych grup sportowych.";
  const max = Math.max(...f.resources.map((r) => r.capacity));
  if (partySize > max) return `Za duża grupa — maks. ${max} os.`;
  return null;
}
