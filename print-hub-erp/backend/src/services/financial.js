import db from '../lib/prisma.js';

export const day = value => new Date(new Date(value).getTime()+19800000).toISOString().slice(0,10);
const trend = (value,prev) => prev ? ((value-prev)*100/prev).toFixed(1)+'%' : '—';
export async function timeframes() {
    const today = Date.parse(day(new Date()));
    const index = value => (today-Date.parse(value))/86400000;
    const label=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
    const daily = Array.from({length:180},(_,i)=>({date:label.format(today-i*86400000),volume:0,completed:0,revenue:0,invested:0}));
    // Prisma timestamps are UTC. Order and payment calendar dates are already shop dates.
    const start=new Date(today-179*86400000);
    const since=new Date(start.getTime()-19800000);
    const buckets=await db.$queryRaw`
        SELECT d, sum(volume)::int volume, sum(completed)::int completed,
            sum(receipts) revenue, sum(cost) invested
        FROM (
            SELECT coalesce(nullif(print->>'dateOrdered',''), (("createdAt"+interval '330 minutes')::date)::text) d,
                count(*) volume, count(*) FILTER (WHERE status='COMPLETED') completed, 0 receipts, 0 cost
            FROM "Order" WHERE status <> 'CANCELLED' GROUP BY 1
            UNION ALL SELECT "paidOn"::text,0,0,sum(amount),0 FROM "Payment"
                WHERE "paidOn">=${start}::date GROUP BY 1
            UNION ALL SELECT (("createdAt"+interval '330 minutes')::date)::text,0,0,0,sum("unitPriceExact"*quantity)
                FROM "StockHistory" WHERE type='IN' AND "createdAt">=${since} GROUP BY 1
            UNION ALL SELECT ((date+interval '330 minutes')::date)::text,0,0,0,sum("totalExact")
                FROM "InkPurchase" WHERE date>=${since} GROUP BY 1
        ) entries GROUP BY d`;
    for(const row of buckets){
        const point=daily[index(row.d)];
        if(point)Object.assign(point,{volume:row.volume,completed:row.completed,
            revenue:row.revenue.times(100).toNumber(),invested:row.invested.times(100).toNumber()});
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
