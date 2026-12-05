import { z } from "zod";

export const createJobSchema = z.object({
  name: z.string().trim().min(3).max(100),

  payload: z.record(z.string(), z.unknown()),

  priority: z.coerce.number().int().min(1).max(10).default(5),

  maxRetries: z.coerce.number().int().min(0).max(10).default(3),

  timeoutMs: z.coerce.number().int().min(1000).max(300000).default(30000),

  scheduledAt: z.coerce.date().optional(),
});

export const jobIdSchema = z.object({
  id: z.string().uuid(),
});

export const listJobsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(10),

  status: z.enum([
    "PENDING",
    "QUEUED",
    "RUNNING",
    "COMPLETED",
    "FAILED",
    "RETRYING",
    "DEAD_LETTER",
    "CANCELLED",
  ]).optional(),

  name: z.string().trim().max(100).optional(),
});

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(200);