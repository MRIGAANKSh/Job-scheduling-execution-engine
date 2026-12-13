import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

try {
  console.log("Outbox model available:", Boolean(prisma.outboxEvent));
  console.log("Outbox fields:", Object.keys(prisma.outboxEvent.fields));
} catch (error) {
  console.error(error);
} finally {
  await prisma.$disconnect();
}