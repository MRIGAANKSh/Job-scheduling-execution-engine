
import { Queue } from "bullmq";
import { redisConnection } from "../config/redis.js";
import { logger } from "../utils/logger.js";

export const DEAD_LETTER_QUEUE_NAME = "job-dead-letter-queue";

export const deadLetterQueue = new Queue(DEAD_LETTER_QUEUE_NAME, {
  connection: redisConnection,

  defaultJobOptions: {
    removeOnComplete: false,
    removeOnFail: false,
  },
});

deadLetterQueue.on("error", (error) => {
  logger.error({ error }, "Dead Letter Queue error");
});

export const deadLetterQueueService = {
  async add(job, error, attempts) {
    const deadLetterJob = await deadLetterQueue.add(
      "dead-letter-job",
      {
        originalJobId: job.id,
        originalJobName: job.name,
        payload: job.payload,
        attempts,
        maxRetries: job.maxRetries,
        error: error.message,
        failedAt: new Date().toISOString(),
      },
      {
        // Prevent duplicate DLQ entries for the same original job
        jobId: `dlq-${job.id}`,
      },
    );

    logger.error(
      {
        originalJobId: job.id,
        deadLetterJobId: deadLetterJob.id,
        attempts,
      },
      "Job moved to Dead Letter Queue",
    );

    return deadLetterJob;
  },

  async close() {
    await deadLetterQueue.close();
    logger.info("Dead Letter Queue closed");
  },
};
