import prisma from '../lib/prisma.js';

export const orderRepository = {
    create: async (data) => prisma.order.create({ data }),
    findById: async (id) => prisma.order.findUnique({ where: { id } }),
    findAll: async () => prisma.order.findMany(),
    update: async (id, data) => prisma.order.update({ where: { id }, data }),
    delete: async (id) => prisma.order.delete({ where: { id } }),
};
