import { sortBy, pagination, paged } from '../utils/pagination.js';
import { ValidationError } from '../utils/errors.js';
import prisma from '../lib/prisma.js';

export const customerRepository = {
    create: async (data) => prisma.customer.create({ data }),
    findById: async (id) => prisma.customer.findUnique({ where: { id } }),
    async findAll(query={}){
        const where={isActive:true};
        if(query.search!==undefined){
            if(typeof query.search!=='string'||query.search.length>250)throw new ValidationError('Invalid search.');
            where.OR=['name','phone','company','email'].map(field=>({[field]:{contains:query.search,mode:'insensitive'}}));
        }
        const orderBy=sortBy(query,['createdAt','name','company'],'name','asc');
        if(query.page===undefined && query.limit===undefined)return prisma.customer.findMany({where,orderBy});
        const pg=pagination(query);
        const [rows,count]=await prisma.$transaction([
            prisma.customer.findMany({where,orderBy,take:pg.limit,skip:pg.skip}),prisma.customer.count({where})
        ]);
        return paged(rows,count,pg);
    },
    update: async (id, {version,...data}) => prisma.customer.update({ where: { id,isActive:true,...(version && {updatedAt:new Date(version)}) }, data }),
    delete: async (id,version) => prisma.customer.update({where:{id,isActive:true,...(version && {updatedAt:new Date(version)})},data:{isActive:false}}),
};
