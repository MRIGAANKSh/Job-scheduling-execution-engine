import app from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./utils/logger.js";

import {
  connectDatabase,
  disconnectDatabase,
} from "./config/database.js";

let server;

async function startServer() {
  try {
    await connectDatabase();

    server = app.listen(env.PORT, () => {
      logger.info(
        {
          port: env.PORT,
          environment: env.NODE_ENV,
        },
        "Job engine API server started",
      );
    });
  } catch (error) {
    logger.fatal(
      { error },
      "Application startup failed",
    );

    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.info({ signal }, "Shutdown initiated");

  if (server) {
    server.close(async (error) => {
      if (error) {
        logger.error(
          { error },
          "HTTP server shutdown failed",
        );

        process.exitCode = 1;
      }

      try {
        await disconnectDatabase();
      } catch (dbError) {
        logger.error(
          { error: dbError },
          "Database shutdown failed",
        );

        process.exitCode = 1;
      }

      process.exit();
    });
  } else {
    await disconnectDatabase();
    process.exit();
  }
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

startServer();