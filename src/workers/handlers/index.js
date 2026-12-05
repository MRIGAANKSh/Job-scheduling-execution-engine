
import { sendWelcomeEmail } from "./email.handler.js";

export const jobHandlers = Object.freeze({
  "send-welcome-email": sendWelcomeEmail,
});
