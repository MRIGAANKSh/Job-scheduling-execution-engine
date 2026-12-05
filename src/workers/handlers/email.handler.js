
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
