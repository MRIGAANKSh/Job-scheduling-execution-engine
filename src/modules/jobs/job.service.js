
import { jobRepository } from "./job.repository.js";
import { AppError } from "../../utils/app-error.js";
import { jobQueueService } from "../../queues/job.queue.service.js";
import { prisma } from "../../config/database.js";


export const jobService = {
  async createJob(data) {
    const job = await jobRepository.create({
      name: data.name,
      payload: data.payload,
      priority: data.priority,
      maxRetries: data.maxRetries,
      timeoutMs: data.timeoutMs,
      scheduledAt: data.scheduledAt,
    });

    // Mark as queued before publishing so the worker can claim it.
    await prisma.job.update({
      where: { id: job.id },
      data: { status: "QUEUED" },
    });

    try {
      await jobQueueService.enqueue(job);

      return {
        ...job,
        status: "QUEUED",
      };
    } catch (error) {
      // Leave the job recoverable if Redis publishing fails.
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

  // If the job is waiting or delayed, remove it from BullMQ.
  // If it has become active, the processor will see CANCELLED
  // in PostgreSQL and skip execution.
  const queueResult = await jobQueueService.cancel(id);

  return {
    id,
    status: "CANCELLED",
    queue: queueResult,
  };
},
};
