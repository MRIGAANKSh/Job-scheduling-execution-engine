
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),

  PORT: z.coerce.number().int().positive().default(5000),

  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),

  DATABASE_URL: z.string().url(),

  REDIS_HOST: z.string().default("127.0.0.1"),

  REDIS_PORT: z.coerce.number().int().positive().default(6379),

  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),

  REDIS_PASSWORD: z.string().optional().default(""),

  WORKER_ID: z.string().default(`worker-${process.pid}`),
WORKER_LEASE_MS: z.coerce.number().int().min(10000).default(60000),
WORKER_HEARTBEAT_MS: z.coerce.number().int().min(1000).default(15000),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Invalid environment configuration:");
  console.error(parsedEnv.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = Object.freeze(parsedEnv.data);
