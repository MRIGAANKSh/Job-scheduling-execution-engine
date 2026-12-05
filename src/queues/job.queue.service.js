
import { jobQueue } from "./job.queue.js";
import { logger } from "../utils/logger.js";

export const jobQueueService = {
  async enqueue(job) {
    const delay = job.scheduledAt
      ? Math.max(0, new Date(job.scheduledAt).getTime() - Date.now())
      : 0;

    const totalAttempts = job.maxRetries + 1;

    const queueJob = await jobQueue.add(
      job.name,
      {
        jobId: job.id,
        payload: job.payload,
      },
      {
        jobId: job.id,
        priority: 11 - job.priority,
        delay,

        // Initial attempt + configured retries
        attempts: totalAttempts,

        // 1s, 2s, 4s, 8s...
        backoff: {
          type: "exponential",
          delay: 1000,
        },

        removeOnComplete: {
          age: 24 * 60 * 60,
          count: 1000,
        },

        // Preserve failed jobs for inspection
        removeOnFail: false,
      },
    );

    logger.info(
      {
        databaseJobId: job.id,
        queueJobId: queueJob.id,
        priority: job.priority,
        delay,
        totalAttempts,
      },
      "Job added to execution queue",
    );

    return queueJob;
  },

  async cancel(jobId) {
    const queueJob = await jobQueue.getJob(jobId);

    if (!queueJob) {
      return {
        removed: false,
        reason: "NOT_FOUND_IN_QUEUE",
      };
    }

    try {
      const state = await queueJob.getState();

      if (state === "active") {
        return {
          removed: false,
          reason: "ALREADY_ACTIVE",
        };
      }

      await queueJob.remove();

      return {
        removed: true,
        reason: "REMOVED",
      };
    } catch (error) {
      logger.warn({ jobId, error }, "Queue job could not be removed");

      return {
        removed: false,
        reason: "REMOVAL_FAILED",
      };
    }
  },

  async getState(jobId) {
    const queueJob = await jobQueue.getJob(jobId);

    if (!queueJob) return null;

    return {
      id: queueJob.id,
      name: queueJob.name,
      state: await queueJob.getState(),
      delay: queueJob.delay,
      priority: queueJob.opts.priority,
      attemptsMade: queueJob.attemptsMade,
    };
  },
};
