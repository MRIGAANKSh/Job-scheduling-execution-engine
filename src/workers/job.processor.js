import { randomUUID } from "node:crypto";

import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { jobHandlers } from "./handlers/index.js";
import { deadLetterQueueService } from "../queues/dead-letter.queue.js";
import {
  jobsProcessed,
  jobExecutionDuration,
  runningJobs,
  failedAttempts,
  deadLetterJobs,
} from "../monitoring/metrics.js";

export async function processJob(queueJob) {
  const { jobId, payload } = queueJob.data;

  if (!jobId) {
    throw new Error("Queue job is missing its database jobId");
  }

  const workerId = env.WORKER_ID || `worker-${process.pid}`;
  const lockToken = randomUUID();
  const startedAt = new Date();

  const leaseExpiresAt = new Date(
    startedAt.getTime() + env.WORKER_LEASE_MS,
  );

  // 1. Atomically claim the job and establish ownership.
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
      attempts: { increment: 1 },
      lockedAt: startedAt,
      lockedBy: workerId,
      lockToken,
      heartbeatAt: startedAt,
      leaseExpiresAt,
    },
  });

  if (claim.count === 0) {
    logger.warn({ jobId, workerId }, "Job claim rejected");
    return { skipped: true };
  }

  const job = await prisma.job.findFirst({
    where: {
      id: jobId,
      lockToken,
      status: "RUNNING",
    },
  });

  if (!job) {
    logger.warn({ jobId, workerId }, "Job ownership could not be verified");
    return { skipped: true };
  }

  const attempt = job.attempts;
  const totalAttempts = job.maxRetries + 1;
  const isFinalAttempt = attempt >= totalAttempts;

  const execution = await prisma.jobExecution.create({
    data: {
      jobId,
      attempt,
      status: "RUNNING",
      workerId,
    },
  });

  const executionStartedAt = Date.now();
  runningJobs.inc();
  let gaugeIncremented = true;

  const abortController = new AbortController();

  let timeout;
  let heartbeat;
  let heartbeatInProgress = false;
  let leaseLost = false;

  let rejectLeaseLost;

  const leaseLostPromise = new Promise((_, reject) => {
    rejectLeaseLost = reject;
  });

  // 2. Renew the lease while this worker owns the job.
  const renewLease = async () => {
    if (heartbeatInProgress || leaseLost) return;

    heartbeatInProgress = true;

    try {
      const now = new Date();

      const result = await prisma.job.updateMany({
        where: {
          id: jobId,
          status: "RUNNING",
          lockedBy: workerId,
          lockToken,
          leaseExpiresAt: { gt: now },
        },
        data: {
          heartbeatAt: now,
          leaseExpiresAt: new Date(
            now.getTime() + env.WORKER_LEASE_MS,
          ),
        },
      });

      if (result.count === 0) {
        throw new Error("Worker lease expired or ownership was lost");
      }

      logger.debug(
        { jobId, workerId },
        "Worker lease renewed",
      );
    } catch (error) {
      leaseLost = true;
      abortController.abort(error);

      rejectLeaseLost(error);

      logger.error(
        { jobId, workerId, error },
        "Worker lost job ownership",
      );
    } finally {
      heartbeatInProgress = false;
    }
  };

  heartbeat = setInterval(
    renewLease,
    env.WORKER_HEARTBEAT_MS,
  );

  try {
    // 3. Resolve the handler.
    const handler = jobHandlers[queueJob.name];

    if (!handler) {
      throw new Error(`No handler registered for: ${queueJob.name}`);
    }

    // 4. Execute the handler with timeout and lease-loss protection.
    const result = await Promise.race([
      handler(payload, {
        signal: abortController.signal,
      }),

      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(new Error("Job execution timed out"));
        }, job.timeoutMs);
      }),

      leaseLostPromise,
    ]);

    if (leaseLost) {
      throw new Error("Worker no longer owns this job");
    }

    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    // 5. Only the current owner may complete the job.
    const completed = await prisma.$transaction(async (tx) => {
      const update = await tx.job.updateMany({
        where: {
          id: jobId,
          status: "RUNNING",
          lockedBy: workerId,
          lockToken,
        },
        data: {
          status: "COMPLETED",
          completedAt: finishedAt,
          lastError: null,
          lockedAt: null,
          lockedBy: null,
          lockToken: null,
          heartbeatAt: null,
          leaseExpiresAt: null,
        },
      });

      if (update.count === 0) {
        throw new Error("Job ownership lost before completion");
      }

      await tx.jobExecution.update({
        where: { id: execution.id },
        data: {
          status: "COMPLETED",
          finishedAt,
          durationMs,
        },
      });

      return true;
    });

    jobsProcessed.inc({
      job_name: job.name,
      status: "completed",
    });

    jobExecutionDuration.observe(
      { job_name: job.name, status: "completed" },
      (Date.now() - executionStartedAt) / 1000,
    );

    logger.info(
      { jobId, attempt, durationMs, workerId },
      "Job completed successfully",
    );

    return { completed };
  } catch (error) {
    const finishedAt = new Date();
    const durationMs = finishedAt.getTime() - startedAt.getTime();

    const errorMessage =
      error instanceof Error ? error.message : String(error);

    failedAttempts.inc({
      job_name: job.name,
    });

    // 6. Record this execution's failure.
    // Only update the job itself if this worker still owns it.
    try {
      await prisma.$transaction(async (tx) => {
        const update = await tx.job.updateMany({
          where: {
            id: jobId,
            status: "RUNNING",
            lockedBy: workerId,
            lockToken,
          },
          data: {
            status: isFinalAttempt ? "DEAD_LETTER" : "RETRYING",
            lastError: errorMessage,
            lockedAt: null,
            lockedBy: null,
            lockToken: null,
            heartbeatAt: null,
            leaseExpiresAt: null,
          },
        });

        await tx.jobExecution.update({
          where: { id: execution.id },
          data: {
            status: "FAILED",
            finishedAt,
            durationMs,
            error: errorMessage,
          },
        });

        if (update.count === 0) {
          logger.warn(
            { jobId, workerId },
            "Failure recorded, but job ownership had already changed",
          );
        }

        return update.count;
      });

      // Publish to DLQ only if this worker still owned the final failure.
      const currentJob = await prisma.job.findUnique({
        where: { id: jobId },
      });

      if (
        isFinalAttempt &&
        currentJob?.status === "DEAD_LETTER" &&
        currentJob.attempts === attempt
      ) {
        await deadLetterQueueService.add(
          currentJob,
          new Error(errorMessage),
          attempt,
        );

        deadLetterJobs.inc({
          job_name: job.name,
        });
      }
    } catch (persistenceError) {
      logger.error(
        { jobId, error: persistenceError },
        "Failed to persist execution failure",
      );
    }

    jobExecutionDuration.observe(
      { job_name: job.name, status: "failed" },
      (Date.now() - executionStartedAt) / 1000,
    );

    logger.error(
      {
        jobId,
        attempt,
        totalAttempts,
        workerId,
        error: errorMessage,
      },
      "Job execution failed",
    );

    throw error;
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    if (timeout) clearTimeout(timeout);
    if (gaugeIncremented) {
      runningJobs.dec();
    }
  }
}