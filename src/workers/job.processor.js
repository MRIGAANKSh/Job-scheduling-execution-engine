
import { prisma } from "../config/database.js";
import { logger } from "../utils/logger.js";
import { jobHandlers } from "./handlers/index.js";

export async function processJob(queueJob) {
  const { jobId, payload } = queueJob.data;

  if (!jobId) {
    throw new Error("Queue job is missing its database jobId");
  }

  const handler = jobHandlers[queueJob.name];

  if (!handler) {
    throw new Error(`No handler registered for: ${queueJob.name}`);
  }

  const startedAt = new Date();

  // Atomically claim jobs that are eligible for execution.
  const claim = await prisma.job.updateMany({
    where: {
      id: jobId,
      status: { in: ["PENDING", "QUEUED", "RETRYING"] },
    },
    data: {
      status: "RUNNING",
      startedAt,
      attempts: { increment: 1 },
    },
  });

  if (claim.count === 0) {
    logger.warn({ jobId }, "Job was not eligible for execution");
    return { skipped: true };
  }

  const job = await prisma.job.findUnique({
    where: { id: jobId },
  });

  if (!job) {
    throw new Error(`Database job not found: ${jobId}`);
  }

  const attempt = job.attempts;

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
  const result = await Promise.race([
    handler(payload),
    new Promise((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error("Job execution timed out")),
        job.timeoutMs,
      );
    }),
  ]);

  // Keep the existing success-handling code here.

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

    logger.info({ jobId, attempt, durationMs }, "Job completed");

    return result;
  } catch (error) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    await prisma.$transaction([
      prisma.job.update({
        where: { id: jobId },
        data: {
          status: "FAILED",
          lastError: error.message,
        },
      }),

      prisma.jobExecution.update({
        where: { id: execution.id },
        data: {
          status: "FAILED",
          finishedAt,
          durationMs,
          error: error.message,
        },
      }),
    ]);

    logger.error({ jobId, attempt, error }, "Job execution failed");

    throw error;
  }
}
