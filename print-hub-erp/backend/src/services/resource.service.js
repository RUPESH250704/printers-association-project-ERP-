import { catalogImagePath,linkFile } from './upload.service.js';
import { activity } from './ledger.js';
import prisma from '../lib/prisma.js'; import { NotFoundError } from '../utils/errors.js'; import { sortBy, pagination, paged } from '../utils/pagination.js';
const models = { services: prisma.service, stockHistory: prisma.stockHistory, weddingCards: prisma.weddingCard };
const searchWhere = (kind, q) => { if (!q.search) return {}; if (kind === 'stockHistory') return { itemName: { contains: q.search, mode: 'insensitive' } }; const fields = kind === 'services' ? ['name', 'category'] : ['title', 'category']; return { OR: fields.map(field => ({ [field]: { contains: q.search, mode: 'insensitive' } })) }; };
async function saveCard({previousStock,version,...data},id,userId) {
    return prisma.$transaction(async tx=>{
        const before=id?await tx.weddingCard.findUniqueOrThrow({where:{id}}):null;
        if(id && previousStock!==undefined && before.stock!==previousStock) throw new NotFoundError('Stock version');
        const original=catalogImagePath(before?.imageUrl);
        if(data.thumbnailUrl && !data.imageUrl)throw new NotFoundError('Original image');
        if(data.imageUrl!==undefined && data.imageUrl!==original)data.thumbnailUrl??=null;
        await linkFile(tx,data.imageUrl,userId,original);
        await linkFile(tx,data.thumbnailUrl,userId,before?.thumbnailUrl);
        const card=id?await tx.weddingCard.update({where:{id,...(version && {updatedAt:new Date(version)}),...(data.isActive === undefined && {isActive:true}),stock:previousStock??before.stock},data}):await tx.weddingCard.create({data});
        const delta=card.stock-(before?.stock||0);
        if(delta) await tx.stockHistory.create({data:{cardId:card.id,itemName:card.title,category:card.category,
            type:delta>0?'IN':'OUT',quantity:Math.abs(delta),unitPrice:card.priceFrom??0,notes:id?'Card stock adjustment':'Initial card creation stock'}});
        await activity(tx,userId,id?'Card updated':'Card created',card.id);
        return card;
    });
}

export const resourceService = { list: async(kind,query) => { const pg=pagination(query), model=models[kind]; const where={...searchWhere(kind,query), ...(kind !== 'stockHistory' && {isActive:true}), ...(kind !== 'stockHistory' && query.active !== undefined ? {isActive:query.active==='true'}:{}), ...(query.category?{category:query.category}:{}), ...(kind==='stockHistory'&&query.type?{type:query.type}: {})}; const [data,total]=await Promise.all([model.findMany({where,skip:pg.skip,take:pg.limit,orderBy:sortBy(query,kind==='stockHistory'?['createdAt','itemName','quantity']:['createdAt','stock',kind==='services'?'name':'title'])}),model.count({where})]);return paged(data,total,pg); }, get: async(kind,id)=>{const data=await models[kind].findUnique({where:{id}});if(!data)throw new NotFoundError(kind);return data;},
    create:(kind,data,userId)=>{
        if(kind==='weddingCards')return saveCard(data,null,userId);
        const {previousStock,...record}=data;
        return prisma.$transaction(async tx=>{
            await linkFile(tx,record.imageUrl,userId);
            const row=await (kind==='services'?tx.service:tx.stockHistory).create({data:record});
            await activity(tx,userId,kind==='services'?'Service created':'Stock movement',row.id);
            return row;
        });
    },
    update:(kind,id,data,userId)=>{
        if(kind==='weddingCards')return saveCard(data,id,userId);
        const {previousStock,version,...record}=data;
        return prisma.$transaction(async tx=>{
            if(record.imageUrl){
                const before=await tx.service.findUniqueOrThrow({where:{id}});
                await linkFile(tx,record.imageUrl,userId,catalogImagePath(before.imageUrl));
            }
            const row=await tx.service.update({where:{id,isActive:true,...(version && {updatedAt:new Date(version)}),
                ...(previousStock!==undefined && {stock:previousStock})},data:record});
            await activity(tx,userId,'Service updated',id);
            return row;
        });
    },
    remove:(kind,id,version,userId)=>prisma.$transaction(async tx=>{
        const card=kind==='weddingCards';
        const row=await (card?tx.weddingCard:tx.service).update({where:{id,isActive:true,
            ...(version && {updatedAt:new Date(version)})},data:{isActive:false}});
        await activity(tx,userId,card?'Card archived':'Service archived',id);
        return row;
    })
};
