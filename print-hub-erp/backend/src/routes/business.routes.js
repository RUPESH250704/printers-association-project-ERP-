import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import db from '../lib/prisma.js';
import { requireRole } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validation.middleware.js';
import { AppError } from '../utils/errors.js';
import { filePath } from '../services/private-files.js';
import { catalogImagePath } from '../services/upload.service.js';
import { amount, price as money, decimal, checked, customerSnapshot } from '../services/money.js';
import { timeframes, day } from '../services/financial.js';

const router = Router();
const admin = requireRole('ADMIN');
const handle = fn => (req,res,next) => fn(req).then(result => res.json(result)).catch(next);
const name = z.string().trim().min(1).max(250);
const qty = z.int().positive().max(10000000);
const invalid = () => { throw new AppError('Check record values.',400,'VALIDATION_ERROR'); };
const date = z.iso.date();
const stage = z.enum(['Designing','Printing','Packing','Ready','Paid & Complete']);
const print = z.object({
    cardId: z.union([z.int(),z.string()]).nullish(), cardTitle:name, quantity:qty, colorType:z.enum(['single','multi']),
    agreedPrice:money, advanceAmount:amount, dateOrdered:date, expectedDeliveryDate:date.or(z.literal('')).default(''),
    description:z.string().default(''), attachmentName:z.string().default(''),
    attachmentUrl:z.string().refine(path => path.startsWith('/api/upload/') && filePath(path.split('/').slice(4).join('/')) === path).nullish(),
    status:stage.default('Designing')
});
function orderData(input, completedAt = null) {
    const total = checked(decimal(input.agreedPrice).times(input.quantity));
    if (total.lt(input.advanceAmount) || input.expectedDeliveryDate && input.expectedDeliveryDate < input.dateOrdered) invalid();
    return { print:input, agreedPrice:input.agreedPrice, advanceAmount:input.advanceAmount, total, completedAt, notes:input.description,
        dueDate:input.expectedDeliveryDate ? new Date(input.expectedDeliveryDate) : null,
        status:completedAt ? 'COMPLETED' : input.status === 'Designing' ? 'PENDING' : 'IN_PROGRESS' };
}
function view(row) {
    const p = row.print || { cardTitle:row.items?.map(i=>i.description).join(', ') || row.orderNo,
        quantity:row.items?.reduce((n,i)=>n+i.quantity,0) || 0, advanceAmount:0, colorType:'single',
        dateOrdered:day(row.createdAt), description:row.notes, expectedDeliveryDate:row.dueDate?.toISOString().slice(0,10) };
    return { ...p, orderNo:row.orderNo, id:row.id, customerId:row.customerId, customer:row.customerSnapshot ?? row.customer, version:row.updatedAt, totalAmount:row.total,
        remainingAmount:row.status==='COMPLETED'?0:row.total.minus(p.advanceAmount),
        status:row.status==='COMPLETED'?'Paid & Complete':p.status || (row.status==='PENDING'?'Designing':'Printing'),
        completedAt:row.status==='COMPLETED'?row.completedAt || row.updatedAt:null, editable:!!row.print && !row.print.legacy };
}
const orders = () => db.order.findMany({where:{status:{not:'CANCELLED'}},include:{items:true,customer:true},orderBy:{createdAt:'desc'}});
router.get('/reference/orders',handle(async()=>({records:(await orders()).map(view),customers:await db.customer.findMany({where:{isActive:true}})})));
router.post('/print-orders',validate(z.object({print,customerId:qty.nullish(),submissionId:z.uuid()})),handle(({body})=>
    db.$transaction(async tx=>{
        if (!qty.safeParse(body.print.cardId).success || body.print.status !== 'Designing') invalid();
        const card=await tx.weddingCard.findUniqueOrThrow({where:{id:body.print.cardId,isActive:true}});
        const snapshot=await customerSnapshot(tx,body.customerId);
        return view(await tx.order.create({data:{orderNo:randomUUID(),submissionId:body.submissionId,
            customerId:body.customerId,customerSnapshot:snapshot,...orderData({...body.print,cardTitle:card.title})}}));
    },{isolationLevel:'Serializable'})));
const change=z.object({version:z.iso.datetime(),status:stage.optional(),complete:z.literal(true).optional(),
    print:print.optional(),customerId:qty.nullish()}).strict().refine(body=>
    [body.status,body.complete,body.print].filter(Boolean).length===1 && (body.customerId===undefined || body.print));
