
import { jobRepository } from "./job.repository.js";
import { AppError } from "../../utils/app-error.js";
import { jobQueueService } from "../../queues/job.queue.service.js";
import { prisma } from "../../config/database.js";
import { createRequestHash } from "../../utils/request-hash.js";
import { idempotencyKeySchema } from "./job.validation.js";

export const jobService = {
  async createJob(data, rawIdempotencyKey) {
    let idempotencyKey;
    let requestHash;

    if (rawIdempotencyKey !== undefined) {
      const parsedKey = idempotencyKeySchema.safeParse(rawIdempotencyKey);

      if (!parsedKey.success) {
        throw new AppError(
          "Idempotency-Key must contain between 8 and 200 characters",
          400,
          "INVALID_IDEMPOTENCY_KEY",
        );
      }

      idempotencyKey = parsedKey.data;
      requestHash = createRequestHash(data);
    }

    if (idempotencyKey) {
      const existing = await jobRepository.findByIdempotencyKey(idempotencyKey);

      if (existing) {
        return this.resolveIdempotentReplay(existing, requestHash);
      }
    }

    try {
      const job = await prisma.$transaction(async (tx) => {
        const createdJob = await tx.job.create({
          data: {
            name: data.name,
            payload: data.payload,
            priority: data.priority,
            maxRetries: data.maxRetries,
            timeoutMs: data.timeoutMs,
            scheduledAt: data.scheduledAt,
            ...(idempotencyKey && {
              idempotencyKey,
              idempotencyRequestHash: requestHash,
            }),
          },
        });

        await tx.outboxEvent.create({
          data: {
            jobId: createdJob.id,
            eventType: "JOB_CREATED",
            payload: {
              jobId: createdJob.id,
            },
          },
        });

        return createdJob;
      });

      return {
        ...job,
        outboxStatus: "PENDING",
      };
    } catch (error) {
      if (error.code === "P2002" && idempotencyKey) {
        const existing = await jobRepository.findByIdempotencyKey(idempotencyKey);

        if (existing) {
          return this.resolveIdempotentReplay(existing, requestHash);
        }
      }

      throw error;
    }
  },

  async resolveIdempotentReplay(existing, requestHash) {
    if (existing.idempotencyRequestHash !== requestHash) {
      throw new AppError(
        "This Idempotency-Key was already used with a different request",
        409,
        "IDEMPOTENCY_KEY_CONFLICT",
      );
    }

    return {
      ...existing,
      idempotentReplay: true,
    };
  },

  async getJob(id) {
    const job = await jobRepository.findById(id);

    if (!job) {
      throw new AppError("Job not found", 404, "JOB_NOT_FOUND");
    }

    return job;
  },

  async getJobs(query) {
    const { page, limit, status, name } = query;
    const skip = (page - 1) * limit;
    const filters = { status, name };

    const [jobs, total] = await Promise.all([
      jobRepository.findMany({ ...filters, skip, take: limit }),
      jobRepository.count(filters),
    ]);

    return {
      jobs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    };
  },

  async cancelJob(id) {
    const result = await jobRepository.cancelPendingJob(id);

    if (result.count === 0) {
      const existingJob = await jobRepository.findById(id);

      if (!existingJob) {
        throw new AppError("Job not found", 404, "JOB_NOT_FOUND");
      }

      throw new AppError(
        `Cannot cancel job with status ${existingJob.status}`,
        409,
        "JOB_CANNOT_BE_CANCELLED",
      );
    }

    const queueResult = await jobQueueService.cancel(id);

    return {
      id,
      status: "CANCELLED",
      queue: queueResult,
    };
  },
};
