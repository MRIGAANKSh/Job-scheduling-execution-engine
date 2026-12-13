
import { randomUUID } from "node:crypto";
import { prisma } from "../../config/database.js";
import { jobQueueService } from "../../queues/job.queue.service.js";
import { outboxRepository } from "./outbox.repository.js";
import { logger } from "../../utils/logger.js";

const POLL_INTERVAL_MS = 2000;
const BATCH_SIZE = 10;
const LEASE_MS = 60000;
const MAX_RETRY_DELAY_MS = 60000;

const dispatcherId = `outbox-${process.pid}-${randomUUID()}`;

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function getRetryDelay(attempts) {
  return Math.min(
    1000 * 2 ** Math.max(0, attempts - 1),
    MAX_RETRY_DELAY_MS,
  );
}

async function processEvent(event) {
  try {
    const job = await prisma.job.findUnique({
      where: { id: event.jobId },
    });

    if (!job) {
      logger.error(
        { eventId: event.id, jobId: event.jobId },
        "Outbox event references a missing job",
      );

      // Do not retry a permanently invalid event forever.
      // We will add an explicit FAILED status policy next.
      await outboxRepository.scheduleRetry(
        event.id,
        event.lockToken,
        new Error("Referenced job does not exist"),
        MAX_RETRY_DELAY_MS,
      );

      return;
    }

    if (["CANCELLED", "COMPLETED", "DEAD_LETTER"].includes(job.status)) {
      await outboxRepository.markPublished(event.id, event.lockToken);

      logger.info(
        { eventId: event.id, jobId: job.id, status: job.status },
        "Skipped publication for terminal job",
      );

      return;
    }

    if (event.eventType !== "JOB_CREATED") {
      throw new Error(`Unsupported outbox event: ${event.eventType}`);
    }

    await jobQueueService.enqueue(job);

    await outboxRepository.markPublished(
      event.id,
      event.lockToken,
    );

    await prisma.job.updateMany({
      where: {
        id: job.id,
        status: "PENDING",
      },
      data: {
        status: "QUEUED",
        lastError: null,
      },
    });

    logger.info(
      { eventId: event.id, jobId: job.id },
      "Outbox event published successfully",
    );
  } catch (error) {
    const delay = getRetryDelay(event.attempts);

    await outboxRepository.scheduleRetry(
      event.id,
      event.lockToken,
      error,
      delay,
    );

    logger.error(
      {
        eventId: event.id,
        jobId: event.jobId,
        attempt: event.attempts,
        retryDelay: delay,
        error,
      },
      "Outbox event publication failed",
    );
  }
}

export async function startOutboxDispatcher({ signal } = {}) {
  logger.info(
    { dispatcherId },
    "Outbox dispatcher started",
  );

  while (!signal?.aborted) {
    try {
      const events = await outboxRepository.claimBatch({
        workerId: dispatcherId,
        limit: BATCH_SIZE,
        leaseMs: LEASE_MS,
      });

      if (events.length === 0) {
        await sleep(POLL_INTERVAL_MS);
        continue;
      }

      await Promise.all(
        events.map((event) => processEvent(event)),
      );
    } catch (error) {
      logger.error(
        { error },
        "Outbox dispatcher polling failed",
      );

      await sleep(POLL_INTERVAL_MS);
    }
  }

  logger.info(
    { dispatcherId },
    "Outbox dispatcher stopped",
  );
}
