import db from '../lib/prisma.js';

export const day = value => new Date(new Date(value).getTime()+19800000).toISOString().slice(0,10);
const trend = (value,prev) => prev ? ((value-prev)*100/prev).toFixed(1)+'%' : '—';
export async function timeframes() {
    const today = Date.parse(day(new Date()));
    const index = value => (today-Date.parse(value))/86400000;
    const daily = Array.from({length:180},(_,i)=>({date:new Date(today-i*86400000).toLocaleDateString('en-US',
        {timeZone:'UTC',month:'short',day:'numeric'}),volume:0,completed:0,revenue:0,invested:0}));
    const [orders,stock,ink,payments]=await db.$transaction([
        db.order.findMany({where:{status:{not:'CANCELLED'}}}),
        db.stockHistory.findMany({where:{type:'IN'}}),db.inkPurchase.findMany(),db.payment.findMany({where:{paidOn:{not:null}}})
    ],{isolationLevel:'RepeatableRead'});
    for(const o of orders){
        const point=daily[index(o.print?.dateOrdered || day(o.createdAt))];
        if(point){point.volume++;if(o.status==='COMPLETED')point.completed++;}
    }
    for(const p of payments){
        const paid=daily[index(day(p.paidOn))];
        if(paid)paid.revenue+=p.amount.times(100).toNumber();
    }
    for(const s of [...stock,...ink]){
        const point=daily[index(day(s.date||s.createdAt))];
        if(point)point.invested+=(s.total??s.unitPrice.times(s.quantity)).times(100).toNumber();
    }
    return Object.fromEntries([7,30,60,90].map(n=>{
        const sum=(field,start=0)=>daily.slice(start,start+n).reduce((v,p)=>v+p[field],0);
        const revenue=sum('revenue'),orders=sum('volume'),completed=sum('completed');
        const points=[];
        for(const p of daily.slice(0,n).reverse()){
            if(!points.length || points.at(-1).count===Math.ceil(n/10))points.push({count:0,revenue:0,invested:0,volume:0});
            const b=points.at(-1);
            b.count++;b.date=p.date;b.volume+=p.volume;b.revenue+=p.revenue;b.invested+=p.invested;
        }
        for(const p of points){p.revenue/=100;p.invested/=100;}
        return [n+'d',{label:'Last '+n+' days',points,stats:{
            revenue:'₹'+(revenue/100).toLocaleString('en-IN'),revenueTrend:trend(revenue,sum('revenue',n)),revenuePositive:revenue>=sum('revenue',n),
            orders:orders.toLocaleString('en-IN'),ordersTrend:trend(orders,sum('volume',n)),ordersPositive:orders>=sum('volume',n),
            completed,remaining:orders-completed,rate:(orders?100*completed/orders:0).toFixed(1)+'%'
        }}];
    }));
}
