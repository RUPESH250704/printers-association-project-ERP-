import prisma from '../lib/prisma.js';

export const productRepository = {
    create: async (data) => prisma.product.create({ data }),
    findById: async (id) => prisma.product.findUnique({ where: { id } }),
    findAll: async () => prisma.product.findMany(),
    update: async (id, data) => prisma.product.update({ where: { id }, data }),
    delete: async (id) => prisma.product.delete({ where: { id } }),
};
