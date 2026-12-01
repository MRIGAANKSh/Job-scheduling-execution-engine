import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";

import { logger } from "./utils/logger.js";
import { prisma } from "./config/database.js";

import jobRoutes from "./modules/jobs/job.routes.js";

import { notFoundHandler } from "./middleware/not-found.middleware.js";
import { errorHandler } from "./middleware/error.middleware.js";

const app = express();

app.use(helmet());
app.use(cors());

app.use(express.json({ limit: "1mb" }));

app.use(
  pinoHttp({
    logger,
  }),
);

// Root endpoint
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Job Scheduling & Execution Engine API",
    version: "1.0.0",
  });
});

// Database-aware health check
app.get("/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      status: "healthy",
      services: {
        api: "healthy",
        database: "healthy",
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    req.log.error({ error }, "Database health check failed");

    res.status(503).json({
      success: false,
      status: "unhealthy",
      services: {
        api: "healthy",
        database: "unhealthy",
      },
    });
  }
});

// Job management API
app.use("/api/v1/jobs", jobRoutes);

// 404 handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export default app;