
import client from "prom-client";

export const register = new client.Registry();

client.collectDefaultMetrics({
  register,
  prefix: "job_engine_",
});

// Total jobs processed
export const jobsProcessed = new client.Counter({
  name: "job_engine_jobs_processed_total",
  help: "Total number of jobs processed",
  labelNames: ["job_name", "status"],
  registers: [register],
});

// Job execution duration
export const jobExecutionDuration = new client.Histogram({
  name: "job_engine_job_execution_duration_seconds",
  help: "Job execution duration in seconds",
  labelNames: ["job_name", "status"],
  buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60],
  registers: [register],
});

// Currently running jobs
export const runningJobs = new client.Gauge({
  name: "job_engine_running_jobs",
  help: "Number of currently running jobs",
  registers: [register],
});

// Total failed job attempts
export const failedAttempts = new client.Counter({
  name: "job_engine_failed_attempts_total",
  help: "Total failed job attempts",
  labelNames: ["job_name"],
  registers: [register],
});

// Total jobs moved to DLQ
export const deadLetterJobs = new client.Counter({
  name: "job_engine_dead_letter_jobs_total",
  help: "Total jobs moved to dead letter queue",
  labelNames: ["job_name"],
  registers: [register],
});
