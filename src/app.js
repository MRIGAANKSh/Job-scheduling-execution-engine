import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import metricsRouter from "./monitoring/metrics.routes.js";
import { logger } from "./utils/logger.js";
import { prisma } from "./config/database.js";

import jobRoutes from "./modules/jobs/job.routes.js";

import { notFoundHandler } from "./middleware/not-found.middleware.js";
import { errorHandler } from "./middleware/error.middleware.js";
import { redisConnection } from "./config/redis.js";


const app = express();

app.use(helmet());
app.use(cors());

app.use(express.json({ limit: "1mb" }));
app.use("/metrics", metricsRouter);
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
  const services = {
    api: "healthy",
    database: "unhealthy",
    redis: "unhealthy",
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    services.database = "healthy";
  } catch (error) {
    req.log.error({ error }, "Database health check failed");
  }

  try {
    await redisConnection.ping();
    services.redis = "healthy";
  } catch (error) {
    req.log.error({ error }, "Redis health check failed");
  }

  const healthy = Object.values(services).every(
    (status) => status === "healthy",
  );

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    status: healthy ? "healthy" : "unhealthy",
    services,
    timestamp: new Date().toISOString(),
  });
});


// Job management API
app.use("/api/v1/jobs", jobRoutes);

// 404 handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export default app;