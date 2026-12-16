import { z } from 'zod';
import { decimal, amount } from './money.js';
import { AppError } from '../utils/errors.js';
import { day } from './financial.js';

export function activity(tx, employeeId, action, id) {
    return tx.activity.create({data:{employeeId, action, recordId:String(id)}});
}
export const orderInclude={items:true,customer:true,payments:{orderBy:{id:'asc'}},invoice:{select:{id:true}}};
export const collected = row => row.payments.reduce((sum,p)=>sum.plus(p.amount),decimal(0));
export const method=z.enum(['Cash','UPI','Card','Bank transfer']);
export const receipt=z.object({
    submissionId:z.uuid(),amount:amount.refine(n=>n>0),method,
    paidOn:z.iso.date().refine(d=>d<=day(new Date())),
    reference:z.string().trim().max(100).optional(),notes:z.string().trim().max(500).optional()
}).strict();
export function guard(ok,code='PAYMENT_CONFLICT') {
    if(!ok) throw new AppError('Check the order balance and refresh.',409,code);
}
export function versionAfter(row) {
    return new Date(Math.max(Date.now(),row.updatedAt.getTime()+1));
}
export async function locked(tx,id) {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id=${id} FOR UPDATE`;
    return tx.order.findUniqueOrThrow({where:{id},include:orderInclude});
}
export async function postPayment(tx,userId,row,input) {
    guard(row.status!=='CANCELLED' && collected(row).plus(input.amount).lte(row.total));
    const payment=await tx.payment.create({data:{...input,orderId:row.id,paidOn:input.paidOn?new Date(input.paidOn):null}});
    await activity(tx,userId,input.advance?'Advance recorded':'Payment recorded',payment.id);
}
export async function recordOrder(tx,userId,data,advanceMethod,legacy=false) {
    const row=await tx.order.create({data,include:orderInclude});
    await activity(tx,userId,'Order created',row.id);
    if(row.advanceAmount?.gt(0)){
        await postPayment(tx,userId,row,{submissionId:'advance-'+row.id,amount:row.advanceAmount,advance:true,
            method:advanceMethod,paidOn:legacy?null:day(new Date())});
        return tx.order.findUniqueOrThrow({where:{id:row.id},include:orderInclude});
    }
    return row;
}
export async function reverse(tx,userId,row,id,notes) {
    const original=row.payments.find(p=>p.id===id);
    guard(original && !original.reversalOf && !row.payments.some(p=>p.reversalOf===id));
    const reversal=await tx.payment.create({data:{orderId:row.id,submissionId:'reverse-'+id,reversalOf:id,
        advance:original.advance,amount:original.amount.negated(),method:original.method,notes,
        paidOn:original.paidOn?new Date(day(new Date())):null}});
    await activity(tx,userId,'Payment reversed',reversal.id);
    return original;
}
