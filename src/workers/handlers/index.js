
import { sendWelcomeEmail } from "./email.handler.js";
import { alwaysFail } from "./failure.handler.js";

export const jobHandlers = Object.freeze({
  "send-welcome-email": sendWelcomeEmail,
  "always-fail": alwaysFail,
});
