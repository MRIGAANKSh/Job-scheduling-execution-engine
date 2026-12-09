import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

try {
  console.log("Prisma Job model fields:");
  console.log(Object.keys(prisma.job.fields));

  console.log(
    "lockToken available:",
    Object.keys(prisma.job.fields).includes("lockToken"),
  );
} catch (error) {
  console.error(error);
} finally {
  await prisma.$disconnect();
}