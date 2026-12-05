
import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./utils/logger.js";

import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";

import { closeJobQueue } from "./queues/job.queue.js";
import { disconnectRedis } from "./config/redis.js";

let server;
let shuttingDown = false;

async function startServer() {
  try {
    await connectDatabase();

    server = app.listen(env.PORT, () => {
      logger.info(
        { port: env.PORT, environment: env.NODE_ENV },
        "Job engine API server started",
      );
    });
  } catch (error) {
    logger.fatal({ error }, "Application startup failed");
    process.exit(1);
  }
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, "Shutdown initiated");

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    }

    await closeJobQueue();
    await disconnectRedis();
    await disconnectDatabase();

    logger.info("Application shutdown completed");
  } catch (error) {
    logger.error({ error }, "Application shutdown failed");
    process.exitCode = 1;
  }
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

startServer();
