import React,{useState,useEffect,useRef} from 'react';
import api,{session} from '../../services/api';
import './Settings.css';

const admin=()=>session.getSnapshot().user?.role==='ADMIN';
function Editor({kind,fields,rows,setRows}) {
    const [selected,select]=useState('');
    const [message,setMessage]=useState('');
    const [busy,setBusy]=useState(false);
    const submission=useRef(null);
    const current=rows.find(row=>String(row.id)===selected);
    async function save(event){
        event.preventDefault();
        if(busy)return;
        const form=event.currentTarget;
        const data=Object.fromEntries(new FormData(form));
        const path='/'+kind+(current?'/'+current.id:'');
        setBusy(true);
        try{
            const removing=event.nativeEvent.submitter.value==='remove';
            if(removing){
                if(!window.confirm('Remove '+current.name+'?'))return;
                await api.delete(path,{params:{version:current.updatedAt}});
                setRows(rows.filter(r=>r!==current));
                select('');
            }else{
                if(kind==='services'){
                    data.stock=Number(data.stock);
                    data.basePrice=Number(data.basePrice);
                    const {unit,swatch,type,gsm,surface,packSize,finish,spec}=data;
                    data.details={unit,swatch,type,gsm,surface,packSize,finish,spec};
                }
                if(kind==='services' && current) data.previousStock=current.stock;
                if(current)data.version=current.updatedAt;
                else {
                    if(kind==='customers' && rows.some(row=>fields.every(k=>
                        String(row[k]||'').trim().toLowerCase()===data[k].trim().toLowerCase())) &&
                        !window.confirm('An identical customer exists. Create a separate customer?'))return;
                    data.submissionId=submission.current ??= crypto.randomUUID();
                }
                const saved=current?await api.put(path,data):await api.post(path,data);
                submission.current=null;
                setRows([saved,...rows.filter(r=>r!==current)]);
                select(String(saved.id));
            }
            setMessage(removing?'Removed.':'Saved.');
        }catch(error){setMessage(error.message);}
        finally{setBusy(false);}
    }
    return <details className="set-card"><summary>Manage {kind}</summary>
        <select className="set-form-input set-form-select" value={selected} disabled={busy} onChange={e=>{select(e.target.value);setMessage('');}}>
            <option value="">Add new</option>{rows.map(r=><option key={r.id} value={r.id}>{r.name} {r.phone}</option>)}
        </select>
        <form key={selected} className="set-form" onSubmit={save}>
            {fields.map(field=><label key={field}>{field.replace(/([A-Z])/g,' $1')}
                <input className="set-form-input" name={field} required={['name','basePrice','stock'].includes(field)}
                    type={['basePrice','stock'].includes(field)?'number':field==='email'?'email':'text'}
                    min="0" step={field==='basePrice'?'0.01':'1'} defaultValue={current?.[field]??current?.details?.[field]??(field==='stock'?0:'')}/></label>)}
            {kind==='services' && <label>Category<select className="set-form-input set-form-select" name="category" defaultValue={current?.category||'Service'}>
                {[...new Set(['Service','Ink','Paper',current?.category].filter(Boolean))].map(c=><option key={c}>{c}</option>)}
            </select></label>}
            <button disabled={busy} className="set-btn-primary">Save</button>
            {current && (admin()||kind==='customers') && <button formNoValidate disabled={busy} value="remove">Remove</button>}
        </form><span role="status">{message}</span>
    </details>;
}
export function Products({rows,setRows}){
    return <Editor kind="services" rows={rows} setRows={setRows}
        fields={['name','basePrice','stock','description','unit','type','swatch','finish','spec','gsm','surface','packSize']}/>;
}
function legacyRows(){
    const rows=[];
    for(const [key,kind] of [['completed_orders','orders'],['orders','orders'],['stock_history','stock'],['ink_purchases','ink']]){
        try{
            for(const record of JSON.parse(localStorage.getItem('sabari_'+key)||'[]')){
                if(kind==='stock' && /^sh-10[1-6]$/.test(record.id)) continue;
                rows.push({kind,record});
            }
        }catch{rows.push({kind:key,record:null});}
    }
    return rows;
}
function Legacy(){
    const [records]=useState(legacyRows);
    const [results,setResults]=useState({});
    if(!records.length)return null;
    return <details className="set-card"><summary>Review older browser records</summary>
        <p>Import only genuine shop records. Browser copies stay here. Older attachments contain filenames only.</p>
        {records.map(({kind,record},i)=><div key={i}>
            {kind} {record?.cardTitle||record?.orderId} {record?.dateOrdered||record?.date} {record?.status}
            {record?<><details><summary>Details</summary><pre style={{whiteSpace:'pre-wrap'}}>{JSON.stringify(record,null,2)}</pre></details>
                <button disabled={['Saving','Imported'].includes(results[i])} onClick={async()=>{
                    const mark=msg=>setResults(old=>({...old,[i]:msg}));
                    mark('Saving');
                    try{await api.post('/legacy',{kind,record});mark('Imported');}
                    catch(error){mark(error.status===409?'Duplicate ID. Review the existing record.':error.message);}
                }}>Import</button>{results[i]}</>:' Could not read browser data.'}
        </div>)}
    </details>;
}
export default function Records(){
    const [shop,setShop]=useState();
    const [saving,setSaving]=useState(false);
    const [customers,setCustomers]=useState([]);
    const [message,setMessage]=useState('');
    useEffect(()=>{
        Promise.all([api.get('/settings/shop'),api.get('/customers')]).then(([data,rows])=>{
            setCustomers(rows);setShop(data.shop||{});
        }).catch(error=>setMessage(error.message));
    },[]);
    if(!shop)return <p role="status">{message||'Loading shop…'}</p>;
    return <>
        <Editor kind="customers" rows={customers} setRows={setCustomers} fields={['name','phone','email','company','address']}/>
        <details className="set-card"><summary>Shop settings</summary>
            <form className="set-form" onSubmit={async e=>{
                e.preventDefault();
                if(saving)return;
                setSaving(true);setMessage('');
                try{await api.put('/settings/shop',Object.fromEntries(new FormData(e.currentTarget)));setMessage('Shop settings saved.');}
                catch(error){setMessage(error.message);}
                finally{setSaving(false);}
            }}>
                {['name','phone','address'].map(key=><label key={key}>{key}<input className="set-form-input" readOnly={!admin()} name={key} required={key==='name'} defaultValue={shop[key]||''}/></label>)}
                {admin()&&<button className="set-btn-primary" disabled={saving}>Save shop</button>}
                <span role="status">{message}</span>
            </form>
        </details>
        {admin()&&<Legacy/>}
    </>;
}
