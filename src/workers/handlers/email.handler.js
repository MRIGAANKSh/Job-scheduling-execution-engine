
import { logger } from "../../utils/logger.js";

export async function sendWelcomeEmail(payload) {
  const { userId, email } = payload;

  if (!userId || !email) {
    throw new Error("userId and email are required");
  }

  // Simulate an email operation for now.
  // Later, this can call a real email provider.
  logger.info(
    { userId, email },
    "Simulating welcome email delivery",
  );

  await new Promise((resolve) => setTimeout(resolve, 2000));

  return {
    success: true,
    message: "Welcome email processed",
    userId,
    email,
  };
}
export async function longRunningTest(payload, { signal } = {}) {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, 45000);

    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new Error("Handler aborted"));
      },
      { once: true },
    );
  });

  return { success: true, message: "Long job completed" };
}