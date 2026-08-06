import prisma from '../lib/prisma.js';

export const supplierRepository = {
    create: async (data) => prisma.supplier.create({ data }),
    findById: async (id) => prisma.supplier.findUnique({ where: { id } }),
    findAll: async () => prisma.supplier.findMany(),
    update: async (id, data) => prisma.supplier.update({ where: { id }, data }),
    delete: async (id) => prisma.supplier.delete({ where: { id } }),
};
