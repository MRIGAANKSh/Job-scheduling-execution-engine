
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const jobId = "ce459b0f-12f5-46e4-afd0-df5d4bc49691";

try {
  const event = await prisma.outboxEvent.findUnique({
    where: {
      jobId_eventType: {
        jobId,
        eventType: "JOB_CREATED",
      },
    },
  });

  if (!event) {
    console.log("Outbox event not found");
  } else {
    console.log("Outbox Event Verification:");
    console.log({
      id: event.id,
      jobId: event.jobId,
      eventType: event.eventType,
      status: event.status,
      attempts: event.attempts,
      publishedAt: event.publishedAt,
      lastError: event.lastError,
      lockedBy: event.lockedBy,
    });
  }
} catch (error) {
  console.error("Verification failed:", error);
} finally {
  await prisma.$disconnect();
}
