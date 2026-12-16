import { activity, collected, guard, locked, recordOrder } from './ledger.js';
import { checked, decimal, customerSnapshot } from './money.js';
import prisma from '../lib/prisma.js'; import { orderRepository } from '../repositories/order.repository.js'; import { AppError, NotFoundError } from '../utils/errors.js'; import { sortBy, pagination,paged } from '../utils/pagination.js';
const historical = row => row.customerSnapshot ? {...row,customer:row.customerSnapshot} : row;
const itemData=(items=[])=>items.map(({description,quantity,unitPrice})=>({description,quantity,unitPrice,total:checked(decimal(unitPrice).times(quantity))}));
const total=(items)=>checked(itemData(items).reduce((sum,x)=>sum.plus(x.total),decimal(0)));
export const orderService={createOrder:async(data,userId)=>{const {items=[],...order}=data;return prisma.$transaction(async tx=>{
    if(order.status==='COMPLETED')order.completedAt=new Date();
    const snapshot=await customerSnapshot(tx,order.customerId);
    guard(!order.completedAt || total(items).isZero(),'PAYMENT_REQUIRED');
    return recordOrder(tx,userId,{...order,customerSnapshot:snapshot,total:total(items),items:{create:itemData(items)}});
});},getOrderById:async(id)=>{const order=await orderRepository.findById(id);if(!order)throw new NotFoundError('Order');return historical(order);},getAllOrders:async(query={})=>{const pg=pagination(query);const where={...(query.status?{status:query.status}:{}),...(query.customerId?{customerId:Number(query.customerId)}:{}),...(query.from||query.to?{createdAt:{...(query.from?{gte:new Date(query.from)}:{}),...(query.to?{lte:new Date(query.to)}:{})}}:{}),...(query.search?{OR:[{orderNo:{contains:query.search,mode:'insensitive'}},{customer:{is:{name:{contains:query.search,mode:'insensitive'}}}}]}:{})};const[data,count]=await Promise.all([orderRepository.findMany({where,skip:pg.skip,take:pg.limit,orderBy:sortBy(query,['createdAt','status','total','orderNo'])}),orderRepository.count(where)]);return paged(data.map(historical),count,pg);},updateOrder:async(id,data,userId)=>{
    const current=await orderService.getOrderById(id);
    if (['COMPLETED','CANCELLED'].includes(current.status) || data.orderNo && data.orderNo!==current.orderNo || data.status==='CANCELLED')
        throw new AppError('Order is closed, or this change is not allowed.',409,'CONFLICT');
    if(current.print && !current.print.legacy)
        throw new AppError('Use the print order workflow.',409,'CONFLICT');
    if(data.status==='COMPLETED' && current.status!=='COMPLETED') data.completedAt=new Date();
    if(data.status && data.status!=='COMPLETED') data.completedAt=null;
    if(current.print?.legacy && data.status) data.print={...current.print,status:data.status==='PENDING'?'Designing':'Printing'};
    const {items,version,...order}=data;
    return orderRepository.transaction(async tx=>{
        const row=await locked(tx,id);
        const paid=collected(row);
        const revised=items===undefined?row.total:total(items);
        guard(revised.gte(paid));
        if(order.status==='COMPLETED'){
            guard(revised.eq(paid),'PAYMENT_REQUIRED');
            await activity(tx,userId,'Order completed',id);
        }
        if(order.customerId!==undefined && order.customerId!==current.customerId)
            order.customerSnapshot=await customerSnapshot(tx,order.customerId);
        if(items!==undefined){
            await tx.orderItem.deleteMany({where:{orderId:id}});
            order.items={create:itemData(items)};
            order.total=total(items);
        }
        return historical(await tx.order.update({where:{id,status:current.status,updatedAt:version?new Date(version):current.updatedAt},
            data:order,include:{customer:true,items:true}}));
    });
},deleteOrder:async(id,version,userId)=>prisma.$transaction(async tx=>{
    const row=await tx.order.update({where:{id,status:{in:['PENDING','IN_PROGRESS']},...(version && {updatedAt:new Date(version)})},
        data:{status:'CANCELLED'}});
    await activity(tx,userId,'Order cancelled',id);
    return row;
})};
