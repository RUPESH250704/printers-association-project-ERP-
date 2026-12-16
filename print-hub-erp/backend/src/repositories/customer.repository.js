import prisma from '../lib/prisma.js';

export const customerRepository = {
    create: async (data) => prisma.customer.create({ data }),
    findById: async (id) => prisma.customer.findUnique({ where: { id } }),
    findAll: async () => prisma.customer.findMany({where:{isActive:true}}),
    update: async (id, {version,...data}) => prisma.customer.update({ where: { id,isActive:true,...(version && {updatedAt:new Date(version)}) }, data }),
    delete: async (id,version) => prisma.customer.update({where:{id,isActive:true,...(version && {updatedAt:new Date(version)})},data:{isActive:false}}),
};
