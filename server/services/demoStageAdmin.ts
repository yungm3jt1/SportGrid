/**
 * Tryb prezentacji — akcje operatora (Ustawienia). Patrz server/demoStage.ts.
 * Włączenie/reset czyści bilety konta demo mieszkańca i wiszące blokady, żeby pokaz zaczynał się od zera.
 */
import type { User } from "@prisma/client";
import { prisma } from "../db";
import { isDemoModeEnabled } from "../config";
import { AppError } from "../errors";
import { resetRateLimits } from "../auth";
import { getDemoStage, writeDemoStage } from "../demoStage";

/** Konto, na które loguje się aplikacja mieszkańca w wersji demo. */
export const DEMO_RESIDENT_ID = "res-001";

export interface DemoStageView {
  enabled: boolean;
  available: boolean;
  residentBookings: number;
  activeHolds: number;
  esp32Online: number;
}

async function view(): Promise<DemoStageView> {
  const [residentBookings, activeHolds, devs] = await Promise.all([
    prisma.booking.count({ where: { userId: DEMO_RESIDENT_ID } }),
    prisma.booking.count({ where: { status: "HOLD" } }),
    prisma.device.findMany({ where: { adapter: "HTTP_POLL", outputs: { some: {} } }, select: { lastSeenAt: true } }),
  ]);
  const cutoff = Date.now() - 30_000;
  return {
    enabled: getDemoStage().enabled,
    available: isDemoModeEnabled(),
    residentBookings,
    activeHolds,
    esp32Online: devs.filter((d) => d.lastSeenAt && d.lastSeenAt.getTime() > cutoff).length,
  };
}

export async function getDemoStageView(): Promise<DemoStageView> {
  return view();
}

/** Czyści bilety konta demo (z płatnościami, biletami i poleceniami) i wygasza wszystkie wiszące blokady. */
async function cleanSlate(): Promise<{ removed: number; expiredHolds: number }> {
  return prisma.$transaction(async (tx) => {
    const holds = await tx.booking.updateMany({ where: { status: "HOLD" }, data: { status: "EXPIRED" } });
    // konto demo mieszkańca + rezerwacje zrobione w aplikacji z kont personelu (wspólna sesja przeglądarki z panelem)
    const ids = (
      await tx.booking.findMany({ where: { OR: [{ userId: DEMO_RESIDENT_ID }, { user: { role: { not: "RESIDENT" } } }] }, select: { id: true } })
    ).map((b) => b.id);
    const grantIds = (await tx.accessGrant.findMany({ where: { bookingId: { in: ids } }, select: { id: true } })).map((g) => g.id);
    await tx.accessCommand.deleteMany({ where: { grantId: { in: grantIds } } });
    await tx.accessGrant.deleteMany({ where: { id: { in: grantIds } } });
    await tx.payment.deleteMany({ where: { bookingId: { in: ids } } });
    const del = await tx.booking.deleteMany({ where: { id: { in: ids } } });
    return { removed: del.count, expiredHolds: holds.count };
  });
}

export async function setDemoStage(_user: User, action: "enable" | "disable" | "reset", _at: Date): Promise<DemoStageView & { removed?: number }> {
  if (!isDemoModeEnabled()) throw new AppError("FORBIDDEN", "Tryb prezentacji działa tylko w wersji demonstracyjnej");
  let removed: number | undefined;
  if (action === "enable" || action === "reset") {
    const r = await cleanSlate();
    removed = r.removed;
    resetRateLimits();
  }
  if (action !== "reset") {
    const prev = getDemoStage();
    writeDemoStage({ ...prev, enabled: action === "enable", clockBaseMs: 0, setAtMs: 0, switchedDevices: [] });
  }
  return { ...(await view()), removed };
}
