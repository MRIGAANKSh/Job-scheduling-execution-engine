import { PrismaClient } from "@prisma/client";
import { logger } from "../utils/logger.js";

export const prisma = new PrismaClient({
  log:
    process.env.NODE_ENV === "development"
      ? ["warn", "error"]
      : ["error"],
});

export async function connectDatabase() {
  try {
    await prisma.$connect();

    logger.info("PostgreSQL connected successfully");
  } catch (error) {
    logger.error(
      { error },
      "Failed to connect to PostgreSQL",
    );

    throw error;
  }
}

export async function disconnectDatabase() {
  await prisma.$disconnect();

  logger.info("PostgreSQL disconnected");
}