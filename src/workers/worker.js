
import { Worker } from "bullmq";

import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { redisConnection, disconnectRedis } from "../config/redis.js";
import { logger } from "../utils/logger.js";
import { JOB_QUEUE_NAME } from "../queues/job.queue.js";
import { processJob } from "./job.processor.js";
import { env } from "../config/env.js";

const worker = new Worker(JOB_QUEUE_NAME, processJob, {
  connection: redisConnection,
  concurrency: env.WORKER_CONCURRENCY,
});

worker.on("ready", () => {
  logger.info(
    { workerId: process.env.WORKER_ID || `worker-${process.pid}` },
    "Background worker is ready",
  );
});

worker.on("active", (job) => {
  logger.info({ jobId: job.data.jobId }, "Worker started job");
});

worker.on("completed", (job, result) => {
  logger.info(
    { jobId: job.data.jobId, result },
    "Queue job completed",
  );
});

worker.on("failed", (job, error) => {
  logger.error(
    { jobId: job?.data?.jobId, error },
    "Queue job failed",
  );
});

worker.on("error", (error) => {
  logger.error({ error }, "Worker error");
});

async function startWorker() {
  try {
    await connectDatabase();
    await worker.waitUntilReady();

    logger.info("Background worker started successfully");
  } catch (error) {
    logger.fatal({ error }, "Worker startup failed");
    process.exit(1);
  }
}

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, "Worker shutdown initiated");

  try {
    // Close stops new job acquisition and waits for active jobs.
    await worker.close();
    await disconnectRedis();
    await disconnectDatabase();

    logger.info("Worker shutdown completed");
  } catch (error) {
    logger.error({ error }, "Worker shutdown failed");
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

startWorker();
