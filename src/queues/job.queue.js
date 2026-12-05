
import { Queue } from "bullmq";
import { redisConnection } from "../config/redis.js";
import { logger } from "../utils/logger.js";

export const JOB_QUEUE_NAME = "job-execution-queue";

export const jobQueue = new Queue(JOB_QUEUE_NAME, {
  connection: redisConnection,

  defaultJobOptions: {
    attempts: 1,

    removeOnComplete: {
      age: 24 * 60 * 60,
      count: 1000,
    },

    removeOnFail: false,
  },
});

jobQueue.on("error", (error) => {
  logger.error({ error }, "BullMQ queue error");
});

export async function closeJobQueue() {
  await jobQueue.close();
  logger.info("Job queue closed");
}
