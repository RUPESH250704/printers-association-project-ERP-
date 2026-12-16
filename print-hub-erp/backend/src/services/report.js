import db from '../lib/prisma.js';
import { day } from './financial.js';
import { collected } from './ledger.js';
import { decimal } from './money.js';

export async function report({from,to}) {
    const within = date=>date>=from && date<=to;
    const range={gte:new Date(Date.parse(from)-19800000),lt:new Date(Date.parse(to)+86400000-19800000)};
    const [orders,payments,stock,ink]=await db.$transaction([
        db.order.findMany({where:{status:{not:'CANCELLED'}},select:{print:true,createdAt:true,total:true,orderNo:true,payments:{select:{amount:true,paidOn:true}},items:{select:{description:true,quantity:true,total:true}}}}),
        db.payment.findMany({select:{amount:true},where:{paidOn:{gte:new Date(from),lte:new Date(to)}}}),
        db.stockHistory.findMany({where:{type:'IN',createdAt:range},select:{createdAt:true,unitPrice:true,quantity:true}}),
        db.inkPurchase.findMany({where:{date:range},select:{date:true,total:true}})
    ],{isolationLevel:'RepeatableRead'});
    const totals={orders:0,sales:decimal(0),collections:decimal(0),outstanding:decimal(0),
        stock:decimal(0),ink:decimal(0),undated:decimal(0)};
    const products=new Map();
    function add(kind,name,quantity,value){
        const key=kind+' '+name;
        const line=products.get(key)||{kind,name,quantity:0,sales:decimal(0)};
        line.quantity+=quantity;
        line.sales=line.sales.plus(value);
        products.set(key,line);
    }
    for(const o of orders){
        if(!within(o.print?.dateOrdered||day(o.createdAt)))continue;
        totals.orders++;
        totals.sales=totals.sales.plus(o.total);
        totals.outstanding=totals.outstanding.plus(o.total.minus(collected(o)));
        for(const p of o.payments)if(!p.paidOn)totals.undated=totals.undated.plus(p.amount);
        if(o.print && !o.print.legacy)add('Wedding card',o.print.cardTitle,o.print.quantity,o.total);
        else if(o.items.length)for(const i of o.items)add('Service',i.description,i.quantity,i.total);
        else add('Other',o.orderNo,0,o.total);
    }
    for(const p of payments)totals.collections=totals.collections.plus(p.amount);
    // Ink receipts increment Service.stock directly. Never value those increments a second time.
    for(const s of stock)if(within(day(s.createdAt)))totals.stock=totals.stock.plus(s.unitPrice.times(s.quantity));
    for(const i of ink)if(within(day(i.date)))totals.ink=totals.ink.plus(i.total);
    totals.expenses=totals.stock.plus(totals.ink);
    return {from,to,totals,products:[...products.values()]};
}
