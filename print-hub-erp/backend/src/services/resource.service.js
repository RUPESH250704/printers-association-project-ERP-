import prisma from '../lib/prisma.js'; import { NotFoundError } from '../utils/errors.js'; import { pagination, paged } from '../utils/pagination.js';
const models = { services: prisma.service, stockHistory: prisma.stockHistory, weddingCards: prisma.weddingCard };
const searchWhere = (kind, q) => { if (!q.search) return {}; if (kind === 'stockHistory') return { itemName: { contains: q.search, mode: 'insensitive' } }; const fields = kind === 'services' ? ['name', 'category'] : ['title', 'category']; return { OR: fields.map(field => ({ [field]: { contains: q.search, mode: 'insensitive' } })) }; };
async function saveCard({previousStock,version,...data},id) {
    return prisma.$transaction(async tx=>{
        const before=id?await tx.weddingCard.findUniqueOrThrow({where:{id}}):null;
        if(id && previousStock!==undefined && before.stock!==previousStock) throw new NotFoundError('Stock version');
        const card=id?await tx.weddingCard.update({where:{id,...(version && {updatedAt:new Date(version)}),...(data.isActive === undefined && {isActive:true}),stock:previousStock??before.stock},data}):await tx.weddingCard.create({data});
        const delta=card.stock-(before?.stock||0);
        if(delta) await tx.stockHistory.create({data:{cardId:card.id,itemName:card.title,category:card.category,
            type:delta>0?'IN':'OUT',quantity:Math.abs(delta),unitPrice:card.priceFrom??0,notes:id?'Card stock adjustment':'Initial card creation stock'}});
        return card;
    });
}

export const resourceService = { list: async(kind,query) => { const pg=pagination(query), model=models[kind]; const where={...searchWhere(kind,query), ...(kind !== 'stockHistory' && {isActive:true}), ...(kind !== 'stockHistory' && query.active !== undefined ? {isActive:query.active==='true'}:{}), ...(query.category?{category:query.category}:{}), ...(kind==='stockHistory'&&query.type?{type:query.type}: {})}; const [data,total]=await Promise.all([model.findMany({where,skip:pg.skip,take:pg.limit,orderBy:{createdAt:'desc'}}),model.count({where})]);return paged(data,total,pg); }, get: async(kind,id)=>{const data=await models[kind].findUnique({where:{id}});if(!data)throw new NotFoundError(kind);return data;}, create:(kind,data)=>{
    if(kind==='weddingCards')return saveCard(data);
    const {previousStock,...record}=data;
    return models[kind].create({data:record});
}, update:async(kind,id,data)=>{if(kind==="weddingCards")return saveCard(data,id);
    const {previousStock,version,...record}=data;
    return models[kind].update({where:{id,isActive:true,...(version && {updatedAt:new Date(version)}),...(previousStock!==undefined && {stock:previousStock})},data:record});}, remove:async(kind,id,version)=>{
        return models[kind].update({where:{id,isActive:true,...(version && {updatedAt:new Date(version)})},data:{isActive:false}});
    }
};
