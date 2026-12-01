import { jobRepository } from "./job.repository.js";
import { AppError } from "../../utils/app-error.js";

export const jobService = {
  async createJob(data) {
    return jobRepository.create({
      name: data.name,
      payload: data.payload,
      priority: data.priority,
      maxRetries: data.maxRetries,
      timeoutMs: data.timeoutMs,
      scheduledAt: data.scheduledAt,
    });
  },

  async getJob(id) {
    const job = await jobRepository.findById(id);

    if (!job) {
      throw new AppError(
        "Job not found",
        404,
        "JOB_NOT_FOUND",
      );
    }

    return job;
  },

  async getJobs(query) {
    const { page, limit, status, name } = query;

    const skip = (page - 1) * limit;

    const filters = {
      status,
      name,
    };

    const [jobs, total] = await Promise.all([
      jobRepository.findMany({
        ...filters,
        skip,
        take: limit,
      }),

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

    return {
      id,
      status: "CANCELLED",
    };
  },
};