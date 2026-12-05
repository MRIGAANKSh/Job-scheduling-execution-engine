
import { jobQueue } from "./job.queue.js";
import { logger } from "../utils/logger.js";

export const jobQueueService = {
  async enqueue(job) {
    const queueJob = await jobQueue.add(
      job.name,
      {
        jobId: job.id,
        payload: job.payload,
      },
      {
        jobId: job.id,
        priority: 11 - job.priority,
        delay: job.scheduledAt
          ? Math.max(0, new Date(job.scheduledAt).getTime() - Date.now())
          : 0,
      },
    );

    logger.info(
      {
        databaseJobId: job.id,
        queueJobId: queueJob.id,
      },
      "Job added to execution queue",
    );

    return queueJob;
  },
};
