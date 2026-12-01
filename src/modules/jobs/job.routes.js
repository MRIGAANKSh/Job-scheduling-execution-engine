import { Router } from "express";

import { jobController } from "./job.controller.js";

import {
  createJobSchema,
  jobIdSchema,
  listJobsSchema,
} from "./job.validation.js";

import { validate } from "../../middleware/validate.middleware.js";
import { asyncHandler } from "../../utils/async-handler.js";

const router = Router();

// Create a job
router.post(
  "/",
  validate({ body: createJobSchema }),
  asyncHandler(jobController.createJob),
);

// List jobs
router.get(
  "/",
  validate({ query: listJobsSchema }),
  asyncHandler(jobController.getJobs),
);

// Get a job by ID
router.get(
  "/:id",
  validate({ params: jobIdSchema }),
  asyncHandler(jobController.getJob),
);

// Cancel a pending job
router.delete(
  "/:id",
  validate({ params: jobIdSchema }),
  asyncHandler(jobController.cancelJob),
);

export default router;