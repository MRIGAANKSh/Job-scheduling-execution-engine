
import IORedis from "ioredis";
import { env } from "./env.js";
import { logger } from "../utils/logger.js";

export const redisConnection = new IORedis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,

  // BullMQ requires this setting for blocking operations.
  maxRetriesPerRequest: null,

  retryStrategy(times) {
    const delay = Math.min(times * 500, 5000);
    return delay;
  },
});

redisConnection.on("connect", () => {
  logger.info("Redis connection established");
});

redisConnection.on("ready", () => {
  logger.info("Redis is ready");
});

redisConnection.on("error", (error) => {
  logger.error({ error }, "Redis connection error");
});

redisConnection.on("close", () => {
  logger.warn("Redis connection closed");
});

export async function disconnectRedis() {
  await redisConnection.quit();
  logger.info("Redis connection closed gracefully");
}
