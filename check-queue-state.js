
import { jobQueue } from "./src/queues/job.queue.js";
import { redisConnection } from "./src/config/redis.js";

const id = "fd6a2712-ed06-46fd-a5d0-486f5c941605";

try {
  const job = await jobQueue.getJob(id);

  if (!job) {
    console.log("BullMQ job not found");
  } else {
    console.log("Queue Job Details:");
    console.log({
      id: job.id,
      state: await job.getState(),
      attemptsMade: job.attemptsMade,
      failedReason: job.failedReason,
    });
  }
} catch (error) {
  console.error("Queue inspection failed:", error);
} finally {
  await jobQueue.close();
  await redisConnection.quit();
}
