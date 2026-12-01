import { AppError } from "../utils/app-error.js";

export const validate = (schemas) => (req, res, next) => {
  req.validated = {};

  for (const [key, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[key]);

    if (!result.success) {
      return next(
        new AppError(
          `Invalid ${key}`,
          400,
          "VALIDATION_ERROR",
        ),
      );
    }

    req.validated[key] = result.data;
  }

  next();
};