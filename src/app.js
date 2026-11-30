import express from "express";
import cors from "cors";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { prisma } from "./config/database.js";
import { logger } from "./utils/logger.js";

const app = express();

// Security headers
app.use(helmet());

// Cross-origin configuration
app.use(cors());

// Request body parsing
app.use(express.json({ limit: "1mb" }));

// HTTP request logging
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

// Health check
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
    req.log.error(
      { error },
      "Database health check failed",
    );

    res.status(503).json({
      success: false,
      status: "unhealthy",
      services: {
        api: "healthy",
        database: "unhealthy",
      },
      timestamp: new Date().toISOString(),
    });
  }
});

export default app;