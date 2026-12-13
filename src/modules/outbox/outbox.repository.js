
import { randomUUID } from "node:crypto";
import { prisma } from "../../config/database.js";

export const outboxRepository = {
  async claimBatch({
    workerId,
    limit = 10,
    leaseMs = 60000,
  }) {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - leaseMs);

    const candidates = await prisma.outboxEvent.findMany({
      where: {
        OR: [
          {
            status: "PENDING",
            availableAt: { lte: now },
          },
          {
            status: "PROCESSING",
            OR: [
              { lockedAt: null },
              { lockedAt: { lte: staleBefore } },
            ],
          },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: limit,
    });

    const claimedEvents = [];

    for (const event of candidates) {
      const lockToken = randomUUID();

      const claim = await prisma.outboxEvent.updateMany({
        where: {
          id: event.id,
          OR: [
            {
              status: "PENDING",
              availableAt: { lte: now },
            },
            {
              status: "PROCESSING",
              OR: [
                { lockedAt: null },
                { lockedAt: { lte: staleBefore } },
              ],
            },
          ],
        },
        data: {
          status: "PROCESSING",
          attempts: { increment: 1 },
          lockedAt: now,
          lockedBy: workerId,
          lockToken,
        },
      });

      if (claim.count === 0) continue;

      const claimedEvent = await prisma.outboxEvent.findUnique({
        where: { id: event.id },
      });

      if (claimedEvent) {
        claimedEvents.push(claimedEvent);
      }
    }

    return claimedEvents;
  },

  async markPublished(eventId, lockToken) {
    return prisma.$transaction(async (tx) => {
      const result = await tx.outboxEvent.updateMany({
        where: {
          id: eventId,
          status: "PROCESSING",
          lockToken,
        },
        data: {
          status: "PUBLISHED",
          publishedAt: new Date(),
          lockedAt: null,
          lockedBy: null,
          lockToken: null,
          lastError: null,
        },
      });

      if (result.count === 0) {
        return false;
      }

      return true;
    });
  },

  async scheduleRetry(eventId, lockToken, error, delayMs) {
    const availableAt = new Date(Date.now() + delayMs);

    const result = await prisma.outboxEvent.updateMany({
      where: {
        id: eventId,
        status: "PROCESSING",
        lockToken,
      },
      data: {
        status: "PENDING",
        availableAt,
        lockedAt: null,
        lockedBy: null,
        lockToken: null,
        lastError: error.message,
      },
    });

    return result.count > 0;
  },
};