router.put('/print-orders/:id',validate(change),handle(({params,body})=>db.$transaction(async tx=>{
    const id=Number(params.id);
    const row=await tx.order.findUniqueOrThrow({where:{id},include:{items:true}});
    const current=view(row);
    // Staff can skip stages or return work for corrections. Only the explicit confirmation settles it.
    if (['COMPLETED','CANCELLED'].includes(row.status) || body.complete && current.status!=='Paid & Complete') invalid();
    const status=body.status || current.status;
    const completedAt=body.complete ? new Date() : null;
    const data={status:completedAt?'COMPLETED':status==='Designing'?'PENDING':'IN_PROGRESS',completedAt};
    if(body.print){
        if(!current.editable || body.print.cardId!==row.print.cardId) invalid();
        Object.assign(data,orderData({...body.print,cardTitle:row.print.cardTitle,status}));
        if(body.customerId!==undefined && body.customerId!==row.customerId){
            data.customerId=body.customerId;
            data.customerSnapshot=await customerSnapshot(tx,body.customerId);
        }
    } else if(row.print) data.print={...row.print,status};
    else {
        const {cardTitle,quantity,colorType,dateOrdered,description,expectedDeliveryDate}=current;
        data.print={cardTitle,quantity,colorType,dateOrdered,description,expectedDeliveryDate,advanceAmount:0,status,legacy:true};
    }
    data.updatedAt=new Date(Math.max(Date.now(),row.updatedAt.getTime()+1));
    return view(await tx.order.update({where:{id,updatedAt:new Date(body.version),status:row.status},data,include:{customer:true,items:true}}));
})));
router.get('/reference/wedding-cards',handle(async()=>({
    initialCards:(await db.weddingCard.findMany({where:{isActive:true},orderBy:{id:'desc'}})).map(c=>({
        ...c, imageUrl:catalogImagePath(c.imageUrl),price:c.priceFrom??0,category:c.category||'',description:c.description||''})),
    customers:await db.customer.findMany({where:{isActive:true},orderBy:{name:'asc'}})
})));
router.get('/reference/dashboard',handle(async()=>({timeframes:await timeframes()})));
router.get('/reference/services',handle(async()=>{
    const [services,history,purchases,rows]=await Promise.all([db.service.findMany({where:{isActive:true},orderBy:{id:'asc'}}),
        db.stockHistory.findMany({orderBy:{createdAt:'desc'}}),db.inkPurchase.findMany({orderBy:{date:'desc'}}),orders()]);
    const products=services.map(s=>({...s.details,updatedAt:s.updatedAt,details:s.details,description:s.description,stock:s.stock,id:s.id,name:s.name,category:s.category,desc:s.description??s.details?.desc,
        basePrice:s.basePrice??0,pricePerReam:s.basePrice??0,currentReams:s.stock,stockKg:s.stock}));
    return {inks:products.filter(s=>s.category==='Ink'),papers:products.filter(s=>s.category==='Paper'),
        services:products.filter(s=>!['Ink','Paper'].includes(s.category)),purchases,allOrders:rows.map(view),
        history:history.map(s=>({...s,cardTitle:s.itemName,category:s.category||'General',date:day(s.createdAt),
            totalValue:s.unitPrice.times(s.quantity).toNumber()*(s.type==='OUT'?-1:1)}))};
}));
const item=z.object({version:z.iso.datetime().optional(),id:z.union([qty,name]),name,unitPrice:money,quantity:qty,unit:z.string().optional(),type:z.string().optional(),swatch:z.string().optional()});
const purchase=z.object({orderId:name,items:z.array(item).min(1)});
function invoice(body) {
    const items=body.items.map(i=>({...i,lineTotal:checked(decimal(i.unitPrice).times(i.quantity)).toNumber()}));
    const subtotal=checked(items.reduce((n,i)=>n.plus(i.lineTotal),decimal(0)));
    const tax=subtotal.times('0.18').round(),shipping=subtotal.gt(2500)||subtotal.isZero()?0:150;
    return {orderId:body.orderId,items,subtotal,tax,shipping,total:checked(subtotal.plus(tax).plus(shipping))};
}
router.post('/ink-purchases',validate(purchase),handle(({body})=>db.$transaction(async tx=>{
    if(new Set(body.items.map(i=>i.id)).size!==body.items.length) invalid();
    const result=await tx.inkPurchase.create({data:invoice(body)});
    const updated=[];
    for(const i of [...result.items].sort((a,b)=>a.id-b.id)) {
        if(typeof i.id!=='number') invalid();
        updated.push(await tx.service.update({where:{id:i.id,...(i.version && {updatedAt:new Date(i.version)}),category:'Ink',isActive:true,stock:{lte:2147483647-i.quantity}},data:{stock:{increment:i.quantity},basePrice:i.unitPrice},
            select:{id:true,stock:true,updatedAt:true,basePrice:true}}));
    }
    return {...result,updated};
})));
router.get('/settings/shop',handle(async()=>({shop:await db.shop.findUnique({where:{id:1}})})));
router.put('/settings/shop',admin,validate(z.object({name,address:z.string(),phone:z.string()})),handle(({body})=>
    db.shop.upsert({where:{id:1},create:body,update:body})));
const legacy=z.discriminatedUnion('kind',[
    z.object({kind:z.literal('orders'),record:print.extend({id:name,createdAt:z.iso.datetime(),completedAt:z.iso.datetime().optional()})}),
    z.object({kind:z.literal('stock'),record:z.object({id:z.string().regex(/^sh-[0-9]{10,}$/),cardTitle:name,category:name,quantity:qty,unitPrice:money,date,notes:z.string().optional()})}),
    z.object({kind:z.literal('ink'),record:purchase.extend({date:z.iso.datetime()})})
]);
router.post('/legacy',admin,validate(legacy),handle(async({body:{kind,record:r}})=>{
    if(kind==='orders'){
        const {id,createdAt,completedAt,...p}=r;
        await db.order.create({data:{orderNo:'legacy-'+id,createdAt:new Date(createdAt),...orderData(p,completedAt?new Date(completedAt):null)}});
    } else if(kind==='stock'){
        const {id,cardTitle,date,...data}=r;
        await db.stockHistory.create({data:{...data,legacyId:id,itemName:cardTitle,type:'IN',createdAt:new Date(date)}});
    } else await db.inkPurchase.create({data:{...invoice(r),date:new Date(r.date)}});
    return {saved:true};
}));
export default router;
