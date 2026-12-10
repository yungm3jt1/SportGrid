import type { Prisma } from "@prisma/client";
import type { Severity } from "@/lib/contracts/domain";
import type { Tx } from "../db";
import { prisma } from "../db";

export interface EventInput {
  facilityId: string;
  type: string;
  severity?: Severity;
  timestamp: Date;
  actorId?: string | null;
  bookingId?: string | null;
  deviceId?: string | null;
  message: string;
  /** NIGDY sekrety (kody, tokeny) */
  metadata?: Record<string, unknown>;
}

export async function logEvent(db: Tx | typeof prisma, e: EventInput): Promise<void> {
  await db.event.create({
    data: {
      facilityId: e.facilityId,
      type: e.type,
      severity: e.severity ?? "INFO",
      timestamp: e.timestamp,
      actorId: e.actorId ?? null,
      bookingId: e.bookingId ?? null,
      deviceId: e.deviceId ?? null,
      message: e.message,
      metadata: (e.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
}
