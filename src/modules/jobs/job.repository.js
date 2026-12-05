import { prisma } from "../../config/database.js";

export const jobRepository = {
  create(data) {
    return prisma.job.create({
      data,
    });
  },

  findByIdempotencyKey(key) {
  return prisma.job.findUnique({
    where: {
      idempotencyKey: key,
    },
    include: {
      executions: {
        orderBy: {
          createdAt: "desc",
        },
      },
    },
  });
},

  findById(id) {
    return prisma.job.findUnique({
      where: { id },
      include: {
        executions: {
          orderBy: {
            createdAt: "desc",
          },
        },
      },
    });
  },

  findMany({ skip, take, status, name }) {
    const where = {
      ...(status && { status }),

      ...(name && {
        name: {
          contains: name,
          mode: "insensitive",
        },
      }),
    };

    return prisma.job.findMany({
      where,
      skip,
      take,
      orderBy: {
        createdAt: "desc",
      },
    });
  },

  count({ status, name }) {
    return prisma.job.count({
      where: {
        ...(status && { status }),

        ...(name && {
          name: {
            contains: name,
            mode: "insensitive",
          },
        }),
      },
    });
  },

 async cancelPendingJob(id) {
  return prisma.job.updateMany({
    where: {
      id,
      status: {
        in: ["PENDING", "QUEUED"],
      },
    },
    data: {
      status: "CANCELLED",
    },
  });
},
};