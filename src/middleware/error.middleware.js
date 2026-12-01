import { AppError } from "../utils/app-error.js";
import { logger } from "../utils/logger.js";

export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || 500;
  let code = err.code || "INTERNAL_ERROR";
  let message = err.message || "Something went wrong";

  // Prisma database errors
  if (err.code === "P2025") {
    statusCode = 404;
    code = "RECORD_NOT_FOUND";
    message = "Requested database record was not found";
  }

  if (err.code === "P2002") {
    statusCode = 409;
    code = "DUPLICATE_RECORD";
    message = "A record with this value already exists";
  }

  const isOperational = err instanceof AppError;

  if (!isOperational && statusCode === 500) {
    message = "Internal server error";
  }

  req.log?.error(
    {
      err,
      statusCode,
      code,
    },
    "Request failed",
  );

  if (!req.log) {
    logger.error({ err, statusCode, code }, "Request failed");
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
    },
  });
};