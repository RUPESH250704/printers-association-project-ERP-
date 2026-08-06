import prisma from '../lib/prisma.js';

export const reportService = {
    getSalesSummary: async () => {
        const orders = await prisma.order.findMany();
        const totalRevenue = orders.reduce((sum, order) => sum + order.total, 0);
        return {
            totalOrders: orders.length,
            totalRevenue,
        };
    },
};
