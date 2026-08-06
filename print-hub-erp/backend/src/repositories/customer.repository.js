import prisma from '../lib/prisma.js';

export const customerRepository = {
    create: async (data) => prisma.customer.create({ data }),
    findById: async (id) => prisma.customer.findUnique({ where: { id } }),
    findAll: async () => prisma.customer.findMany(),
    update: async (id, data) => prisma.customer.update({ where: { id }, data }),
    delete: async (id) => prisma.customer.delete({ where: { id } }),
};
