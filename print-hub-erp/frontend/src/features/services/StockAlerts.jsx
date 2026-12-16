import React,{useEffect,useState} from 'react';
import api,{session} from '../../services/api';
import '../orders/BusinessTools.css';

export default function StockAlerts({products,onSaved}){
    const [rows,setRows]=useState([]);
    const [notice,setNotice]=useState('Checking stock…');
    const [all,setAll]=useState(false);
    const [busy,setBusy]=useState(false);
    const admin=session.getSnapshot().user?.role==='ADMIN';
    const localChange=React.useRef(false);
    useEffect(()=>{
        if(localChange.current){localChange.current=false;return;}
        let active=true;
        api.get('/inventory-levels').then(data=>{if(active){setRows(data);setNotice('');}})
            .catch(error=>{if(active)setNotice(error.message);});
        return ()=>{active=false;};
    },[products]);
    async function save(e,row){
        e.preventDefault();
        if(busy)return;
        setBusy(true);
        const input=e.target.elements.minimumStock.value;
        try{
            const result=await api.put('/inventory-levels',{id:row.id,kind:row.kind,
                version:row.updatedAt,minimumStock:input===''?null:Number(input)});
            setRows(list=>list.map(x=>x===row?{...x,...result}:x));
            if(row.kind!=='Card'){localChange.current=true;onSaved(row,result);}
            setNotice('Minimum saved.');
        }catch(error){setNotice(error.message);}
        finally{setBusy(false);}
    }
    const alerts=rows.filter(x=>x.stock===0 || (x.minimumStock!=null && x.stock<=x.minimumStock));
    return <details className="biz-tools">
        <summary>Stock alerts ({alerts.length}) {notice}</summary>
        <div className="biz-panel">
            <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> Show all tracked items</label>
            {!alerts.length && !all && <p>No low stock alerts.</p>}
            {(all?rows:alerts).map(row=><form key={row.kind+row.id} onSubmit={e=>save(e,row)}>
                <strong>{row.name}</strong> · {row.kind} · {row.stock} available · {row.stock===0?'Out of stock':alerts.includes(row)?'Low stock':'In stock'}
                {admin?<><label>Minimum<input type="number" name="minimumStock" min="0" max="2147483647" defaultValue={row.minimumStock??''}/></label>
                    <button disabled={busy}>Save minimum</button></>:<span> · Minimum {row.minimumStock??'unset'}</span>}
            </form>)}
        </div>
    </details>;
}
