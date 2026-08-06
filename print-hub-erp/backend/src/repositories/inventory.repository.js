import prisma from '../lib/prisma.js';

export const inventoryRepository = {
    findAll: async () => prisma.product.findMany({ select: { id: true, name: true, sku: true } }),
};
