import { createServer } from "node:http";
import { Worker } from "bullmq";

import {
  connectDatabase,
  disconnectDatabase,
} from "../config/database.js";

import {
  redisConnection,
  disconnectRedis,
} from "../config/redis.js";

import { logger } from "../utils/logger.js";
import {
  JOB_QUEUE_NAME,
  closeJobQueue,
} from "../queues/job.queue.js";
import { startOutboxDispatcher } from "../modules/outbox/outbox.dispatcher.js";
import { processJob } from "./job.processor.js";
import { env } from "../config/env.js";
import { register } from "../monitoring/metrics.js";

const workerId = env.WORKER_ID || `worker-${process.pid}`;

let worker;
let metricsServer;
let shuttingDown = false;
let dispatcherAbortController;
let dispatcherPromise;

async function startWorker() {
  try {
    await connectDatabase();

    metricsServer = createServer(async (req, res) => {
      if (req.url !== "/metrics") {
        res.writeHead(404);
        return res.end("Not Found");
      }

      try {
        res.writeHead(200, {
          "Content-Type": register.contentType,
        });

        res.end(await register.metrics());
      } catch (error) {
        res.writeHead(500);
        res.end("Unable to collect metrics");
      }
    });

    await new Promise((resolve, reject) => {
      metricsServer.once("error", reject);

      metricsServer.listen(9464, "0.0.0.0", resolve);
    });

    worker = new Worker(JOB_QUEUE_NAME, processJob, {
      connection: redisConnection,
      concurrency: env.WORKER_CONCURRENCY,
    });

    worker.on("ready", () => {
      logger.info({ workerId }, "Background worker is ready");
    });

    worker.on("active", (job) => {
      logger.info(
        { jobId: job.data.jobId, workerId },
        "Worker started job",
      );
    });

    worker.on("completed", (job, result) => {
      logger.info(
        { jobId: job.data.jobId, result, workerId },
        "Queue job completed",
      );
    });

    worker.on("failed", (job, error) => {
      logger.error(
        { jobId: job?.data?.jobId, error, workerId },
        "Queue job failed",
      );
    });

    worker.on("error", (error) => {
      logger.error({ error, workerId }, "Worker error");
    });

    await worker.waitUntilReady();

    dispatcherAbortController = new AbortController();

    dispatcherPromise = startOutboxDispatcher({
      signal: dispatcherAbortController.signal,
    }).catch((error) => {
      logger.fatal(
        { error, workerId },
        "Outbox dispatcher stopped unexpectedly",
      );

      process.exitCode = 1;
    });

    logger.info(
      { workerId },
      "Outbox dispatcher started successfully",
    );

    logger.info(
      { workerId, concurrency: env.WORKER_CONCURRENCY, metricsPort: 9464 },
      "Background worker started successfully",
    );
  } catch (error) {
    logger.fatal({ error, workerId }, "Worker startup failed");
    process.exitCode = 1;
    await shutdown("STARTUP_FAILURE");
  }
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal, workerId }, "Worker shutdown initiated");

  try {
    // Stop accepting new outbox events.
    if (dispatcherAbortController) {
      dispatcherAbortController.abort();
    }

    // Wait for the dispatcher to finish its current batch.
    if (dispatcherPromise) {
      await dispatcherPromise;
    }

    // Gracefully close the BullMQ worker.
    if (worker) {
      await worker.close();
    }

    // Close metrics HTTP server.
    if (metricsServer) {
      await new Promise((resolve) =>
        metricsServer.close(resolve),
      );
    }

    // Close the BullMQ producer queue.
    await closeJobQueue();

    await disconnectRedis();
    await disconnectDatabase();

    logger.info({ workerId }, "Worker shutdown completed");
  } catch (error) {
    logger.error({ error, workerId }, "Worker shutdown failed");
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

startWorker();