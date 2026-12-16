import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import WeddingCeremonyScene from './WeddingCeremonyScene';
import useScrollReveal from './useScrollReveal';
import { CatalogBrand, CatalogHero, CategoryFilter, CardArtwork } from './CatalogParts';
import PinDialog from './PinDialog';
import { usePrivateCarousel } from '@/assets/cards';
import api from '../../services/api';
import { addOrder, upload, privateFile } from '../orders/ordersStore';
import { presentationCard, rasterizePreview } from './display-cards';
import { session } from '../../services/api';
import './WeddingCards.css';

const PREDEFINED_CATEGORIES = ['Royal', 'Floral', 'Scroll', 'Traditional', 'Modern', 'Minimalist', 'Luxury'];

const getTodayDate = () => {
    const today = new Date();
    return today.toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
};


function WeddingCards({ initialCards, customers }) {
    const navigate = useNavigate();
    const carousel = usePrivateCarousel();
    const [cards, setCards] = useState(initialCards);

    /* ---- Mode & PIN States ---- */
    const [pinModalOpen, setPinModalOpen] = useState(false);
    const [includeGallery, setIncludeGallery] = useState(false);
    const [switching, setSwitching] = useState(false);

    /* ---- Profile Dropdown State & Ref ---- */
    const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
    const profileRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (profileRef.current && !profileRef.current.contains(event.target)) {
                setProfileDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    const handleDashboardClick = () => {
        setProfileDropdownOpen(false);
        navigate('/dashboard');
    };

    const handleWeddingCardsClick = () => {
        setProfileDropdownOpen(false);
        navigate('/wedding-cards');
    };

    const handleServicesClick = () => {
        setProfileDropdownOpen(false);
        navigate('/services');
    };

    const handleOrdersClick = () => {
        setProfileDropdownOpen(false);
        navigate('/orders');
    };

    const handleSettingsClick = () => {
        setProfileDropdownOpen(false);
        navigate('/settings');
    };

    /* ---- Admin Modal & Form States ---- */
    const [modalOpen, setModalOpen] = useState(false);
    const [editingCardId, setEditingCardId] = useState(null);
    const [currentStock, setCurrentStock] = useState(0);
    const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('All');

    const [form, setForm] = useState({
        title: '',
        category: '',
        description: '',
        price: '',
        stock: '',
        addStock: '',
    });
    const [imagePreview, setImagePreview] = useState('');
    const [imageFile, setImageFile] = useState(null);

    /* ---- Order Modal & Form States ---- */
    const [orderModalOpen, setOrderModalOpen] = useState(false);
    const [orderingCard, setOrderingCard] = useState(null);
    const [orderForm, setOrderForm] = useState({
        quantity: 1,
        price: '',
        colorType: 'single',
        advanceAmount: '',
        dateOrdered: getTodayDate(),
        expectedDeliveryDate: '',
        description: '',
        attachmentName: '',
        attachmentFile: null,
    });
    const [toastMessage, setToastMessage] = useState('');

    // Dynamic category list
    const availableCategories = ['All', ...new Set([
        ...cards.map((card) => card.category).filter(Boolean),
        ...PREDEFINED_CATEGORIES,
    ])];

    // Filtered cards
    const filteredCards = selectedCategoryFilter === 'All'
        ? cards
        : cards.filter((card) => card.category === selectedCategoryFilter);

    const [shown,setShown]=useState(36);
    const gridRef = useScrollReveal([filteredCards.length, selectedCategoryFilter, shown]);
    const sentinel=useRef(null);
    useEffect(()=>{
        if(!sentinel.current || !window.IntersectionObserver)return;
        const observer=new IntersectionObserver(([entry])=>{
            if(entry.isIntersecting)setShown(n=>n+36);
        },{rootMargin:'400px'});
        observer.observe(sentinel.current);
        return ()=>observer.disconnect();
    },[shown,filteredCards.length,selectedCategoryFilter]);

    /* ---- Form & PIN Handlers ---- */
    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
    };

    const handleImageChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            if(!['image/png','image/jpeg','image/gif','image/webp'].includes(file.type) || file.size>5*1024*1024){
                e.target.value='';
                showToast('Choose a PNG, JPEG, GIF or WebP image up to 5 MB.');
                return;
            }
            setImageFile(file);
            const reader = new FileReader();
            reader.onload = () => setImagePreview(reader.result);
            reader.onerror = () => {setImageFile(null);showToast('Could not read this image.');};
            reader.readAsDataURL(file);
        }
    };

    async function startDisplay(pin) {
        setSwitching(true);
        try {
            const { generation } = session.getSnapshot();
            if(filteredCards.length>250)throw new Error('Choose a category with up to 250 designs.');
            const cards=[];
            for(let i=0;i<filteredCards.length;i+=4){
                cards.push(...await Promise.all(filteredCards.slice(i,i+4).map(async card=>{
                    if(card.image || !card.imageUrl)return presentationCard(card);
                    try{
                        const blob=await privateFile(card.thumbnailUrl||card.imageUrl);
                        const url=URL.createObjectURL(blob);
                        try{return {...await presentationCard(card),image:await rasterizePreview(url)};}
                        finally{URL.revokeObjectURL(url);}
                    }catch{return presentationCard(card);}
                })));
            }
            const gallery = includeGallery && selectedCategoryFilter === 'All' ? await Promise.all(carousel.map(rasterizePreview)) : [];
            await session.startDisplay(cards, pin, generation, gallery);
            navigate('/wedding-cards/display', { replace: true });
        } finally {
            setSwitching(false);
        }
    }

    const submission = useRef(null);
    const handleOpenAddModal = () => {
        setRemoveImage(false);
        submission.current = crypto.randomUUID();
        setEditingCardId(null);
        setCurrentStock(0);
        setForm({ title: '', category: '', description: '', price: '', stock: '', addStock: '' });
        setImagePreview('');
        setImageFile(null);
        setModalOpen(true);
    };

    const handleOpenEditModal = (card) => {
        setEditingCardId(card.id);
        setRemoveImage(false);
        const baseStock = card.stock !== undefined ? card.stock : 0;
        setCurrentStock(baseStock);
        setForm({
            title: card.title || '',
            category: card.category || '',
            description: card.description || '',
            price: card.price !== undefined ? card.price : '',
            stock: baseStock,
            addStock: '',
        });
        setImagePreview(card.image || '');
        setImageFile(null);
        setModalOpen(true);
    };

    const handleCloseModal = () => {
        setModalOpen(false);
        setEditingCardId(null);
        setCurrentStock(0);
        setForm({ title: '', category: '', description: '', price: '', stock: '', addStock: '' });
        setImagePreview('');
        setImageFile(null);
    };

    const [removeImage,setRemoveImage]=useState(false);
    const [saving,setSaving] = useState(false);
    useEffect(()=>{
        if(editingCardId && !imagePreview && !imageFile && !removeImage){
            const image=cards.find(card=>card.id===editingCardId)?.image;
            if(image)setImagePreview(image);
        }
    },[cards,editingCardId,imagePreview,imageFile,removeImage]);
    const modalRef=useRef(null);
    useEffect(()=>{
        if(!modalOpen && !orderModalOpen)return;
        const previous=document.activeElement;
        modalRef.current?.focus({preventScroll:true});
        return ()=>previous?.focus({preventScroll:true});
    },[modalOpen,orderModalOpen]);
    function modalKeys(e){
        if(e.key==='Escape'&&!saving){
            if(modalOpen)handleCloseModal();
            else setOrderModalOpen(false);
        }
        if(e.key!=='Tab')return;
        const fields=[...e.currentTarget.querySelectorAll('input,button,select,textarea,[tabindex="0"]')]
            .filter(el=>!el.disabled && el.getClientRects().length);
        if(e.shiftKey && [fields[0],e.currentTarget].includes(e.target)){
            e.preventDefault();fields.at(-1)?.focus();
        }else if(!e.shiftKey && e.target===fields.at(-1)){
            e.preventDefault();fields[0]?.focus();
        }
    }
    // Only fetch private artwork as cards approach the viewport.
    useEffect(()=>{
        const controller=new AbortController();
        const queue=[];
        let pending=0;
        const load=()=>{
            while(!controller.signal.aborted && pending<4 && queue.length){
                const card=queue.shift();
                pending++;
                privateFile(card.thumbnailUrl||card.imageUrl,controller.signal).then(async blob=>{
                    if(controller.signal.aborted)return;
                    const url=URL.createObjectURL(blob);
                    try{
                        const image=blob.size>512*1024 && blob.type!=='image/gif'
                            ? await rasterizePreview(url)
                            : await new Promise((resolve,reject)=>{
                                const reader=new FileReader();
                                reader.onload=()=>resolve(reader.result);
                                reader.onerror=reject;
                                reader.readAsDataURL(blob);
                            });
                        if(!controller.signal.aborted)setCards(rows=>rows.map(c=>c.id===card.id && c.imageUrl===card.imageUrl?{...c,image}:c));
                    }finally{URL.revokeObjectURL(url);}
                }).catch(()=>{if(!controller.signal.aborted)showToast('Could not load a private card image.');})
                    .finally(()=>{pending--;load();});
            }
        };
        const targets=new Map();
        const observer=window.IntersectionObserver && new IntersectionObserver(entries=>{
            for(const entry of entries)if(entry.isIntersecting){
                observer.unobserve(entry.target);
                queue.push(targets.get(entry.target));
            }
            load();
        },{rootMargin:'600px'});
        gridRef.current?.querySelectorAll('.wc-card').forEach((el,i)=>{
            const card=filteredCards[i];
            if(!card?.imageUrl||card.image)return;
            if(observer){targets.set(el,card);observer.observe(el);}
            else queue.push(card);
        });
        load();
        return ()=>{controller.abort();observer?.disconnect();};
    },[initialCards,shown,selectedCategoryFilter,cards.length]);

    const handleSubmit = async e => {
        e.preventDefault();
        if(saving)return;
        if(!form.title.trim() || !form.category.trim())return showToast('Enter a card title and category.');
        if(imageFile && !imagePreview)return showToast('Wait for the image preview before saving.');
        setSaving(true);
        try {
            const old=cards.find(c=>c.id===editingCardId);
            const stock=old && form.addStock!=='' ? Math.max(0,currentStock+Number(form.addStock)) : Number(form.stock);
            const imageUrl=imageFile ? await upload(imageFile) : removeImage ? null : old?.imageUrl;
            let thumbnailUrl,small;
            if(imageFile?.size>512*1024 && imageFile.type!=='image/gif'){
                small=await rasterizePreview(imagePreview);
                const bytes=Uint8Array.from(atob(small.split(',')[1]),c=>c.charCodeAt(0));
                if(bytes.length<imageFile.size)thumbnailUrl=await upload(new File([bytes],'preview.jpg',{type:'image/jpeg'}));
            }
            const data={thumbnailUrl,title:form.title.trim(),category:form.category.trim(),description:form.description.trim(),
                stock,priceFrom:Number(form.price),imageUrl,previousStock:old?.stock,
                ...(old ? {version:old.updatedAt} : {submissionId:submission.current})};
            const row=old?await api.put('/wedding-cards/'+old.id,data):await api.post('/wedding-cards',data);
            const saved={...row,price:row.priceFrom,image:small||imagePreview};
            setCards(prev=>old?prev.map(c=>c.id===old.id?saved:c):[saved,...prev]);
            if(selectedCategoryFilter!=='All' && row.category!==selectedCategoryFilter)setSelectedCategoryFilter('All');
            handleCloseModal();
            showToast(old?'Card updated successfully!':'New card added successfully!');
        } catch(error){showToast(error.status===404?'Stock changed. Reload before editing.':error.message);}
        finally{setSaving(false);}
    };

    const [deleteCard, setDeleteCard] = useState(null);
    const deleteDialog = useRef(null);
    useEffect(() => {
        if (deleteCard) deleteDialog.current.showModal();
    }, [deleteCard]);

    const handleDelete = async () => {
        if (saving || !deleteCard) return;
        const { id, title } = deleteCard;
        setSaving(true);
        try {
            await api.delete('/wedding-cards/'+id,{params:{version:deleteCard.updatedAt}});
            setCards(prev=>prev.filter(c=>c.id!==id));
            showToast(`“${title}” removed from inventory.`);
        } catch (error) {
            showToast(error.status === 404 ? 'Card unavailable. Refresh the inventory.' : 'Could not remove card. ' + error.message);
        } finally {
            setDeleteCard(null);
            setSaving(false);
        }
    };

    /* ---- Order Modal Handlers ---- */
    const handleOpenOrderModal = (card) => {
        submission.current = crypto.randomUUID();
        setOrderingCard(card);
        setOrderForm({
            quantity: 1,
            price: card.price ?? '',
            colorType: 'single',
            advanceAmount: '',
            dateOrdered: getTodayDate(),
            expectedDeliveryDate: '',
            description: '',
            attachmentName: '',
            attachmentFile: null,
        });
        setOrderModalOpen(true);
    };

    // Resolve the display selection only against the authenticated staff catalogue.
    const orderCardId = useLocation().state?.orderCardId;
    useEffect(() => {
        if (orderCardId == null) return;
        navigate('/wedding-cards', { replace: true, state: null });
        const selected = initialCards.find(card => card.id === orderCardId);
        if (selected) handleOpenOrderModal(selected);
        else showToast('The selected design is no longer available.');
    }, [orderCardId, initialCards, navigate]);

    const handleOrderChange = (e) => {
        setOrderForm({ ...orderForm, [e.target.name]: e.target.value });
    };

    const handleAttachmentChange = (e) => {
        const file = e.target.files[0];
        e.target.value='';
        if (file) {
            setOrderForm({
                ...orderForm,
                attachmentName: file.name,
                attachmentFile: file,
            });
        }
    };

    // Auto-calculated totals for the order form (re-derived on every render)
    const orderQuantityNum = Number(orderForm.quantity) || 0;
    const orderPriceNum = parseFloat(orderForm.price) || 0;
    const orderAdvanceNum = parseFloat(orderForm.advanceAmount) || 0;
    const orderTotalAmount = orderQuantityNum * Math.round(orderPriceNum * 100) / 100;
    const orderRemainingAmount = Math.max(0, Math.round((orderTotalAmount - orderAdvanceNum)*100)/100);

    const handleOrderSubmit = async (e) => {
        e.preventDefault();

        if(saving)return;
        setSaving(true);
        try {
        await addOrder({
            submissionId:submission.current,
            customerId:orderForm.customerId,
            attachmentFile:orderForm.attachmentFile,
            cardId: orderingCard?.id,
            cardTitle: orderingCard?.title,
            quantity: orderQuantityNum,
            colorType: orderForm.colorType,
            agreedPrice: orderPriceNum,
            totalAmount: orderTotalAmount,
            advanceAmount: orderAdvanceNum,
            advanceMethod:orderForm.advanceMethod || undefined,
            remainingAmount: orderRemainingAmount,
            dateOrdered: orderForm.dateOrdered,
            expectedDeliveryDate: orderForm.expectedDeliveryDate,
            description: orderForm.description,
            attachmentName: orderForm.attachmentName,
        });

        showToast(`Order placed successfully for "${orderingCard?.title}"! Track it from the Orders page.`);
        setOrderModalOpen(false);
        setOrderingCard(null);
        } catch(error){showToast(error.message);}
        finally{setSaving(false);}
    };

    const toastTimerRef = useRef(null);
    useEffect(() => {
        return () => {
            if (toastTimerRef.current) {
                clearTimeout(toastTimerRef.current);
                toastTimerRef.current = null;
            }
        };
    }, []);

    const showToast = useCallback((msg) => {
        setToastMessage(msg);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => {
            setToastMessage('');
            toastTimerRef.current = null;
        }, 3500);
    }, []);

    const stockLabel = (qty) => {
        if (qty <= 0) return { text: 'Out of stock', cls: 'out-of-stock' };
        if (qty <= 10) return { text: `Low stock (${qty})`, cls: 'low-stock' };
        return { text: `In stock (${qty})`, cls: 'in-stock' };
    };

    return (
        <div className="wc-page">
            <WeddingCeremonyScene className="wc-scene-canvas" />
            <div className="wc-scene-fade" aria-hidden="true" />
            <div style={{display:switching?"none":"contents"}}>
            {/* Notification Toast */}
            {toastMessage && <div role="status" className="wc-toast">{toastMessage}</div>}

            {/* ===== Navbar ===== */}
            <header className="wc-topbar">
                <div className="wc-topbar-brand">
                    <CatalogBrand />
                </div>

                <div className="wc-topbar-actions">
                    <button className="wc-btn-display" aria-label="Display Cards" onClick={() => { setIncludeGallery(false); setPinModalOpen(true); }}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                        </svg>
                        <span>Display Cards</span>
                    </button>

                    <button className="wc-btn-add" aria-label="Add Wedding Card" onClick={handleOpenAddModal}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        <span>Add Wedding Card</span>
                    </button>

                    {/* Profile Dropdown */}
                    <div className="wc-profile-container" ref={profileRef}>
                        <button
                            className="wc-btn-profile-circle"
                            onClick={() => setProfileDropdownOpen((prev) => !prev)}
                            aria-expanded={profileDropdownOpen}
                            title="User Profile"
                        >
                            <svg className="wc-profile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                                <circle cx="12" cy="7" r="4" />
                            </svg>
                        </button>

                        {profileDropdownOpen && (
                            <div className="wc-profile-dropdown">
                                <button className="wc-dropdown-item" onClick={handleDashboardClick}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="7" height="9" rx="1" />
                                        <rect x="14" y="3" width="7" height="5" rx="1" />
                                        <rect x="14" y="12" width="7" height="9" rx="1" />
                                        <rect x="3" y="16" width="7" height="5" rx="1" />
                                    </svg>
                                    <span>Dashboard</span>
                                </button>
                                <button className="wc-dropdown-item active" onClick={handleWeddingCardsClick}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                        <circle cx="8.5" cy="8.5" r="1.5" />
                                        <polyline points="21 15 16 10 5 21" />
                                    </svg>
                                    <span>Wedding Cards Inventory</span>
                                </button>
                                <button className="wc-dropdown-item" onClick={handleServicesClick}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                                        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                                        <line x1="12" y1="22.08" x2="12" y2="12" />
                                    </svg>
                                    <span>Services</span>
                                </button>
                                <button className="wc-dropdown-item" onClick={handleOrdersClick}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                                        <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                                        <line x1="9" y1="12" x2="15" y2="12" />
                                        <line x1="9" y1="16" x2="13" y2="16" />
                                    </svg>
                                    <span>Orders</span>
                                </button>
                                <button className="wc-dropdown-item" onClick={handleSettingsClick}>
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

            {/* ===== Body ===== */}
            <main className="wc-body">
                {/* Hero Section with Title on Left & 3D Carousel on Right */}
                <CatalogHero images={carousel} />

                {/* ===== Category Filter Bar ===== */}
                <CategoryFilter categories={availableCategories} selected={selectedCategoryFilter} onChange={category=>{setShown(36);setSelectedCategoryFilter(category);}} />

                {/* ===== Card Grid ===== */}
                <div className="wc-grid" ref={gridRef}>
                    {filteredCards.length === 0 ? (
                        <div className="wc-empty">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                <circle cx="8.5" cy="8.5" r="1.5" />
                                <polyline points="21 15 16 10 5 21" />
                            </svg>
                            <p>No wedding cards found{selectedCategoryFilter !== 'All' ? ` for "${selectedCategoryFilter}" category` : ''}.</p>
                        </div>
                    ) : (
                        filteredCards.slice(0,shown).map((card, index) => {
                            const stock = stockLabel(card.stock);
                            return (
                                <div
                                    className="wc-card"
                                    key={card.id}
                                    data-reveal
                                    style={{ transitionDelay: `${(index % 6) * 70}ms` }}
                                >
                                    {/* Edit and delete controls */}
                                    <div className="wc-card-actions">
                                        <button className="wc-card-action-btn wc-card-edit" title="Order Now" aria-label="Order Now" onClick={() => handleOpenOrderModal(card)}>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
                                                <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                                            </svg>
                                        </button>
                                        <button
                                            className="wc-card-action-btn wc-card-edit"
                                            title="Edit card"
                                            onClick={() => handleOpenEditModal(card)}
                                        >
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                            </svg>
                                        </button>
                                        {session.getSnapshot().user?.role === 'ADMIN' && (
                                            <button type="button" className="wc-card-action-btn wc-card-delete"
                                                title="Delete card" aria-label={`Delete ${card.title}`}
                                                onClick={() => setDeleteCard(card)}>
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                                    <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
                                                </svg>
                                            </button>
                                        )}
                                    </div>

                                    <CardArtwork image={card.image} title={card.title} category={card.category} />

                                    <div className="wc-card-body">
                                        <h3 className="wc-card-title">{card.title}</h3>
                                        <p className="wc-card-desc">{card.description || 'No description provided.'}</p>

                                        <div className="wc-card-meta">
                                            <span className="wc-card-price">₹{card.price.toFixed(2)}</span>
                                            <span className={`wc-card-stock ${stock.cls}`}>
                                                <span className="wc-card-stock-dot" />
                                                {stock.text}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
                {shown<filteredCards.length && <button type="button" className="wc-filter-pill" ref={sentinel}
                    onClick={()=>setShown(n=>n+36)}>Load more designs</button>}
            </main>

            </div>
            {pinModalOpen && <PinDialog
                hint={filteredCards.length || includeGallery
                    ? 'Enter PIN to access Customer Display Mode'
                    : carousel.length && selectedCategoryFilter === 'All'
                        ? 'No cards yet. Select the carousel previews below or add a wedding card first.'
                        : 'No cards selected. Add a card or choose a different category.'}
                submitLabel="Verify & Display Cards" onSubmit={startDisplay}
                disabled={!filteredCards.length && !(includeGallery && carousel.length && selectedCategoryFilter === 'All')} onClose={() => setPinModalOpen(false)}>
                {filteredCards.some(card=>card.imageUrl && !card.image) &&
                    <p className="wc-pin-hint">Images unavailable when display starts will be shown as placeholders.</p>}
                {carousel.length > 0 && selectedCategoryFilter === 'All' && <label className="wc-gallery-choice">
                    <input type="checkbox" checked={includeGallery} onChange={event => setIncludeGallery(event.target.checked)} />
                    Include the {carousel.length} carousel previews
                </label>}
            </PinDialog>}

            {deleteCard && (
                <dialog ref={deleteDialog} className="wc-modal wc-delete-dialog" aria-labelledby="wc-delete-title"
                    onCancel={event => { event.preventDefault(); if (!saving) setDeleteCard(null); }}>
                    <div className="wc-modal-header"><h2 id="wc-delete-title">Delete wedding card?</h2></div>
                    <div className="wc-modal-body">
                        <p>Remove <strong>{deleteCard.title}</strong> from inventory? Orders and stock history will be kept.</p>
                        <div className="wc-delete-actions">
                            <button type="button" className="wc-btn-admin-mode" disabled={saving} onClick={() => setDeleteCard(null)}>Cancel</button>
                            <button type="button" className="wc-btn-submit" disabled={saving} onClick={handleDelete}>
                                {saving ? 'Removing…' : 'Delete card'}
                            </button>
                        </div>
                    </div>
                </dialog>
            )}

            {/* ===== Add / Edit Wedding Card Modal ===== */}
            {modalOpen && (
                <div ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={modalOpen?"Wedding card":"Place order"} onKeyDown={modalKeys} className="wc-modal-overlay" onClick={()=>!saving && handleCloseModal()}>
                    <div className="wc-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="wc-modal-header">
                            <h2>{editingCardId ? 'Edit Wedding Card' : 'Add Wedding Card'}</h2>
                            <button aria-label="Close" disabled={saving} className="wc-modal-close" onClick={handleCloseModal}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                            </button>
                        </div>

                        <form className="wc-modal-body" onSubmit={handleSubmit}>
                            {/* Image upload */}
                            <div className="wc-field">
                                <label>Card Image</label>
                                {imagePreview ? (
                                    <div className="wc-img-preview-container">
                                        <img src={imagePreview} alt="preview" className="wc-img-preview" />
                                        <button
                                            type="button"
                                            className="wc-img-remove-btn"
                                            onClick={() => {setImagePreview("");setImageFile(null);setRemoveImage(true);}}
                                        >
                                            Change Image
                                        </button>
                                    </div>
                                ) : (
                                    <div className="wc-img-upload">
                                        <input aria-label="Card image" type="file" accept="image/*" onChange={handleImageChange} />
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                            <polyline points="17 8 12 3 7 8" />
                                            <line x1="12" y1="3" x2="12" y2="15" />
                                        </svg>
                                        <p>Click or drag to upload image</p>
                                        <p className="wc-img-upload-hint">PNG, JPG up to 5MB</p>
                                    </div>
                                )}
                            </div>

                            {/* Title & Category row */}
                            <div className="wc-field-row">
                                <div className="wc-field">
                                    <label>Card Title</label>
                                    <input
                                        aria-label="Card Title" type="text"
                                        name="title"
                                        placeholder="Card title"
                                        value={form.title}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>

                                <div className="wc-field">
                                    <label>Category</label>
                                    <input
                                        aria-label="Category" type="text"
                                        name="category"
                                        list="category-suggestions"
                                        placeholder="Select or enter category"
                                        value={form.category}
                                        onChange={handleChange}
                                        required
                                    />
                                    <datalist id="category-suggestions">
                                        {PREDEFINED_CATEGORIES.map((cat) => (
                                            <option key={cat} value={cat} />
                                        ))}
                                    </datalist>
                                </div>
                            </div>

                            {/* Price & Stock */}
                            {!editingCardId ? (
                                <div className="wc-field-row">
                                    <div className="wc-field">
                                        <label>Buying Price (₹)</label>
                                        <input
                                            aria-label="Buying Price (₹)" type="number"
                                            name="price"
                                            placeholder="0.00"
                                            min="0"
                                            step="0.01"
                                            value={form.price}
                                            onChange={handleChange}
                                        />
                                    </div>
                                    <div className="wc-field">
                                        <label>Initial Stock</label>
                                        <input
                                            aria-label="Initial Stock" type="number"
                                            name="stock"
                                            placeholder="0"
                                            min="0"
                                            value={form.stock}
                                            onChange={handleChange}
                                        />
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="wc-field-row">
                                        <div className="wc-field">
                                            <label>Buying Price (₹)</label>
                                            <input
                                                aria-label="Buying Price (₹)" type="number"
                                                name="price"
                                                placeholder="0.00"
                                                min="0"
                                                step="0.01"
                                                value={form.price}
                                                onChange={handleChange}
                                            />
                                        </div>
                                        <div className="wc-field">
                                            <label>Current Stock</label>
                                            <div className="wc-current-stock-box">
                                                <span className="wc-current-stock-num">{currentStock}</span>
                                                <span className="wc-current-stock-unit">units currently in stock</span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="wc-field-row wc-stock-calc-row">
                                        <div className="wc-field">
                                            <label className="wc-label-with-tag">
                                                <span>Add Stock (+)</span>
                                                <span className="wc-label-tag">Auto-Calculates</span>
                                            </label>
                                            <input
                                                type="number"
                                                aria-label="Add stock" name="addStock"
                                                placeholder="e.g. 50"
                                                min="0"
                                                value={form.addStock}
                                                onChange={handleChange}
                                            />
                                            <span className="wc-field-hint">Added directly to current stock ({currentStock})</span>
                                        </div>

                                        <div className="wc-field">
                                            <label>New Total Stock</label>
                                            <input
                                                aria-label="New Total Stock" type="number"
                                                name="stock"
                                                placeholder="0"
                                                min="0"
                                                value={
                                                    form.addStock !== '' && !isNaN(parseInt(form.addStock, 10))
                                                        ? Math.max(0, currentStock + parseInt(form.addStock, 10))
                                                        : form.stock
                                                }
                                                onChange={(e) => {
                                                    setForm({ ...form, stock: e.target.value, addStock: '' });
                                                }}
                                            />
                                            <span className="wc-field-hint">
                                                {form.addStock !== '' && !isNaN(parseInt(form.addStock, 10))
                                                    ? 'Auto-calculated'
                                                    : 'Direct total stock'}
                                            </span>
                                        </div>
                                    </div>

                                    {form.addStock !== '' && !isNaN(parseInt(form.addStock, 10)) && (
                                        <div className="wc-stock-formula-banner">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                                            </svg>
                                            <span>
                                                Current <strong>{currentStock}</strong> + Added <strong>+{parseInt(form.addStock, 10)}</strong> = New Total <strong>{Math.max(0, currentStock + parseInt(form.addStock, 10))} units</strong>
                                            </span>
                                        </div>
                                    )}
                                </>
                            )}

                            {/* Description */}
                            <div className="wc-field">
                                <label>Description</label>
                                <textarea
                                    aria-label="Description" name="description"
                                    placeholder="Brief description of the wedding card…"
                                    value={form.description}
                                    onChange={handleChange}
                                />
                            </div>

                            <button disabled={saving} type="submit" className="wc-btn-submit">
                                {editingCardId ? 'Update Wedding Card' : 'Save Wedding Card'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* ===== Customer Order Modal ===== */}
            {orderModalOpen && orderingCard && (
                <div ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={modalOpen?"Wedding card":"Place order"} onKeyDown={modalKeys} className="wc-modal-overlay" onClick={() => !saving && setOrderModalOpen(false)}>
                    <div className="wc-modal wc-order-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="wc-modal-header">
                            <h2>Place Order - {orderingCard.title}</h2>
                            <button aria-label="Close" disabled={saving} className="wc-modal-close" onClick={() => setOrderModalOpen(false)}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                            </button>
                        </div>

                        <form className="wc-modal-body" onSubmit={handleOrderSubmit}>
                            <label>Customer <select name="customerId" value={orderForm.customerId||''} onChange={handleOrderChange}>
                                <option value="">Walk-in</option>
                                {customers.map(c=><option key={c.id} value={c.id}>{c.name} {c.phone}</option>)}
                            </select></label>
                            {/* Quantity & Price */}
                            <div className="wc-field-row">
                                <div className="wc-field">
                                    <label>Quantity</label>
                                    <input
                                        aria-label="Quantity" type="number"
                                        name="quantity"
                                        min="1"
                                        max="10000000" value={orderForm.quantity}
                                        onChange={handleOrderChange}
                                        required
                                    />
                                </div>
                                <div className="wc-field">
                                    <label>Agreed Price (₹ / unit)</label>
                                    <input
                                        aria-label="Agreed Price (₹ / unit)" type="number"
                                        name="price"
                                        placeholder="Enter price"
                                        min="0"
                                        step="0.01"
                                        required max="1000000" value={orderForm.price}
                                        onChange={handleOrderChange}
                                    />
                                </div>
                            </div>

                            {/* Color Type & Auto-Calculated Total Amount */}
                            <div className="wc-field-row">
                                <div className="wc-field">
                                    <label>Print Color Type</label>
                                    <select
                                        aria-label="Print Color Type" name="colorType"
                                        value={orderForm.colorType}
                                        onChange={handleOrderChange}
                                    >
                                        <option value="single">Single Color</option>
                                        <option value="multi">Multi Color</option>
                                    </select>
                                </div>
                                <div className="wc-field">
                                    <label>Total Amount (₹)</label>
                                    <input
                                        aria-label="Total Amount (₹)" type="text"
                                        readOnly
                                        value={`₹${orderTotalAmount.toLocaleString('en-IN')}`}
                                        style={{ opacity: 0.85, cursor: 'not-allowed' }}
                                    />
                                    <span className="wc-field-hint">Quantity × Agreed Price</span>
                                </div>
                            </div>

                            {/* Advance Amount & Auto-Calculated Remaining Amount */}
                            <div className="wc-field-row">
                                <div className="wc-field">
                                    <label>Enter Advance (₹)</label>
                                    <input
                                        aria-label="Enter Advance (₹)" type="number"
                                        name="advanceAmount"
                                        placeholder="e.g. 500"
                                        min="0"
                                        step="0.01"
                                        max={orderTotalAmount} value={orderForm.advanceAmount}
                                        onChange={handleOrderChange}
                                    />
                                    {orderAdvanceNum>0 && <select aria-label="Advance method" name="advanceMethod" value={orderForm.advanceMethod||''} onChange={handleOrderChange}>
                                        <option value="">Method unspecified</option>
                                        {['Cash','UPI','Card','Bank transfer'].map(m=><option key={m}>{m}</option>)}
                                    </select>}
                                </div>
                                <div className="wc-field">
                                    <label>Remaining Amount (₹)</label>
                                    <input
                                        aria-label="Remaining Amount (₹)" type="text"
                                        readOnly
                                        value={`₹${orderRemainingAmount.toLocaleString('en-IN')}`}
                                        style={{ opacity: 0.85, cursor: 'not-allowed' }}
                                    />
                                    <span className="wc-field-hint">Total − Advance</span>
                                </div>
                            </div>

                            {/* Date Ordered & Expected Delivery Date */}
                            <div className="wc-field-row">
                                <div className="wc-field">
                                    <label>Date Ordered</label>
                                    <input
                                        aria-label="Date Ordered" type="date"
                                        name="dateOrdered"
                                        value={orderForm.dateOrdered}
                                        onChange={handleOrderChange}
                                        required
                                    />
                                </div>
                                <div className="wc-field">
                                    <label>Expected Delivery Date</label>
                                    <input
                                        aria-label="Expected Delivery Date" type="date"
                                        name="expectedDeliveryDate"
                                        min={orderForm.dateOrdered} value={orderForm.expectedDeliveryDate}
                                        onChange={handleOrderChange}
                                        required
                                    />
                                </div>
                            </div>

                            {/* Description with Pin/Attachment Icon */}
                            <div className="wc-field">
                                <div className="wc-field-header-with-pin">
                                    <label>Description & Printing Text</label>
                                    <label className="wc-pin-attach-btn" title="Attach PDF or JPG file">
                                        {/* Pin / Paperclip SVG Icon */}
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                                        </svg>
                                        <span>Attach PDF / JPG</span>
                                        <input
                                            type="file"
                                            accept=".pdf,image/jpeg,image/png,image/jpg"
                                            onChange={handleAttachmentChange}
                                        />
                                    </label>
                                </div>

                                <textarea
                                    aria-label="Description and printing text" name="description"
                                    placeholder="Enter wedding invitation details, bride & groom names, function details..."
                                    value={orderForm.description}
                                    onChange={handleOrderChange}
                                    rows={4}
                                />

                                {orderForm.attachmentName && (
                                    <div className="wc-attachment-badge">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                                        </svg>
                                        <span>{orderForm.attachmentName}</span>
                                        <button
                                            type="button"
                                            aria-label="Remove attachment"
                                            onClick={() => setOrderForm({ ...orderForm, attachmentName: '', attachmentFile: null })}
                                        >
                                            ×
                                        </button>
                                    </div>
                                )}
                            </div>

                            <button disabled={saving} type="submit" className="wc-btn-submit wc-btn-order-submit">
                                Confirm & Submit Order
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default WeddingCards;
