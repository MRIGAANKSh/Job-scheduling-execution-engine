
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
      const parsedKey = idempotencyKeySchema.safeParse(
        rawIdempotencyKey,
      );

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

    // Check whether this logical request already exists.
    if (idempotencyKey) {
      const existing = await jobRepository.findByIdempotencyKey(
        idempotencyKey,
      );

      if (existing) {
        return this.resolveIdempotentReplay(
          existing,
          requestHash,
        );
      }
    }

    let job;

    try {
      job = await jobRepository.create({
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
      });
    } catch (error) {
      // Another concurrent request may have inserted the same key.
      if (error.code === "P2002" && idempotencyKey) {
        const existing = await jobRepository.findByIdempotencyKey(
          idempotencyKey,
        );

        if (existing) {
          return this.resolveIdempotentReplay(
            existing,
            requestHash,
          );
        }
      }

      throw error;
    }

    return this.publishNewJob(job);
  },

  async resolveIdempotentReplay(existing, requestHash) {
    if (existing.idempotencyRequestHash !== requestHash) {
      throw new AppError(
        "This Idempotency-Key was already used with a different request",
        409,
        "IDEMPOTENCY_KEY_CONFLICT",
      );
    }

    // Recover a job left pending after a previous publishing failure.
    if (existing.status === "PENDING") {
      return this.publishNewJob(existing, true);
    }

    return {
      ...existing,
      idempotentReplay: true,
    };
  },

  async publishNewJob(job, isReplay = false) {
    if (isReplay) {
      const claim = await prisma.job.updateMany({
        where: {
          id: job.id,
          status: "PENDING",
        },
        data: {
          status: "QUEUED",
          lastError: null,
        },
      });

      if (claim.count === 0) {
        const latest = await jobRepository.findById(job.id);

        return {
          ...latest,
          idempotentReplay: true,
        };
      }
    } else {
      await prisma.job.update({
        where: { id: job.id },
        data: { status: "QUEUED" },
      });
    }

    try {
      await jobQueueService.enqueue(job);

      const latest = await jobRepository.findById(job.id);

      return {
        ...latest,
        status: "QUEUED",
        ...(isReplay && { idempotentReplay: true }),
      };
    } catch (error) {
      await prisma.job.updateMany({
        where: {
          id: job.id,
          status: "QUEUED",
        },
        data: {
          status: "PENDING",
          lastError: `Queue publishing failed: ${error.message}`,
        },
      });

      throw new AppError(
        "Job was saved but could not be added to the queue",
        503,
        "QUEUE_UNAVAILABLE",
      );
    }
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
        throw new AppError(
          "Job not found",
          404,
          "JOB_NOT_FOUND",
        );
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
 