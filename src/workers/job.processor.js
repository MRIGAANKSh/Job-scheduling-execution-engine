
import { prisma } from "../config/database.js";
import { logger } from "../utils/logger.js";
import { jobHandlers } from "./handlers/index.js";
import { deadLetterQueueService } from "../queues/dead-letter.queue.js";

export async function processJob(queueJob) {
  const { jobId, payload } = queueJob.data;

  if (!jobId) {
    throw new Error("Queue job is missing its database jobId");
  }

  const startedAt = new Date();

  // 1. Atomically claim an eligible job.
  const claim = await prisma.job.updateMany({
    where: {
      id: jobId,
      status: {
        in: ["PENDING", "QUEUED", "RETRYING"],
      },
    },
    data: {
      status: "RUNNING",
      startedAt,
      attempts: {
        increment: 1,
      },
    },
  });

  if (claim.count === 0) {
    logger.warn({ jobId }, "Job was not eligible for execution");
    return { skipped: true };
  }

  // 2. Load the claimed job and determine its attempt number.
  const job = await prisma.job.findUnique({
    where: { id: jobId },
  });

  if (!job) {
    throw new Error(`Database job not found: ${jobId}`);
  }

  const attempt = job.attempts;
  const totalAttempts = job.maxRetries + 1;
  const isFinalAttempt = attempt >= totalAttempts;

  // 3. Create an execution-history record.
  const execution = await prisma.jobExecution.create({
    data: {
      jobId,
      attempt,
      status: "RUNNING",
      workerId: process.env.WORKER_ID || `worker-${process.pid}`,
    },
  });

  let timeout;

  try {
    // 4. Resolve the handler inside try/catch so unknown handlers
    // also get recorded as failed executions.
    const handler = jobHandlers[queueJob.name];

    if (!handler) {
      throw new Error(`No handler registered for: ${queueJob.name}`);
    }

    // 5. Execute the handler with a timeout.
    const result = await Promise.race([
      handler(payload),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(new Error("Job execution timed out"));
        }, job.timeoutMs);
      }),
    ]);

    // 6. Mark the job and execution as completed.
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    await prisma.$transaction([
      prisma.job.update({
        where: { id: jobId },
        data: {
          status: "COMPLETED",
          completedAt: finishedAt,
          lastError: null,
        },
      }),

      prisma.jobExecution.update({
        where: { id: execution.id },
        data: {
          status: "COMPLETED",
          finishedAt,
          durationMs,
        },
      }),
    ]);

    logger.info(
      { jobId, attempt, durationMs },
      "Job completed successfully",
    );

    return result;
  } catch (error) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    const errorMessage =
      error instanceof Error ? error.message : String(error);

    // 7. Decide whether this is an intermediate or final failure.
    const nextStatus = isFinalAttempt ? "DEAD_LETTER" : "RETRYING";

    // 8. Persist the failure and execution history atomically.
    await prisma.$transaction([
      prisma.job.update({
        where: { id: jobId },
        data: {
          status: nextStatus,
          lastError: errorMessage,
        },
      }),

      prisma.jobExecution.update({
        where: { id: execution.id },
        data: {
          status: "FAILED",
          finishedAt,
          durationMs,
          error: errorMessage,
        },
      }),
    ]);

    logger.error(
      {
        jobId,
        attempt,
        totalAttempts,
        nextStatus,
        error: errorMessage,
      },
      isFinalAttempt
        ? "Job exhausted all retries"
        : "Job failed; retry will be attempted",
    );

    // 9. Publish final failures to the Dead Letter Queue.
    if (isFinalAttempt) {
      try {
        await deadLetterQueueService.add(
          job,
          new Error(errorMessage),
          attempt,
        );
      } catch (dlqError) {
        // Keep the original job failure intact.
        // A future reconciliation process can recover missing DLQ entries.
        logger.error(
          {
            jobId,
            error: dlqError,
          },
          "Failed to publish job to Dead Letter Queue",
        );
      }
    }

    // BullMQ needs the error to trigger its configured retry mechanism.
    throw error;
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}
