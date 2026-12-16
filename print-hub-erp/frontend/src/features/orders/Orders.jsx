import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import WeddingCeremonyScene from '../wedding-cards/WeddingCeremonyScene';
import api, { session } from '../../services/api';
import { changeOrder, privateFile, upload } from './ordersStore';
import './Orders.css';
import { BusinessTools, OrderActions, FinalPayment } from './BusinessTools';

const STATUS_OPTIONS = ['Designing', 'Printing', 'Packing', 'Ready', 'Paid & Complete'];

function OrderDetails({label,number,children}){
    const [opened,setOpened]=useState(false);
    return <details onToggle={e=>{if(e.currentTarget.open)setOpened(true);}}>
        <summary>{label}</summary><p>{number}</p>{opened && children()}
    </details>;
}

export default function Orders({records,customers:initialCustomers,today,summary:initialSummary}) {
    const navigate = useNavigate();

    const [activeView, setActiveView] = useState('active'); // 'active' | 'completed'
    const [rows,setRows]=useState(records);
    const [customers,setCustomers]=useState(initialCustomers);
    const [summary,setSummary]=useState(initialSummary);
    const [pendingView,setPendingView]=useState(null);
    const loading=pendingView!==null;
    const [tool,setTool]=useState('');
    const orders=rows.filter(o=>!o.completedAt && !o.cancelled);
    function updateRow(next){
        const old=rows.find(row=>row.id===next.id);
        if(old && summary){
            const active=o=>Number(!o.completedAt && !o.cancelled);
            const advance=o=>active(o)*(o.advanceAmount||0);
            const change=(value,before,after)=>(Math.round(value*100)-Math.round(before*100)+Math.round(after*100))/100;
            setSummary(prev=>prev && ({...prev,active:prev.active+active(next)-active(old),
                completed:prev.completed+Number(!!next.completedAt)-Number(!!old.completedAt),
                advances:change(prev.advances,advance(old),advance(next)),
                outstanding:change(prev.outstanding,old.remainingAmount,next.remainingAmount)}));
        }
        setRows(prev=>prev.map(row=>row.id===next.id?next:row));
    }
    async function navigateOrders(view,page=1,nextTool=''){
        if(loading||busy)return;
        if(!tool && !nextTool && view===activeView && page===summary?.page)return;
        const browse=['Customers','Deliveries','Outstanding'].includes(nextTool);
        if(nextTool && (!browse || !summary)){setTool(nextTool);return;}
        setPendingView(view);
        try{
            const data=await api.get('/reference/orders',{params:browse?{}:{view,page,limit:50}});
            setRows(data.records);
            setCustomers(data.customers);
            setSummary(data.summary);
            setActiveView(view);
            setTool(nextTool);
        }catch(error){showToast(error.message);}
        finally{setPendingView(null);}
    }
    const completedOrders=rows.filter(o=>o.completedAt);
    const [busy,setBusy]=useState(false);
    const [toastMessage, setToastMessage] = useState('');

    const [profileOpen, setProfileOpen] = useState(false);
    const profileRef = useRef(null);

    const showToast = (msg) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(''), 3500);
    };

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (profileRef.current && !profileRef.current.contains(e.target)) {
                setProfileOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    async function save(order,changes,file) {
        if(busy||loading)return;
        setBusy(true);
        try{
            if(file?.size) Object.assign(changes.print,{attachmentUrl:await upload(file),attachmentName:file.name});
            const updated=await changeOrder(order,changes);
            updateRow(updated);
            showToast(changes.complete?'Order moved to Completed Orders.':'Order updated.');
        }catch(error){showToast(error.status===404?'Order changed. Reload and try again.':error.message);}
        finally{setBusy(false);}
    }
    async function cancel(order){
        if(busy || loading || !window.confirm('Cancel order for '+order.cardTitle+'?'))return;
        setBusy(true);
        try {
            await api.delete('/orders/'+order.id+'?version='+encodeURIComponent(order.version));
            updateRow({...order,cancelled:true,status:'Cancelled',remainingAmount:0});
            showToast('Order cancelled.');
        } catch(error){showToast(error.status===404?'Order changed. Reload and try again.':error.message);}
        finally{setBusy(false);}
    }
    async function download(order){
        try{
            const anchor=document.createElement('a');
            anchor.href=URL.createObjectURL(await privateFile(order.attachmentUrl));
            anchor.download=order.attachmentName;
            anchor.click();
            setTimeout(()=>URL.revokeObjectURL(anchor.href),30000);
        }catch(error){showToast(error.message);}
    }
    function details(order){
        return <OrderDetails number={order.orderNo} label={<>{order.cardTitle} {order.customer?.name}</>}>{()=><>
            <OrderActions order={order} update={updateRow} today={today}/>
            <p>{order.description} · {order.expectedDeliveryDate}</p>
            {order.attachmentUrl?<button onClick={()=>download(order)}>{order.attachmentName}</button>:order.attachmentName}
            {!order.completedAt && order.editable && <form key={order.version} onSubmit={e=>{
                e.preventDefault();
                const values=Object.fromEntries(new FormData(e.currentTarget));
                const {file,customerId,...fields}=values;
                for(const k of ['quantity','agreedPrice','advanceAmount'])fields[k]=Number(fields[k]);
                save(order,{print:{...order,...fields},customerId:Number(customerId)||null},file);
            }}>
                {['quantity','agreedPrice','advanceAmount','dateOrdered','expectedDeliveryDate','description'].map((key,i)=>
                    <div key={key}><label>{['Quantity','Unit price','Advance','Ordered','Delivery','Description'][i]}
                        <input name={key} defaultValue={order[key]} type={i<3?'number':i<5?'date':'text'}
                            readOnly={key==='advanceAmount'} min={i===0?1:0} step={i===0?1:'0.01'} required={i<4}/></label></div>)}
                <select aria-label="Order customer" name="customerId" defaultValue={order.customerId||''}><option value="">Walk-in</option>
                    {order.customerId && !customers.some(c=>c.id===order.customerId) &&
                        <option value={order.customerId}>{order.customer?.name} (archived)</option>}
                    {customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
                <select aria-label="Colour type" name="colorType" defaultValue={order.colorType}><option value="single">Single</option><option value="multi">Multi</option></select>
                <input aria-label="Replace attachment" type="file" name="file" accept=".pdf,.jpg,.jpeg,.png"/>
                <button disabled={busy}>Save order</button>
            </form>}
            {!order.completedAt && session.getSnapshot().user?.role==='ADMIN' &&
                <button type="button" disabled={busy} onClick={()=>cancel(order)}>Cancel order</button>}
        </>}</OrderDetails>;
    }

    const orderStats = useMemo(() => {
        if(summary)return {totalActive:summary.active,totalOutstanding:summary.outstanding,totalAdvanceCollected:summary.advances};
        const totalActive = orders.length;
        const totalOutstanding = rows.reduce((sum,o)=>sum+Math.round(o.remainingAmount*100),0)/100;
        const totalAdvanceCollected = orders.reduce((sum, o) => sum + (o.advanceAmount || 0), 0);
        return { totalActive, totalOutstanding, totalAdvanceCollected };
    }, [orders,summary,rows]);

    return (
        <div className="ord-page">
            <WeddingCeremonyScene className="ord-scene-canvas" />
            <div className="ord-scene-fade" aria-hidden="true" />

            {toastMessage && <div role="status" className="ord-toast">{toastMessage}</div>}

            {/* ===== Top Navbar ===== */}
            <header className="ord-topbar">
                <div className="ord-topbar-brand" onClick={() => navigate('/dashboard')} title="Sabari ERP">
                    <svg className="ord-sabari-emblem" viewBox="0 0 50 52" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                            <linearGradient id="ordGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#faf2e6" />
                                <stop offset="40%" stopColor="#e5c39c" />
                                <stop offset="100%" stopColor="#ba8b56" />
                            </linearGradient>
                            <linearGradient id="ordDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#ad7d49" />
                                <stop offset="100%" stopColor="#57381b" />
                            </linearGradient>
                        </defs>
                        <path d="M25 4 L45 16 V38 L25 50 L5 38 V16 Z" stroke="url(#ordGoldGrad)" strokeWidth="3.5" strokeLinejoin="round" fill="none" />
                        <path d="M34 15 C34 15 16 15 16 23 C16 31 34 29 34 37 C34 43 16 43 16 43" stroke="url(#ordGoldGrad)" strokeWidth="4" strokeLinecap="round" fill="none" />
                        <rect x="33" y="19" width="2" height="4" rx="0.5" fill="url(#ordGoldGrad)" />
                        <rect x="37" y="16" width="2" height="7" rx="0.5" fill="url(#ordGoldGrad)" />
                        <rect x="41" y="13" width="2" height="10" rx="0.5" fill="url(#ordGoldGrad)" />
                        <path d="M16 38 L25 43 L34 38 L25 33 Z" fill="url(#ordGoldGrad)" opacity="0.9" />
                        <path d="M16 38 L25 43 V48 L16 43 Z" fill="url(#ordDarkGrad)" />
                        <path d="M25 43 L34 38 V43 L25 48 Z" fill="url(#ordGoldGrad)" />
                    </svg>
                    <div className="ord-brand-text">
                        <span className="ord-brand-title">SABARI</span>
                        <span className="ord-brand-tagline">INVENTORY • ORDERS • ANALYTICS</span>
                    </div>
                </div>

                <div className="ord-topbar-actions">
                    <button className="ord-nav-link-btn" onClick={() => navigate('/dashboard')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="7" height="9" rx="1" />
                            <rect x="14" y="3" width="7" height="5" rx="1" />
                            <rect x="14" y="12" width="7" height="9" rx="1" />
                            <rect x="3" y="16" width="7" height="5" rx="1" />
                        </svg>
                        <span>Dashboard</span>
                    </button>

                    <button className="ord-nav-link-btn" onClick={() => navigate('/wedding-cards')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span>Wedding Cards</span>
                    </button>

                    <button className="ord-nav-link-btn" onClick={() => navigate('/services')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                            <line x1="12" y1="22.08" x2="12" y2="12" />
                        </svg>
                        <span>Services</span>
                    </button>

                    {/* Profile Dropdown */}
                    <div className="ord-profile-container" ref={profileRef}>
                        <button
                            className="ord-btn-profile-circle"
                            onClick={() => setProfileOpen((prev) => !prev)}
                            aria-expanded={profileOpen}
                            title="User Profile"
                        >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                                <circle cx="12" cy="7" r="4" />
                            </svg>
                        </button>

                        {profileOpen && (
                            <div className="ord-profile-dropdown">
                                <button className="ord-dropdown-item" onClick={() => { setProfileOpen(false); navigate('/dashboard'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="7" height="9" rx="1" />
                                        <rect x="14" y="3" width="7" height="5" rx="1" />
                                        <rect x="14" y="12" width="7" height="9" rx="1" />
                                        <rect x="3" y="16" width="7" height="5" rx="1" />
                                    </svg>
                                    <span>Dashboard</span>
                                </button>
                                <button className="ord-dropdown-item" onClick={() => { setProfileOpen(false); navigate('/wedding-cards'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                        <circle cx="8.5" cy="8.5" r="1.5" />
                                        <polyline points="21 15 16 10 5 21" />
                                    </svg>
                                    <span>Wedding Cards Inventory</span>
                                </button>
                                <button className="ord-dropdown-item" onClick={() => { setProfileOpen(false); navigate('/services'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                                        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                                        <line x1="12" y1="22.08" x2="12" y2="12" />
                                    </svg>
                                    <span>Services Hub</span>
                                </button>
                                <button className="ord-dropdown-item active" onClick={() => { setProfileOpen(false); navigate('/orders'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                                        <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                                        <line x1="9" y1="12" x2="15" y2="12" />
                                        <line x1="9" y1="16" x2="13" y2="16" />
                                    </svg>
                                    <span>Orders</span>
                                </button>
                                <button className="ord-dropdown-item" onClick={() => { setProfileOpen(false); navigate('/settings'); }}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <circle cx="12" cy="12" r="3" />
                                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
                                    </svg>
                                    <span>Settings</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* ===== Main Body ===== */}
            <main className="ord-body">
                <div className="ord-hero-header">
                    <div>
                        <h1 className="ord-hero-title">Orders</h1>
                        <p className="ord-hero-subtitle">
                            Track every wedding card order from design to delivery — quantity, color mode, advance payments, and outstanding balances all in one place.
                        </p>
                    </div>

                    <div className="ord-tab-bar">
                        <button
                            disabled={loading||busy} className={`ord-tab-btn ${(pendingView??activeView) === 'active' ? 'active' : ''}`}
                            onClick={() => navigateOrders('active')}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="12 6 12 12 16 14" />
                            </svg>
                            <span>Active Orders ({summary?.active??orders.length})</span>
                        </button>
                        <button
                            disabled={loading||busy} className={`ord-tab-btn ${(pendingView??activeView) === 'completed' ? 'active' : ''}`}
                            onClick={() => navigateOrders('completed')}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                <polyline points="22 4 12 14.01 9 11.01" />
                            </svg>
                            <span>Completed Orders ({summary?.completed??completedOrders.length})</span>
                        </button>
                    </div>
                </div>

                <BusinessTools {...{tool,setTool:next=>navigateOrders(activeView,1,next),rows,customers,today,update:updateRow}}/>
                {loading && <p role="status">Loading orders…</p>}
                {!tool && summary && (summary.page>1 || summary[activeView]>summary.limit) &&
                    <nav className="biz-tools" aria-label="Order pages">
                        <button disabled={loading||summary.page===1} onClick={()=>navigateOrders(activeView,summary.page-1)}>Previous</button>
                        <span>Page {summary.page}</span>
                        <button disabled={loading||summary.page*summary.limit>=summary[activeView]} onClick={()=>navigateOrders(activeView,summary.page+1)}>Next</button>
                    </nav>}
                {!tool && <div style={{display:loading?'none':'contents'}} inert={loading?'':undefined}>
                {activeView === 'active' && (
                    <div className="ord-kpi-grid">
                        <div className="ord-kpi-card">
                            <span className="ord-kpi-label">Active Orders</span>
                            <span className="ord-kpi-value">{orderStats.totalActive}</span>
                            <span className="ord-kpi-sub">Currently in production pipeline</span>
                        </div>
                        <div className="ord-kpi-card">
                            <span className="ord-kpi-label">Advance Collected</span>
                            <span className="ord-kpi-value">₹{orderStats.totalAdvanceCollected.toLocaleString('en-IN')}</span>
                            <span className="ord-kpi-sub">Total advances received so far</span>
                        </div>
                        <div className="ord-kpi-card">
                            <span className="ord-kpi-label">Outstanding Balance</span>
                            <span className="ord-kpi-value">₹{orderStats.totalOutstanding.toLocaleString('en-IN')}</span>
                            <span className="ord-kpi-sub">Remaining amount yet to be collected</span>
                        </div>
                    </div>
                )}

                {activeView === 'active' ? (
                    <div className="ord-table-section">
                        <div className="ord-table-responsive">
                            <table className="ord-data-table">
                                <thead>
                                    <tr>
                                        <th>Date Ordered</th>
                                        <th>Card</th>
                                        <th>Qty</th>
                                        <th>Color</th>
                                        <th>Total Amount</th>
                                        <th>Advance Paid</th>
                                        <th>Remaining</th>
                                        <th>Status</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {orders.length === 0 ? (
                                        <tr>
                                            <td colSpan="9" className="ord-empty-cell">
                                                No active orders yet. Orders placed from the Wedding Cards catalogue will show up here.
                                            </td>
                                        </tr>
                                    ) : (
                                        orders.map((order) => (
                                            <tr key={order.id}>
                                                <td className="ord-mono-cell">{order.dateOrdered}</td>
                                                <td style={{ fontWeight: 600 }}>{details(order)}</td>
                                                <td>{order.quantity}</td>
                                                <td>
                                                    <span className={`ord-color-badge ${order.colorType}`}>
                                                        {order.colorType === 'multi' ? 'Multi Color' : 'Single Color'}
                                                    </span>
                                                </td>
                                                <td className="ord-mono-cell">₹{order.totalAmount.toLocaleString('en-IN')}</td>
                                                <td className="ord-mono-cell ord-advance-cell">₹{(order.advanceAmount??0).toLocaleString('en-IN')}</td>
                                                <td className="ord-mono-cell ord-remaining-cell">₹{order.remainingAmount.toLocaleString('en-IN')}</td>
                                                <td>
                                                    <select
                                                        aria-label={`Status for ${order.cardTitle}`} className="ord-status-select" disabled={busy}
                                                        value={order.status}
                                                        onChange={(e) => save(order,{status:e.target.value})}
                                                    >
                                                        {STATUS_OPTIONS.map((s) => (
                                                            <option key={s} value={s}>{s}</option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td>
                                                    {order.status === 'Paid & Complete' && (
                                                        <FinalPayment order={order} today={today} busy={busy} save={save}/>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                    <div className="ord-table-section">
                        <div className="ord-table-responsive">
                            <table className="ord-data-table">
                                <thead>
                                    <tr>
                                        <th>Completed On</th>
                                        <th>Date Ordered</th>
                                        <th>Card</th>
                                        <th>Qty</th>
                                        <th>Color</th>
                                        <th>Total Amount</th>
                                        <th>Advance Paid</th>
                                        <th>Remaining</th>
                                        <th>Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {completedOrders.length === 0 ? (
                                        <tr>
                                            <td colSpan="9" className="ord-empty-cell">
                                                No completed orders yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        completedOrders.map((order) => (
                                            <tr key={order.id}>
                                                <td className="ord-mono-cell">
                                                    {order.completedAt
                                                        ? new Date(order.completedAt).toLocaleDateString('en-IN', {
                                                              day: '2-digit',
                                                              month: 'short',
                                                              year: 'numeric',
                                                          })
                                                        : '—'}
                                                </td>
                                                <td className="ord-mono-cell">{order.dateOrdered}</td>
                                                <td style={{ fontWeight: 600 }}>{details(order)}</td>
                                                <td>{order.quantity}</td>
                                                <td>
                                                    <span className={`ord-color-badge ${order.colorType}`}>
                                                        {order.colorType === 'multi' ? 'Multi Color' : 'Single Color'}
                                                    </span>
                                                </td>
                                                <td className="ord-mono-cell">₹{order.totalAmount.toLocaleString('en-IN')}</td>
                                                <td className="ord-mono-cell ord-advance-cell">₹{(order.advanceAmount??0).toLocaleString('en-IN')}</td>
                                                <td className="ord-mono-cell">₹{order.remainingAmount.toLocaleString('en-IN')}</td>
                                                <td>
                                                    <span className="ord-status-badge-complete">{order.remainingAmount>0?"Completed · balance due":order.status}</span>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
                </div>}
            </main>
        </div>
    );
}