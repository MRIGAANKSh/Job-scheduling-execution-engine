
import { jobService } from "./job.service.js";

export const jobController = {
  async createJob(req, res) {
    const idempotencyKey = req.get("Idempotency-Key");

    const job = await jobService.createJob(
      req.validated.body,
      idempotencyKey,
    );

    res.status(201).json({
      success: true,
      message: "Job created successfully",
      data: job,
    });
  },

  async getJobs(req, res) {
    const result = await jobService.getJobs(req.validated.query);

    res.status(200).json({
      success: true,
      data: result.jobs,
      pagination: result.pagination,
    });
  },

  async getJob(req, res) {
    const { id } = req.validated.params;
    const job = await jobService.getJob(id);

    res.status(200).json({
      success: true,
      data: job,
    });
  },

  async cancelJob(req, res) {
    const { id } = req.validated.params;
    const result = await jobService.cancelJob(id);

    res.status(200).json({
      success: true,
      message: "Job cancelled successfully",
      data: result,
    });
  },
};
