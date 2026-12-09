import { prisma, disconnectDatabase } from "./src/config/database.js";
import { jobQueue } from "./src/queues/job.queue.js";
import { jobQueueService } from "./src/queues/job.queue.service.js";
import { disconnectRedis } from "./src/config/redis.js";

const jobId = "bc4c8079-cb9b-4916-8084-f09553a5b7ac";

async function recoverJob() {
  try {
    const dbJob = await prisma.job.findUnique({
      where: { id: jobId },
    });

    if (!dbJob) {
      throw new Error("Database job not found");
    }

    console.log("Current database status:", dbJob.status);

    if (!["QUEUED", "PENDING", "RETRYING"].includes(dbJob.status)) {
      throw new Error(`Cannot recover job in status ${dbJob.status}`);
    }

    const existingJob = await jobQueue.getJob(jobId);

    if (existingJob) {
      const state = await existingJob.getState();

      console.log("Existing BullMQ state:", state);

      if (state !== "failed") {
        throw new Error(`Expected failed state, found ${state}`);
      }

      await existingJob.remove();
      console.log("Old failed BullMQ job removed.");
    }

    await jobQueueService.enqueue(dbJob);

    console.log("Job successfully re-enqueued:", jobId);
  } catch (error) {
    console.error("Recovery failed:", error);
  } finally {
    await jobQueue.close();
    await disconnectRedis();
    await disconnectDatabase();
  }
}

await recoverJob();