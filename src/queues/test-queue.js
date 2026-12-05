
import { jobQueue } from "./job.queue.js";
import { disconnectRedis } from "../config/redis.js";

async function testQueue() {
  try {
    const job = await jobQueue.add("queue-connection-test", {
      message: "Redis and BullMQ are working!",
    });

    console.log("Queue test successful");
    console.log("Queue Job ID:", job.id);

    const waitingCount = await jobQueue.getWaitingCount();
    console.log("Waiting jobs:", waitingCount);
  } catch (error) {
    console.error("Queue test failed:", error);
    process.exitCode = 1;
  } finally {
    await jobQueue.close();
    await disconnectRedis();
  }
}

testQueue();
