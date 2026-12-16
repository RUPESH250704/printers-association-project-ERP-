import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import api,{session} from '../../services/api';
import './BusinessTools.css';

const admin=()=>session.getSnapshot().user?.role==='ADMIN';
const money=n=>'₹'+Number(n).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const total=(rows,key)=>rows.reduce((sum,row)=>sum+Math.round(row[key]*100),0)/100;
const methods=['Cash','UPI','Card','Bank transfer'];
const localTime=date=>new Date(date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const number=id=>'INV-'+String(id).padStart(6,'0');

function Document({close,children}){
    const ref=useRef(null);
    useEffect(()=>{
        const el=ref.current;
        el.showModal();
        return ()=>el.close();
    },[]);
    return createPortal(<dialog className="biz-document" ref={ref} onCancel={close}>
        <div className="biz-actions"><button onClick={()=>window.print()}>Print / Save PDF</button>
            <button onClick={close}>Close</button></div>
        {children}
    </dialog>,document.body);
}
function Invoice({invoice,close}){
    const s=invoice.snapshot;
    return <Document close={close}>
        <h1>{s.shop.name}</h1><p>{s.shop.address} {s.shop.phone}</p>
        <h2>Invoice {number(invoice.id)}</h2>
        <p>Issued {localTime(invoice.createdAt)} · Order {s.orderNo} · {s.date}</p>
        <h3>{s.customer?.name||'Walk-in'}</h3>
        <p>{[s.customer?.company,s.customer?.address,s.customer?.phone,s.customer?.email].filter(Boolean).join(' · ')}</p>
        <p>{s.description}</p>
        <p>{s.colorType && (s.colorType==='single'?'Single colour':'Multi colour')} {s.delivery && ' · Delivery '+s.delivery}</p>
        <table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
            <tbody>{s.lines.map((line,i)=><tr key={i}><td>{line.description}</td><td>{line.quantity}</td>
                <td>{money(line.unitPrice)}</td><td>{money(line.total)}</td></tr>)}</tbody></table>
        <h3>Total {money(s.total)}</h3><p>Received at issue {money(s.collected)}</p>
        <strong>Balance at issue {money(s.remaining)}</strong>
    </Document>;
}
export function FinalPayment({order,today,busy,save}){
    const [method,setMethod]=useState('');
    const [submissionId]=useState(()=>crypto.randomUUID());
    return <div className="biz-actions">
        {order.remainingAmount>0 && <select aria-label="Final payment method" value={method} onChange={e=>setMethod(e.target.value)}>
            <option value="">Payment method</option>{methods.map(m=><option key={m}>{m}</option>)}</select>}
        <button className="ord-btn-confirm" disabled={busy || (order.remainingAmount>0 && !method)}
            onClick={()=>save(order,{complete:true,...(order.remainingAmount>0 && {payment:{
                method,amount:order.remainingAmount,paidOn:today,submissionId}})})}>
            {order.remainingAmount>0?'Record '+money(order.remainingAmount)+' & complete':'Confirm'}
        </button>
    </div>;
}
export function OrderActions({order,update,today}){
    const [busy,setBusy]=useState(false);
    const [invoice,setInvoice]=useState(null);
    const [message,setMessage]=useState('');
    const [show,setShow]=useState(false);
    const key=useRef(null);
    async function send(path,data){
        if(busy)return;
        setBusy(true);setMessage('');
        try{
            const result=await api.post('/print-orders/'+order.id+'/'+path,data);
            if(path==='invoice'){
                setInvoice(result);
                update({...order,invoiceId:result.id});
            }else{
                update(result);
                setMessage(path==='payments'?'Payment recorded.':'Payment reversed.');
                key.current=null;
                setShow(false);
            }
        }catch(error){setMessage(error.message);}
        finally{setBusy(false);}
    }
    return <div className="biz-actions">
        <p>Total {money(order.totalAmount)} · Collected {money(order.collected)} · Due {money(order.remainingAmount)}</p>
        {(!order.cancelled || order.invoiceId) && <button disabled={busy} onClick={()=>send('invoice',{})}>{order.invoiceId?'View invoice':'Generate invoice'}</button>}
        {!order.cancelled && order.remainingAmount>0 && <button disabled={busy} onClick={()=>setShow(!show)}>{show?'Close payment':'Record payment'}</button>}
        {show && <form key={order.version} onSubmit={e=>{
            e.preventDefault();
            const payment=Object.fromEntries(new FormData(e.currentTarget));
            payment.amount=Number(payment.amount);
            payment.submissionId=key.current??=crypto.randomUUID();
            send('payments',{version:order.version,payment});
        }}>
            <label>Amount<input name="amount" type="number" step="0.01" min="0.01" max={order.remainingAmount} required/></label>
            <label>Payment date<input name="paidOn" type="date" defaultValue={today} max={today} required/></label>
            <label>Method<select name="method" required><option value="">Choose</option>{methods.map(m=><option key={m}>{m}</option>)}</select></label>
            <label>Reference<input name="reference" maxLength={100}/></label>
            <label>Notes<input name="notes" maxLength={500}/></label>
            <button disabled={busy}>Save payment</button>
        </form>}
        {order.payments.map(p=><p key={p.id}>#{p.id} {p.paidOn?.slice(0,10)||'Date unknown'} · {p.reversalOf?'Reversal of #'+p.reversalOf:p.advance?'Advance':'Receipt'} · {p.method||'Method unknown'} · {money(p.amount)} {p.reference} {p.notes}
            {admin() && !p.reversalOf && !order.payments.some(x=>x.reversalOf===p.id) &&
                <button disabled={busy} onClick={()=>{
                    const notes=window.prompt('Reverse '+money(p.amount)+'? Enter the reason.');
                    if(notes?.trim())send('reversals',{paymentId:p.id,notes:notes.trim(),version:order.version});
                }}>Reverse</button>}
        </p>)}
        {message && <p role="status">{message}</p>}
        {invoice && <Invoice invoice={invoice} close={()=>setInvoice(null)}/>}
    </div>;
}

function range(today,period){
    const d=new Date(today);
    if(period==='Weekly')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    if(period==='Monthly')d.setUTCDate(1);
    return {from:d.toISOString().slice(0,10),to:today};
}
const labels={orders:'Orders',sales:'Sales',collections:'Net collections',outstanding:'Still due on these orders',
    stock:'Stock entries',ink:'Ink purchases',expenses:'Recorded expenses',undated:'Undated receipts on these orders'};
function reportRows(r){
    return [['From',r.from,'To',r.to],...Object.entries(labels).map(([k,v])=>[v,r.totals[k]]),
        ['Category','Item','Quantity','Sales'],...r.products.map(p=>[p.kind,p.name,p.quantity,p.sales])];
}
function exportCsv(r){
    const csv=reportRows(r).map(row=>row.map(value=>{
        const safe=typeof value==='string' && /^[\s\p{Cc}\p{Cf}]*[=+@＝＋＠－-]/u.test(value)?"'"+value:String(value);
        return '"'+safe.replaceAll('"','""')+'"';
    }).join(',')).join('\r\n');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
    a.download='sales-'+r.from+'-'+r.to+'.csv';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function Reports({today}){
    const [dates,setDates]=useState(range(today,'Daily'));
    const [period,setPeriod]=useState('Daily');
    const [result,setResult]=useState();
    const [message,setMessage]=useState('');
    const [print,setPrint]=useState(false);
    useEffect(()=>{
        setResult(null);
        if(!dates.from||!dates.to||dates.from>dates.to){setMessage('Choose a valid date range.');return;}
        let active=true;
        const controller=new AbortController();
        setMessage('Loading…');
        api.get('/reports',{params:dates,signal:controller.signal}).then(r=>{if(active){setResult(r);setMessage('');}})
            .catch(e=>{if(active)setMessage(e.message);});
        return ()=>{active=false;controller.abort();};
    },[dates]);
    const summary=result && <><h2>Business report · {result.from} – {result.to}</h2>
        <p>Sales use order dates. Net collections use dated receipts less reversals.</p>
        <dl>{Object.entries(labels).map(([k,v])=><div key={k}><dt>{v}</dt><dd>{k==='orders'?result.totals[k]:money(result.totals[k])}</dd></div>)}</dl>
        <table><thead><tr><th>Category</th><th>Item</th><th>Qty</th><th>Sales</th></tr></thead>
            <tbody>{result.products.map((p,i)=><tr key={i}><td>{p.kind}</td><td>{p.name}</td><td>{p.quantity}</td><td>{money(p.sales)}</td></tr>)}</tbody></table>
    </>;
    return <><select aria-label="Report period" value={period} onChange={e=>{
        setPeriod(e.target.value);if(e.target.value!=='Custom')setDates(range(today,e.target.value));
    }}>{['Daily','Weekly','Monthly','Custom'].map(x=><option key={x}>{x}</option>)}</select>
        {period==='Custom' && ['from','to'].map(k=><label key={k}>{k}<input type="date" value={dates[k]} onChange={e=>setDates({...dates,[k]:e.target.value})}/></label>)}
        <p role="status">{message}</p>{summary}
        {result && <><button onClick={()=>setPrint(true)}>Print report</button><button onClick={()=>exportCsv(result)}>Export CSV</button></>}
        {print && <Document close={()=>setPrint(false)}>{summary}</Document>}
    </>;
}

function Archive({tool}){
    const [list,setList]=useState([]);
    const [message,setMessage]=useState('');
    const [invoice,setInvoice]=useState(null);
    async function load(before){
        setMessage('Loading…');
        try{
            const data=await api.get('/'+tool.toLowerCase(),{params:{before}});
            setList(prev=>before?[...prev,...data]:data);
            setMessage(data.length?'':'No more records.');
        }catch(e){setMessage(e.message);}
    }
    useEffect(()=>{load();},[]);
    return <>{list.map(row=>tool==='Invoices'?
        <button key={row.id} onClick={()=>setInvoice(row)}>{number(row.id)} · {row.snapshot.customer?.name||'Walk-in'} · {money(row.snapshot.total)}</button>
        :<p key={row.id}>{localTime(row.createdAt)} · {row.employee.name||'Staff'} #{row.employeeId} · {row.action} #{row.recordId}</p>)}
        {list.length>=100 && !message && <button onClick={()=>load(list.at(-1).id)}>{tool==='Activity'?'Older activity':'Older invoices'}</button>}
        <p role="status">{message}</p>{invoice && <Invoice invoice={invoice} close={()=>setInvoice(null)}/>}</>;
}
function due(row,today){
    if(row.completedAt||row.cancelled)return '';
    if(!row.expectedDeliveryDate)return 'Unscheduled';
    return row.expectedDeliveryDate<today?'Overdue':row.expectedDeliveryDate===today?'Due today':'Upcoming';
}
function Browse({rows,customers,tool,today,update}){
    const [query,setQuery]=useState('');
    const [filter,setFilter]=useState('');
    const [customer,setCustomer]=useState('');
    const delivery=tool==='Deliveries';
    const matches=values=>values.join(' ').toLowerCase().includes(query.trim().toLowerCase());
    const byCustomer=tool==='Customers';
    const shown=rows.filter(o=>byCustomer?String(o.customerId)===customer:
        !o.cancelled && (
        (delivery?!!due(o,today):o.remainingAmount>0) && (!filter||filter===(delivery?due(o,today):o.status)) &&
        matches([o.orderNo,o.customer?.name,o.customer?.phone,o.cardTitle])));
    if(delivery)shown.sort((a,b)=>(a.expectedDeliveryDate||'9999').localeCompare(b.expectedDeliveryDate||'9999'));
    const contacts=new Map(customers.map(c=>[c.id,c]));
    for(const row of rows)if(row.customerId && row.customer && !contacts.has(row.customerId))
        contacts.set(row.customerId,{...row.customer,name:row.customer.name+' (archived)'});
    const contact=contacts.get(Number(customer));
    return <>
        <input type="search" aria-label="Search records" placeholder={byCustomer?'Name, company, email or phone':'Order, customer or design'}
            value={query} onChange={e=>{setQuery(e.target.value);setCustomer('');}}/>
        {byCustomer?<select aria-label="Customer history" value={customer} onChange={e=>setCustomer(e.target.value)}>
            <option value="">Choose customer</option>
            <option value="null">Walk-in orders</option>
            {[...contacts.values()].filter(c=>matches([c.name,c.company,c.email,c.phone])).map(c=><option key={c.id} value={c.id}>{c.name} · {c.phone} #{c.id}</option>)}
        </select>:<select aria-label="Filter records" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="">All</option>{(delivery?['Overdue','Due today','Upcoming','Unscheduled']:[...new Set(rows.filter(o=>!o.cancelled && o.remainingAmount>0).map(o=>o.status))]).map(x=><option key={x}>{x}</option>)}
        </select>}
        {contact && <p>{[contact.name,contact.company,contact.email,contact.phone,contact.address].filter(Boolean).join(' · ')}</p>}
        <p>{shown.length} orders · Collected {money(total(shown,'collected'))} · Outstanding {money(total(shown,'remainingAmount'))}</p>
        {shown.map(o=><details key={o.id}><summary>{o.cardTitle} · {o.customer?.name||'Walk-in'} · {o.completedAt && o.remainingAmount?'Completed · balance due':o.status} · {o.expectedDeliveryDate} {due(o,today)} · {money(o.remainingAmount)} due</summary>
            <p>{o.orderNo} · {o.dateOrdered} · {o.quantity} units</p><OrderActions order={o} update={update} today={today}/></details>)}
    </>;
}
export function BusinessTools(props){
    const {tool,setTool}=props;
    return <section className="biz-tools">
        {['Outstanding','Deliveries','Customers','Invoices','Reports',...(admin()?['Activity']:[])].map(x=>
            <button aria-pressed={tool===x} key={x} onClick={()=>setTool(tool===x?'':x)}>{x}</button>)}
        {tool && <div className="biz-panel" key={tool}>{tool==='Reports'?<Reports today={props.today}/>:
            ['Invoices','Activity'].includes(tool)?<Archive tool={tool}/>:<Browse {...props}/>}</div>}
    </section>;
}
