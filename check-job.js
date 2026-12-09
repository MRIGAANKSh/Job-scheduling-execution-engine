import { jobQueue } from "./src/queues/job.queue.js";
import {
  disconnectRedis,
} from "./src/config/redis.js";

const jobId = "bc4c8079-cb9b-4916-8084-f09553a5b7ac";

async function main() {
  try {
    const job = await jobQueue.getJob(jobId);

    if (!job) {
      console.log("BullMQ job not found");
      return;
    }

    console.log({
      id: job.id,
      name: job.name,
      state: await job.getState(),
      attemptsMade: job.attemptsMade,
      failedReason: job.failedReason,
    });

    console.log(
      "Waiting count:",
      await jobQueue.getWaitingCount(),
    );

    console.log(
      "Active count:",
      await jobQueue.getActiveCount(),
    );

    console.log(
      "Delayed count:",
      await jobQueue.getDelayedCount(),
    );

    console.log(
      "Failed count:",
      await jobQueue.getFailedCount(),
    );
  } catch (error) {
    console.error(error);
  } finally {
    await jobQueue.close();
    await disconnectRedis();
  }
}

await main();