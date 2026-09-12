import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import WeddingCeremonyScene from '../wedding-cards/WeddingCeremonyScene';
import { getStockHistory, addStockRecord, getInkPurchases, logInkPurchase } from './stockHistoryStore';
import { getOrders, getCompletedOrders } from '../orders/ordersStore';
import './Services.css';

/* ---- Offset Inks Catalog ---- */
const OFFSET_INKS = [
    {
        id: 'ink-cyan',
        name: 'Process Cyan (C)',
        type: 'CMYK Process',
        swatch: '#00a3e0',
        textColor: '#ffffff',
        finish: 'Quick-Set High Gloss',
        spec: 'Pigment Blue 15:3 • Viscosity 45 Pa·s',
        desc: 'Clean, high-strength primary cyan for 4-color process reproduction on coated and board stock.',
        basePrice: 480,
        unit: 'kg tin',
        stockKg: 42,
    },
    {
        id: 'ink-magenta',
        name: 'Process Magenta (M)',
        type: 'CMYK Process',
        swatch: '#ec008c',
        textColor: '#ffffff',
        finish: 'Ultra High Transparency',
        spec: 'Pigment Red 57:1 • High Rub Resistance',
        desc: 'Vibrant process magenta engineered for precise color balance and skin tone clarity in invitation artwork.',
        basePrice: 520,
        unit: 'kg tin',
        stockKg: 38,
    },
    {
        id: 'ink-yellow',
        name: 'Process Yellow (Y)',
        type: 'CMYK Process',
        swatch: '#ffea00',
        textColor: '#1a110a',
        finish: 'Rapid Drying Solvent Base',
        spec: 'Pigment Yellow 12 • Fast Set Absorption',
        desc: 'High purity process yellow offering exceptional brilliance and smooth lay-down on textured wedding sheets.',
        basePrice: 490,
        unit: 'kg tin',
        stockKg: 50,
    },
    {
        id: 'ink-black',
        name: 'Dense Process Black (K)',
        type: 'CMYK Process',
        swatch: '#161618',
        textColor: '#f5e6d3',
        finish: 'Deep Jet Matte / Gloss',
        spec: 'High Optical Density Carbon • Low Tack',
        desc: 'Deepest optical density black formulated for razor-sharp typography, border rules, and heavy solid coverage.',
        basePrice: 390,
        unit: 'kg tin',
        stockKg: 65,
    },
    {
        id: 'ink-rich-gold',
        name: 'Rich Gold Metallic',
        type: 'Specialty Metallic',
        swatch: '#d4af37',
        textColor: '#1a110a',
        finish: 'Leafing Bronze Mirror Sheen',
        spec: 'Flake Bronze Grade A • Ready Mixed',
        desc: 'Signature royal gold offset paste producing exceptional mirror reflections on luxury wedding envelope flaps and borders.',
        basePrice: 880,
        unit: 'kg tin',
        stockKg: 24,
    },
    {
        id: 'ink-silver',
        name: 'Radiant Silver Metallic',
        type: 'Specialty Metallic',
        swatch: '#c4c7cc',
        textColor: '#1a110a',
        finish: 'Specular Aluminum Leafing',
        spec: 'Fine Particle Aluminum • Oxidation Guard',
        desc: 'Pristine silver metallic with shimmering highlights, ideal for modern minimalist monogram badges.',
        basePrice: 820,
        unit: 'kg tin',
        stockKg: 18,
    },
    {
        id: 'ink-reflex-blue',
        name: 'Pantone Reflex Blue',
        type: 'Spot Color',
        swatch: '#0a1172',
        textColor: '#ffffff',
        finish: 'Intense Alkali Blue Pigment',
        spec: 'Reflex Blue Dry Tack 12 • Pure Tone',
        desc: 'Deep aristocratic blue shade widely specified for traditional aristocratic South Indian wedding invitations.',
        basePrice: 740,
        unit: 'kg tin',
        stockKg: 16,
    },
    {
        id: 'ink-warm-red',
        name: 'Pantone Warm Red',
        type: 'Spot Color',
        swatch: '#f9423a',
        textColor: '#ffffff',
        finish: 'High Saturation Scarlet',
        spec: 'Azo Scarlet Dye Complex • UV Stable',
        desc: 'Auspicious celebratory scarlet red for muhurtham lettering, religious emblems, and wedding crest seals.',
        basePrice: 650,
        unit: 'kg tin',
        stockKg: 28,
    },
    {
        id: 'ink-opaque-white',
        name: 'Opaque White UV Curable',
        type: 'UV Specialty',
        swatch: '#f2f3f5',
        textColor: '#1a110a',
        finish: '100% Solid Solid Cover',
        spec: 'Titanium Dioxide Rutile • Instant UV Cure',
        desc: 'High-opacity white designed for printing crisp contrast motifs directly onto dark handmade and kraft cardstocks.',
        basePrice: 690,
        unit: 'kg tin',
        stockKg: 20,
    },
];

/* ---- Paper & Board Catalog (Service 3) ---- */
const PAPER_STOCKS = [
    {
        id: 'pap-1',
        name: 'Natural Ivory Cardstock',
        gsm: '300 GSM',
        surface: 'Fine Textured Felt',
        packSize: '500 Sheets / Ream',
        pricePerReam: 1450,
        currentReams: 28,
        desc: 'Premium warm ivory cardstock with tactile tooth, ideal for formal invitation cards and scroll inserts.',
    },
    {
        id: 'pap-2',
        name: 'Stardream Metallic Quartz',
        gsm: '285 GSM',
        surface: 'Dual-sided Pearl Shimmer',
        packSize: '250 Sheets / Ream',
        pricePerReam: 2600,
        currentReams: 14,
        desc: 'Luminescent dual-sided shimmer board compatible with conventional offset ink and hot foil stamping.',
    },
    {
        id: 'pap-3',
        name: 'Cotton Rag Deckle Edge Paper',
        gsm: '260 GSM',
        surface: 'Handmade Feathered Deckle',
        packSize: '100 Sheets / Pack',
        pricePerReam: 1850,
        currentReams: 35,
        desc: 'Archival 100% recycled cotton pulp paper with feathered deckle edges for vintage destination weddings.',
    },
    {
        id: 'pap-4',
        name: 'Rigid Millboard (Box Frame)',
        gsm: '2.0 mm Caliper',
        surface: 'High-Density Kappa Board',
        packSize: '50 Sheets / Bundle',
        pricePerReam: 1550,
        currentReams: 40,
        desc: 'Stiff structural board engineered for hardbound invitation boxes, magnetic flaps, and drawer enclosures.',
    },
    {
        id: 'pap-5',
        name: 'Classic Recycled Kraft Board',
        gsm: '240 GSM',
        surface: 'Earthy Matte Fiber',
        packSize: '500 Sheets / Ream',
        pricePerReam: 980,
        currentReams: 22,
        desc: 'Eco-conscious unbleached brown kraft paper providing rustic authenticity with crisp ink holdout.',
    },
];

export default function Services() {
    const navigate = useNavigate();

    // Active View Tab: 'overview' | 'stock-dashboard' | 'ink-stock' | 'paper-stock'
    const [activeTab, setActiveTab] = useState('overview');

    // Toast notification state
    const [toastMessage, setToastMessage] = useState('');
    const showToast = (msg) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(''), 3500);
    };

    // Profile Dropdown state
    const [profileOpen, setProfileOpen] = useState(false);
    const profileRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (profileRef.current && !profileRef.current.contains(e.target)) {
                setProfileOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    /* =========================================================
       SERVICE 1: STOCK DASHBOARD STATE & LOGIC
       ========================================================= */
    const [stockHistory, setStockHistory] = useState([]);
    const [historySearch, setHistorySearch] = useState('');
    const [historyCategory, setHistoryCategory] = useState('All');
    const [graphMetric, setGraphMetric] = useState('cumulative');
    const [hoveredDataPoint, setHoveredDataPoint] = useState(null);

    // Quick Add Stock Modal State
    const [addStockModalOpen, setAddStockModalOpen] = useState(false);
    const [addStockForm, setAddStockForm] = useState({
        cardTitle: '',
        category: 'Royal',
        quantity: '',
        unitPrice: '',
        notes: '',
    });

    const refreshStockHistory = () => {
        setStockHistory(getStockHistory());
    };

    const bestSellers = useMemo(() => {
        const allOrders = [...getOrders(), ...getCompletedOrders()];
        const tally = {};
        allOrders.forEach((o) => {
            if (!o.cardTitle) return;
            if (!tally[o.cardTitle]) tally[o.cardTitle] = { title: o.cardTitle, count: 0, qty: 0 };
            tally[o.cardTitle].count += 1;
            tally[o.cardTitle].qty += o.quantity || 0;
        });
        return Object.values(tally)
            .sort((a, b) => b.qty - a.qty || b.count - a.count)
            .slice(0, 3);
    }, []);

    useEffect(() => {
        refreshStockHistory();
        const handleUpdate = () => refreshStockHistory();
        window.addEventListener('sabari-stock-history-updated', handleUpdate);
        return () => window.removeEventListener('sabari-stock-history-updated', handleUpdate);
    }, []);

    const stockStats = useMemo(() => {
        const totalInvestment = stockHistory.reduce((sum, item) => sum + (item.totalValue || 0), 0);
        const totalUnitsAdded = stockHistory.reduce((sum, item) => sum + (item.quantity || 0), 0);
        const uniqueCards = new Set(stockHistory.map((item) => item.cardTitle)).size;
        const recentRecord = stockHistory[0] || null;

        return {
            totalInvestment,
            totalUnitsAdded,
            uniqueCards,
            recentRecord,
        };
    }, [stockHistory]);

    const filteredHistory = useMemo(() => {
        return stockHistory.filter((item) => {
            const matchesSearch =
                item.cardTitle.toLowerCase().includes(historySearch.toLowerCase()) ||
                (item.notes && item.notes.toLowerCase().includes(historySearch.toLowerCase()));
            const matchesCategory = historyCategory === 'All' || item.category === historyCategory;
            return matchesSearch && matchesCategory;
        });
    }, [stockHistory, historySearch, historyCategory]);

    const graphData = useMemo(() => {
        const sorted = [...stockHistory].sort((a, b) => new Date(a.date) - new Date(b.date));
        let runningTotal = 0;

        return sorted.map((item) => {
            runningTotal += item.totalValue;
            return {
                id: item.id,
                date: item.date,
                title: item.cardTitle,
                category: item.category,
                quantity: item.quantity,
                value: item.totalValue,
                cumulativeValue: runningTotal,
            };
        });
    }, [stockHistory]);

    const handleQuickAddStockSubmit = (e) => {
        e.preventDefault();
        if (!addStockForm.cardTitle.trim() || !addStockForm.quantity) {
            showToast('Please specify a card name and quantity.');
            return;
        }

        const qty = parseInt(addStockForm.quantity, 10);
        const price = parseFloat(addStockForm.unitPrice) || 35;

        addStockRecord({
            cardTitle: addStockForm.cardTitle.trim(),
            category: addStockForm.category,
            quantity: qty,
            unitPrice: price,
            notes: addStockForm.notes.trim() || 'Direct replenishment from Stock Dashboard',
        });

        setAddStockModalOpen(false);
        setAddStockForm({ cardTitle: '', category: 'Royal', quantity: '', unitPrice: '', notes: '' });
        showToast(`Stock added! +₹${(qty * price).toLocaleString('en-IN')} added to investment.`);
    };

    /* =========================================================
       SERVICE 2: INK STOCK & CART STATE
       ========================================================= */
    const [inkQuantities, setInkQuantities] = useState(
        OFFSET_INKS.reduce((acc, ink) => ({ ...acc, [ink.id]: 1 }), {})
    );
    const [inkPrices, setInkPrices] = useState(
        OFFSET_INKS.reduce((acc, ink) => ({ ...acc, [ink.id]: ink.basePrice }), {})
    );
    const [addedFeedback, setAddedFeedback] = useState({});
    const [cart, setCart] = useState([]);
    const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
    const [orderConfirmedModal, setOrderConfirmedModal] = useState(null);

    const [inkView, setInkView] = useState('inks'); // 'inks' | 'history'
    const [inkPurchaseHistory, setInkPurchaseHistory] = useState([]);

    const refreshInkPurchaseHistory = () => setInkPurchaseHistory(getInkPurchases());

    useEffect(() => {
        refreshInkPurchaseHistory();
        const handleUpdate = () => refreshInkPurchaseHistory();
        window.addEventListener('sabari-ink-purchases-updated', handleUpdate);
        return () => window.removeEventListener('sabari-ink-purchases-updated', handleUpdate);
    }, []);

    const handleQtyChange = (inkId, delta) => {
        setInkQuantities((prev) => ({
            ...prev,
            [inkId]: Math.max(1, (prev[inkId] || 1) + delta),
        }));
    };

    const handleCustomQtyChange = (inkId, val) => {
        const parsed = parseInt(val, 10);
        setInkQuantities((prev) => ({
            ...prev,
            [inkId]: isNaN(parsed) ? 1 : Math.max(1, parsed),
        }));
    };

    const handlePriceChange = (inkId, newPrice) => {
        setInkPrices((prev) => ({
            ...prev,
            [inkId]: Math.max(10, parseFloat(newPrice) || 0),
        }));
    };

    const handleAddToCart = (ink) => {
        const qty = inkQuantities[ink.id] || 1;
        const price = inkPrices[ink.id] || ink.basePrice;

        setCart((prevCart) => {
            const existingIndex = prevCart.findIndex((item) => item.id === ink.id);
            if (existingIndex > -1) {
                const updated = [...prevCart];
                updated[existingIndex].quantity += qty;
                updated[existingIndex].unitPrice = price;
                updated[existingIndex].lineTotal = updated[existingIndex].quantity * price;
                return updated;
            }
            return [
                ...prevCart,
                {
                    id: ink.id,
                    name: ink.name,
                    type: ink.type,
                    swatch: ink.swatch,
                    unit: ink.unit,
                    unitPrice: price,
                    quantity: qty,
                    lineTotal: qty * price,
                },
            ];
        });

        setAddedFeedback((prev) => ({ ...prev, [ink.id]: true }));
        setTimeout(() => {
            setAddedFeedback((prev) => ({ ...prev, [ink.id]: false }));
        }, 1200);

        showToast(`Added ${qty} ${ink.unit} of ${ink.name} to Cart`);
    };

    const handleRemoveFromCart = (itemId) => {
        setCart((prev) => prev.filter((item) => item.id !== itemId));
    };

    const handleUpdateCartItemQty = (itemId, delta) => {
        setCart((prev) =>
            prev
                .map((item) => {
                    if (item.id === itemId) {
                        const newQty = Math.max(1, item.quantity + delta);
                        return {
                            ...item,
                            quantity: newQty,
                            lineTotal: newQty * item.unitPrice,
                        };
                    }
                    return item;
                })
                .filter(Boolean)
        );
    };

    const cartTotals = useMemo(() => {
        const subtotal = cart.reduce((sum, item) => sum + item.lineTotal, 0);
        const gstTax = Math.round(subtotal * 0.18);
        const shipping = subtotal > 2500 || subtotal === 0 ? 0 : 150;
        const total = subtotal + gstTax + shipping;
        const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

        return { subtotal, gstTax, shipping, total, totalItems };
    }, [cart]);

    const handleConfirmPurchase = () => {
        if (cart.length === 0) return;

        const purchaseRecord = {
            orderId: 'PO-INK-' + Math.floor(100000 + Math.random() * 900000),
            date: new Date().toISOString(),
            items: cart,
            subtotal: cartTotals.subtotal,
            tax: cartTotals.gstTax,
            total: cartTotals.total,
        };

        logInkPurchase(purchaseRecord);
        setOrderConfirmedModal(purchaseRecord);
        setCart([]);
        setCartDrawerOpen(false);
        showToast(`Purchase Confirmed! Order #${purchaseRecord.orderId} processed.`);
    };

    return (
        <div className="svc-page">
            <WeddingCeremonyScene className="svc-scene-canvas" />
            <div className="svc-scene-fade" aria-hidden="true" />

            {toastMessage && <div className="svc-toast">{toastMessage}</div>}

            {/* ===== Top Navbar ===== */}
            <header className="svc-topbar">
                <div className="svc-topbar-brand" onClick={() => navigate('/dashboard')} title="Sabari ERP">
                    <svg className="svc-sabari-emblem" viewBox="0 0 50 52" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                            <linearGradient id="svcGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#faf2e6" />
                                <stop offset="40%" stopColor="#e5c39c" />
                                <stop offset="100%" stopColor="#ba8b56" />
                            </linearGradient>
                            <linearGradient id="svcDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#ad7d49" />
                                <stop offset="100%" stopColor="#57381b" />
                            </linearGradient>
                        </defs>
                        <path d="M25 4 L45 16 V38 L25 50 L5 38 V16 Z" stroke="url(#svcGoldGrad)" strokeWidth="3.5" strokeLinejoin="round" fill="none" />
                        <path d="M34 15 C34 15 16 15 16 23 C16 31 34 29 34 37 C34 43 16 43 16 43" stroke="url(#svcGoldGrad)" strokeWidth="4" strokeLinecap="round" fill="none" />
                        <rect x="33" y="19" width="2" height="4" rx="0.5" fill="url(#svcGoldGrad)" />
                        <rect x="37" y="16" width="2" height="7" rx="0.5" fill="url(#svcGoldGrad)" />
                        <rect x="41" y="13" width="2" height="10" rx="0.5" fill="url(#svcGoldGrad)" />
                        <path d="M16 38 L25 43 L34 38 L25 33 Z" fill="url(#svcGoldGrad)" opacity="0.9" />
                        <path d="M16 38 L25 43 V48 L16 43 Z" fill="url(#svcDarkGrad)" />
                        <path d="M25 43 L34 38 V43 L25 48 Z" fill="url(#svcGoldGrad)" />
                    </svg>
                    <div className="svc-brand-text">
                        <span className="svc-brand-title">SABARI</span>
                        <span className="svc-brand-tagline">INVENTORY • ORDERS • ANALYTICS</span>
                    </div>
                </div>

                <div className="svc-topbar-actions">
                    <button className="svc-nav-link-btn" onClick={() => navigate('/dashboard')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="7" height="9" rx="1" />
                            <rect x="14" y="3" width="7" height="5" rx="1" />
                            <rect x="14" y="12" width="7" height="9" rx="1" />
                            <rect x="3" y="16" width="7" height="5" rx="1" />
                        </svg>
                        <span>Dashboard</span>
                    </button>

                    <button className="svc-nav-link-btn" onClick={() => navigate('/wedding-cards')}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <circle cx="8.5" cy="8.5" r="1.5" />
                            <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span>Wedding Cards</span>
                    </button>

                    {/* Profile Dropdown */}
                    <div className="svc-profile-container" ref={profileRef}>
                        <button
                            className="svc-btn-profile-circle"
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
                            <div className="svc-profile-dropdown">
                                <button
                                    className="svc-dropdown-item"
                                    onClick={() => { setProfileOpen(false); navigate('/dashboard'); }}
                                >
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="7" height="9" rx="1" />
                                        <rect x="14" y="3" width="7" height="5" rx="1" />
                                        <rect x="14" y="12" width="7" height="9" rx="1" />
                                        <rect x="3" y="16" width="7" height="5" rx="1" />
                                    </svg>
                                    <span>Dashboard</span>
                                </button>
                                <button
                                    className="svc-dropdown-item"
                                    onClick={() => { setProfileOpen(false); navigate('/wedding-cards'); }}
                                >
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                        <circle cx="8.5" cy="8.5" r="1.5" />
                                        <polyline points="21 15 16 10 5 21" />
                                    </svg>
                                    <span>Wedding Cards Inventory</span>
                                </button>
                                <button
                                    className="svc-dropdown-item active"
                                    onClick={() => { setProfileOpen(false); navigate('/services'); }}
                                >
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                                        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                                        <line x1="12" y1="22.08" x2="12" y2="12" />
                                    </svg>
                                    <span>Services Hub</span>
                                </button>
                                <button
                                    className="svc-dropdown-item"
                                    onClick={() => { setProfileOpen(false); navigate('/orders'); }}
                                >
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                                        <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                                        <line x1="9" y1="12" x2="15" y2="12" />
                                        <line x1="9" y1="16" x2="13" y2="16" />
                                    </svg>
                                    <span>Orders</span>
                                </button>
                                <button
                                    className="svc-dropdown-item"
                                    onClick={() => { setProfileOpen(false); navigate('/settings'); }}
                                >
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
            <main className="svc-body">
                <div className="svc-hero-header">
                    <div>
                        <h1 className="svc-hero-title">Services & Press Logistics</h1>
                        <p className="svc-hero-subtitle">
                            Monitor stock capital allocation, procure offset inks directly from market suppliers, and manage essential card manufacturing raw materials.
                        </p>
                    </div>

                    <div className="svc-tab-bar">
                        <button
                            className={`svc-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
                            onClick={() => setActiveTab('overview')}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <rect x="3" y="3" width="7" height="7" rx="1" />
                                <rect x="14" y="3" width="7" height="7" rx="1" />
                                <rect x="14" y="14" width="7" height="7" rx="1" />
                                <rect x="3" y="14" width="7" height="7" rx="1" />
                            </svg>
                            <span>Overview</span>
                        </button>
                        <button
                            className={`svc-tab-btn ${activeTab === 'stock-dashboard' ? 'active' : ''}`}
                            onClick={() => setActiveTab('stock-dashboard')}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <line x1="18" y1="20" x2="18" y2="10" />
                                <line x1="12" y1="20" x2="12" y2="4" />
                                <line x1="6" y1="20" x2="6" y2="14" />
                            </svg>
                            <span>Stock Dashboard</span>
                        </button>
                        <button
                            className={`svc-tab-btn ${activeTab === 'ink-stock' ? 'active' : ''}`}
                            onClick={() => setActiveTab('ink-stock')}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                            </svg>
                            <span>Ink Stock</span>
                        </button>
                        <button
                            className={`svc-tab-btn ${activeTab === 'paper-stock' ? 'active' : ''}`}
                            onClick={() => setActiveTab('paper-stock')}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                                <line x1="16" y1="13" x2="8" y2="13" />
                                <line x1="16" y1="17" x2="8" y2="17" />
                            </svg>
                            <span>Paper & Board Stock</span>
                        </button>
                    </div>
                </div>

                {/* =========================================================
                   VIEW 1: OVERVIEW TILES (3 SERVICES CARDS)
                   ========================================================= */}
                {activeTab === 'overview' && (
                    <div className="svc-cards-grid">
                        {/* Service Card 1: Stock Dashboard */}
                        <div className="svc-service-card">
                            <div>
                                <div className="svc-card-badge-row">
                                    <div className="svc-card-icon-wrap">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                                        </svg>
                                    </div>
                                    <span className="svc-status-tag">ACTIVE METRICS</span>
                                </div>
                                <div className="svc-card-content">
                                    <h3>1. Stock Dashboard</h3>
                                    <p>
                                        Live investment curve tracking the valuation of stock added to your wedding cards inventory, backed by an audit-ready addition history log.
                                    </p>
                                    <div className="svc-card-meta-list">
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Total Stock Capital:</span>
                                            <span className="svc-meta-value">₹{stockStats.totalInvestment.toLocaleString('en-IN')}</span>
                                        </div>
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Total Units Restocked:</span>
                                            <span className="svc-meta-value">{stockStats.totalUnitsAdded.toLocaleString('en-IN')} cards</span>
                                        </div>
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Recent Restock:</span>
                                            <span className="svc-meta-value">{stockStats.recentRecord?.cardTitle || 'N/A'}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <button className="svc-card-action-btn" onClick={() => setActiveTab('stock-dashboard')}>
                                <span>Open Stock Dashboard</span>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                    <polyline points="12 5 19 12 12 19" />
                                </svg>
                            </button>
                        </div>

                        {/* Service Card 2: Ink Stock & Procurement */}
                        <div className="svc-service-card">
                            <div>
                                <div className="svc-card-badge-row">
                                    <div className="svc-card-icon-wrap">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                                        </svg>
                                    </div>
                                    <span className="svc-status-tag">SUPPLIER DIRECT</span>
                                </div>
                                <div className="svc-card-content">
                                    <h3>2. Ink Stock & Procurement</h3>
                                    <p>
                                        Procure high-fidelity offset printing inks (CMYK Process, High-Reflectance Metallics, UV Opaque White, and Pantone Spot shades) with live pricing.
                                    </p>
                                    <div className="svc-card-meta-list">
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Available Inks:</span>
                                            <span className="svc-meta-value">{OFFSET_INKS.length} Shades in stock</span>
                                        </div>
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Process Formulations:</span>
                                            <span className="svc-meta-value">CMYK, Spot & UV</span>
                                        </div>
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Cart Items:</span>
                                            <span className="svc-meta-value">{cartTotals.totalItems} tins in Cart</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <button className="svc-card-action-btn" onClick={() => setActiveTab('ink-stock')}>
                                <span>Browse & Purchase Inks</span>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                    <polyline points="12 5 19 12 12 19" />
                                </svg>
                            </button>
                        </div>

                        {/* Service Card 3: Paper & Board Stock */}
                        <div className="svc-service-card">
                            <div>
                                <div className="svc-card-badge-row">
                                    <div className="svc-card-icon-wrap">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                            <polyline points="14 2 14 8 20 8" />
                                        </svg>
                                    </div>
                                    <span className="svc-status-tag">RAW MATERIAL</span>
                                </div>
                                <div className="svc-card-content">
                                    <h3>3. Paper & Board Stock</h3>
                                    <p>
                                        Track press reams, GSM sheet weights, imported textured deckles, and rigid millboards configured for handcrafted box invitations.
                                    </p>
                                    <div className="svc-card-meta-list">
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Board & Sheet Varieties:</span>
                                            <span className="svc-meta-value">{PAPER_STOCKS.length} Substrates</span>
                                        </div>
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">Total Ready Reams:</span>
                                            <span className="svc-meta-value">
                                                {PAPER_STOCKS.reduce((acc, p) => acc + p.currentReams, 0)} Reams
                                            </span>
                                        </div>
                                        <div className="svc-meta-row">
                                            <span className="svc-meta-label">GSM Range:</span>
                                            <span className="svc-meta-value">240 GSM – 2.0 mm</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <button className="svc-card-action-btn" onClick={() => setActiveTab('paper-stock')}>
                                <span>Inspect Paper Stocks</span>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                    <polyline points="12 5 19 12 12 19" />
                                </svg>
                            </button>
                        </div>
                    </div>
                )}

                {/* =========================================================
                   VIEW 2: STOCK DASHBOARD (GRAPH & ADDITION HISTORY)
                   ========================================================= */}
                {activeTab === 'stock-dashboard' && (
                    <div>
                        {/* KPI Summary Cards */}
                        <div className="svc-kpi-grid">
                            <div className="svc-kpi-card">
                                <span className="svc-kpi-label">Cumulative Stock Investment</span>
                                <span className="svc-kpi-value">₹{stockStats.totalInvestment.toLocaleString('en-IN')}</span>
                                <span className="svc-kpi-sub">Total value added across all restocks</span>
                            </div>
                            <div className="svc-kpi-card">
                                <span className="svc-kpi-label">Total Units Added</span>
                                <span className="svc-kpi-value">{stockStats.totalUnitsAdded.toLocaleString('en-IN')}</span>
                                <span className="svc-kpi-sub">Total card items infused into stock</span>
                            </div>
                            <div className="svc-kpi-card">
                                <span className="svc-kpi-label">Restocked Card Varieties</span>
                                <span className="svc-kpi-value">{stockStats.uniqueCards} Models</span>
                                <span className="svc-kpi-sub">Unique invitation series replenished</span>
                            </div>
                            <div className="svc-kpi-card">
                                <span className="svc-kpi-label">Best Sellers</span>
                                {bestSellers.length === 0 ? (
                                    <span className="svc-kpi-sub" style={{ marginTop: 6 }}>No orders placed yet</span>
                                ) : (
                                    <div className="svc-bestseller-list">
                                        {bestSellers.map((item, i) => (
                                            <div className="svc-bestseller-row" key={item.title}>
                                                <span className="svc-bestseller-rank">#{i + 1}</span>
                                                <span className="svc-bestseller-title">{item.title}</span>
                                                <span className="svc-bestseller-qty">{item.qty} pcs</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Interactive Investment Graph Card */}
                        <div className="svc-graph-container-card">
                            <div className="svc-graph-header">
                                <div className="svc-graph-title-group">
                                    <h3>Investment Growth Curve</h3>
                                    <p>
                                        Visualizing capital invested into wedding cards inventory over stock addition intervals.
                                    </p>
                                </div>
                                <div className="svc-graph-controls">
                                    <button
                                        className={`svc-view-toggle-btn ${graphMetric === 'cumulative' ? 'active' : ''}`}
                                        onClick={() => setGraphMetric('cumulative')}
                                    >
                                        Cumulative Value
                                    </button>
                                    <button
                                        className={`svc-view-toggle-btn ${graphMetric === 'daily' ? 'active' : ''}`}
                                        onClick={() => setGraphMetric('daily')}
                                    >
                                        Batch Value Added
                                    </button>
                                </div>
                            </div>

                            {/* SVG Chart */}
                            <div className="svc-svg-chart-wrap">
                                {graphData.length > 0 && (() => {
                                    const width = 1000;
                                    const height = 280;
                                    const padding = { top: 30, right: 40, bottom: 40, left: 60 };
                                    const chartW = width - padding.left - padding.right;
                                    const chartH = height - padding.top - padding.bottom;

                                    const values = graphData.map((d) => (graphMetric === 'cumulative' ? d.cumulativeValue : d.value));
                                    const maxVal = Math.max(...values, 1000) * 1.15;

                                    const points = graphData.map((d, index) => {
                                        const x = padding.left + (index / Math.max(graphData.length - 1, 1)) * chartW;
                                        const val = graphMetric === 'cumulative' ? d.cumulativeValue : d.value;
                                        const y = padding.top + chartH - (val / maxVal) * chartH;
                                        return { x, y, data: d, val };
                                    });

                                    const pathD = points.reduce((acc, pt, i, arr) => {
                                        if (i === 0) return `M ${pt.x} ${pt.y}`;
                                        const prev = arr[i - 1];
                                        const cx1 = prev.x + (pt.x - prev.x) / 2;
                                        const cy1 = prev.y;
                                        const cx2 = prev.x + (pt.x - prev.x) / 2;
                                        const cy2 = pt.y;
                                        return `${acc} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${pt.x} ${pt.y}`;
                                    }, '');

                                    const areaD = `${pathD} L ${points[points.length - 1].x} ${padding.top + chartH} L ${points[0].x} ${padding.top + chartH} Z`;

                                    return (
                                        <svg viewBox={`0 0 ${width} ${height}`} className="svc-chart-svg">
                                            <defs>
                                                <linearGradient id="svcGraphGrad" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="0%" stopColor="#d4a574" stopOpacity="0.45" />
                                                    <stop offset="60%" stopColor="#ba8b56" stopOpacity="0.15" />
                                                    <stop offset="100%" stopColor="#ba8b56" stopOpacity="0.0" />
                                                </linearGradient>
                                                <filter id="goldGlow" x="-20%" y="-20%" width="140%" height="140%">
                                                    <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#d4a574" floodOpacity="0.4" />
                                                </filter>
                                            </defs>

                                            {/* Horizontal Grid lines */}
                                            {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                                                const y = padding.top + chartH * (1 - ratio);
                                                const val = Math.round(maxVal * ratio);
                                                return (
                                                    <g key={idx}>
                                                        <line
                                                            x1={padding.left}
                                                            y1={y}
                                                            x2={width - padding.right}
                                                            y2={y}
                                                            stroke="rgba(242, 238, 231, 0.08)"
                                                            strokeDasharray="4 4"
                                                        />
                                                        <text
                                                            x={padding.left - 10}
                                                            y={y + 4}
                                                            fill="#797873"
                                                            fontSize="10"
                                                            fontFamily="IBM Plex Mono"
                                                            textAnchor="end"
                                                        >
                                                            ₹{val.toLocaleString('en-IN')}
                                                        </text>
                                                    </g>
                                                );
                                            })}

                                            <path d={areaD} fill="url(#svcGraphGrad)" />
                                            <path d={pathD} fill="none" stroke="#d4a574" strokeWidth="3" filter="url(#goldGlow)" />

                                            {points.map((pt, i) => (
                                                <g
                                                    key={i}
                                                    style={{ cursor: 'pointer' }}
                                                    onMouseEnter={() => setHoveredDataPoint(pt)}
                                                    onMouseLeave={() => setHoveredDataPoint(null)}
                                                >
                                                    <circle
                                                        cx={pt.x}
                                                        cy={pt.y}
                                                        r={hoveredDataPoint?.data.id === pt.data.id ? 7 : 4.5}
                                                        fill="#151617"
                                                        stroke="#f5e6d3"
                                                        strokeWidth="2.5"
                                                        style={{ transition: 'all 0.15s ease' }}
                                                    />
                                                    <text
                                                        x={pt.x}
                                                        y={padding.top + chartH + 22}
                                                        fill="#aaa9a4"
                                                        fontSize="10.5"
                                                        fontFamily="IBM Plex Mono"
                                                        textAnchor="middle"
                                                    >
                                                        {pt.data.date.slice(5)}
                                                    </text>
                                                </g>
                                            ))}

                                            {hoveredDataPoint && (
                                                <g transform={`translate(${Math.min(hoveredDataPoint.x + 10, width - 210)}, ${Math.max(hoveredDataPoint.y - 65, 10)})`}>
                                                    <rect
                                                        width="190"
                                                        height="58"
                                                        rx="10"
                                                        fill="#1a1a1d"
                                                        stroke="#d4a574"
                                                        strokeWidth="1"
                                                        filter="drop-shadow(0 6px 14px rgba(0,0,0,0.7))"
                                                    />
                                                    <text x="12" y="18" fill="#f5e6d3" fontSize="11" fontWeight="700" fontFamily="Outfit">
                                                        {hoveredDataPoint.data.title}
                                                    </text>
                                                    <text x="12" y="34" fill="#aaa9a4" fontSize="10" fontFamily="IBM Plex Mono">
                                                        {hoveredDataPoint.data.date} • +{hoveredDataPoint.data.quantity} units
                                                    </text>
                                                    <text x="12" y="48" fill="#4ade80" fontSize="11.5" fontWeight="700" fontFamily="IBM Plex Mono">
                                                        Value: ₹{hoveredDataPoint.val.toLocaleString('en-IN')}
                                                    </text>
                                                </g>
                                            )}
                                        </svg>
                                    );
                                })()}
                            </div>
                        </div>

                        {/* Stock History Table Section */}
                        <div className="svc-history-section">
                            <div className="svc-history-header">
                                <div>
                                    <h3>Stock Replenishment History Log</h3>
                                    <p>
                                        Detailed records of every stock injection, tracking the target card, timestamp, and added asset valuation.
                                    </p>
                                </div>

                                <div className="svc-table-filters">
                                    <input
                                        type="text"
                                        className="svc-search-input"
                                        placeholder="Search card or batch..."
                                        value={historySearch}
                                        onChange={(e) => setHistorySearch(e.target.value)}
                                    />

                                    <select
                                        className="svc-select"
                                        value={historyCategory}
                                        onChange={(e) => setHistoryCategory(e.target.value)}
                                    >
                                        <option value="All">All Categories</option>
                                        <option value="Royal">Royal</option>
                                        <option value="Floral">Floral</option>
                                        <option value="Scroll">Scroll</option>
                                        <option value="General">General</option>
                                    </select>

                                    <button className="svc-btn-add-stock" onClick={() => setAddStockModalOpen(true)}>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="16" height="16">
                                            <line x1="12" y1="5" x2="12" y2="19" />
                                            <line x1="5" y1="12" x2="19" y2="12" />
                                        </svg>
                                        <span>Log Stock Addition</span>
                                    </button>
                                </div>
                            </div>

                            <div className="svc-table-responsive">
                                <table className="svc-data-table">
                                    <thead>
                                        <tr>
                                            <th>Date</th>
                                            <th>Card Design</th>
                                            <th>Category</th>
                                            <th>Qty Added</th>
                                            <th>Unit Valuation</th>
                                            <th>Total Added Value</th>
                                            <th>Batch / Notes</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredHistory.length === 0 ? (
                                            <tr>
                                                <td colSpan="7" style={{ textAlign: 'center', padding: '36px', color: '#797873' }}>
                                                    No stock replenishment logs found.
                                                </td>
                                            </tr>
                                        ) : (
                                            filteredHistory.map((row) => (
                                                <tr key={row.id}>
                                                    <td style={{ fontFamily: 'var(--svc-font-mono)', fontSize: '12.5px', color: '#aaa9a4' }}>
                                                        {row.date}
                                                    </td>
                                                    <td style={{ fontWeight: 600 }}>{row.cardTitle}</td>
                                                    <td>
                                                        <span className="svc-category-badge">{row.category}</span>
                                                    </td>
                                                    <td className="svc-qty-added">+{row.quantity}</td>
                                                    <td style={{ fontFamily: 'var(--svc-font-mono)' }}>₹{row.unitPrice}</td>
                                                    <td className="svc-val-added">+₹{row.totalValue.toLocaleString('en-IN')}</td>
                                                    <td style={{ color: '#aaa9a4', fontSize: '12.5px' }}>{row.notes || '—'}</td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}

                {/* =========================================================
                   VIEW 3: INK STOCK & OFFSET PROCUREMENT
                   ========================================================= */}
                {activeTab === 'ink-stock' && (
                    <div>
                        <div className="svc-ink-intro-card">
                            <div className="svc-ink-intro-text">
                                <h3>Offset Printing Inks Direct Market Supply</h3>
                                <p>
                                    Select printing inks by pigment formulation and adjust your exact requirement in kg tins. Configure custom price tiers and directly confirm procurement into your inventory.
                                </p>
                            </div>
                            <button className="svc-btn-add-stock" onClick={() => setCartDrawerOpen(true)}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                                    <circle cx="9" cy="21" r="1" />
                                    <circle cx="20" cy="21" r="1" />
                                    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                                </svg>
                                <span>Open Cart ({cartTotals.totalItems})</span>
                            </button>
                        </div>

                        {/* Inks / Purchase History toggle */}
                        <div className="svc-ink-view-toggle">
                            <button
                                className={`svc-ink-view-btn ${inkView === 'inks' ? 'active' : ''}`}
                                onClick={() => setInkView('inks')}
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                                </svg>
                                <span>Inks</span>
                            </button>
                            <button
                                className={`svc-ink-view-btn ${inkView === 'history' ? 'active' : ''}`}
                                onClick={() => setInkView('history')}
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <circle cx="12" cy="12" r="10" />
                                    <polyline points="12 6 12 12 16 14" />
                                </svg>
                                <span>Purchase History</span>
                            </button>
                        </div>

                        {inkView === 'inks' ? (

                        <div className="svc-ink-grid">
                            {OFFSET_INKS.map((ink) => {
                                const currentQty = inkQuantities[ink.id] || 1;
                                const currentPrice = inkPrices[ink.id] || ink.basePrice;
                                const totalCost = currentQty * currentPrice;
                                const isAdded = addedFeedback[ink.id];

                                return (
                                    <div className="svc-ink-card" key={ink.id}>
                                        <div
                                            className="svc-ink-swatch-banner"
                                            style={{
                                                backgroundColor: ink.swatch,
                                                boxShadow: `inset 0 -20px 40px rgba(0,0,0,0.5)`,
                                            }}
                                        >
                                            <span
                                                className="svc-ink-swatch-pill"
                                                style={{ color: ink.textColor }}
                                            >
                                                {ink.type}
                                            </span>
                                        </div>

                                        <div className="svc-ink-details">
                                            <div>
                                                <div className="svc-ink-header-row">
                                                    <h4 className="svc-ink-name">{ink.name}</h4>
                                                    <span className="svc-ink-type-tag">{ink.finish}</span>
                                                </div>

                                                <p className="svc-ink-desc">{ink.desc}</p>

                                                <div className="svc-ink-spec-row">
                                                    <span>{ink.spec}</span>
                                                    <span>In Stock: {ink.stockKg} kg</span>
                                                </div>

                                                {/* Price Tier Control */}
                                                <div className="svc-ink-price-row">
                                                    <div>
                                                        <span className="svc-ink-price-lbl">Unit Price (₹ / {ink.unit}):</span>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                                                            <span style={{ color: '#d4a574', fontWeight: 600 }}>₹</span>
                                                            <input
                                                                type="number"
                                                                className="svc-search-input"
                                                                style={{ width: '85px', minWidth: 'unset', padding: '4px 8px', fontSize: '14px', fontFamily: 'var(--svc-font-mono)' }}
                                                                value={currentPrice}
                                                                onChange={(e) => handlePriceChange(ink.id, e.target.value)}
                                                            />
                                                        </div>
                                                    </div>

                                                    <div style={{ textAlign: 'right' }}>
                                                        <span className="svc-ink-price-lbl">Item Total:</span>
                                                        <div className="svc-ink-unit-price">₹{totalCost.toLocaleString('en-IN')}</div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Quantity Stepper & Add to Cart */}
                                            <div className="svc-ink-actions-bar">
                                                <div className="svc-qty-stepper">
                                                    <button className="svc-step-btn" onClick={() => handleQtyChange(ink.id, -1)}>
                                                        −
                                                    </button>
                                                    <input
                                                        type="number"
                                                        className="svc-qty-input"
                                                        value={currentQty}
                                                        onChange={(e) => handleCustomQtyChange(ink.id, e.target.value)}
                                                    />
                                                    <button className="svc-step-btn" onClick={() => handleQtyChange(ink.id, 1)}>
                                                        +
                                                    </button>
                                                </div>

                                                <button
                                                    className={`svc-btn-add-cart ${isAdded ? 'added' : ''}`}
                                                    onClick={() => handleAddToCart(ink)}
                                                >
                                                    {isAdded ? (
                                                        <>
                                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" width="16" height="16">
                                                                <polyline points="20 6 9 17 4 12" />
                                                            </svg>
                                                            <span>Added!</span>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                                                                <line x1="12" y1="5" x2="12" y2="19" />
                                                                <line x1="5" y1="12" x2="19" y2="12" />
                                                            </svg>
                                                            <span>Add to Cart</span>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        ) : (
                            <div className="svc-purchase-history-list">
                                {inkPurchaseHistory.length === 0 ? (
                                    <div className="svc-cart-empty">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                            <circle cx="12" cy="12" r="10" />
                                            <polyline points="12 6 12 12 16 14" />
                                        </svg>
                                        <p>No ink purchases placed yet.</p>
                                    </div>
                                ) : (
                                    inkPurchaseHistory.map((order) => (
                                        <div className="svc-purchase-order-card" key={order.orderId}>
                                            <div className="svc-purchase-order-header">
                                                <div>
                                                    <span className="svc-purchase-order-id">{order.orderId}</span>
                                                    <span className="svc-purchase-order-date">
                                                        {new Date(order.date).toLocaleDateString('en-IN', {
                                                            day: '2-digit',
                                                            month: 'short',
                                                            year: 'numeric',
                                                        })}
                                                    </span>
                                                </div>
                                                <span className="svc-purchase-order-total">
                                                    ₹{order.total.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                            <div className="svc-purchase-order-items">
                                                {order.items.map((item) => (
                                                    <div className="svc-purchase-order-item-row" key={item.id}>
                                                        <span
                                                            className="svc-purchase-item-swatch"
                                                            style={{ backgroundColor: item.swatch }}
                                                        />
                                                        <span className="svc-purchase-item-name">{item.name}</span>
                                                        <span className="svc-purchase-item-qty">
                                                            {item.quantity} {item.unit}s
                                                        </span>
                                                        <span className="svc-purchase-item-total">
                                                            ₹{item.lineTotal.toLocaleString('en-IN')}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* =========================================================
                   VIEW 4: SERVICE 3 - PAPER & BOARD STOCK
                   ========================================================= */}
                {activeTab === 'paper-stock' && (
                    <div>
                        <div className="svc-ink-intro-card">
                            <div className="svc-ink-intro-text">
                                <h3>Paper & Board Raw Substrate Inventory</h3>
                                <p>
                                    Essential card-manufacturing paper varieties, GSM calipers, and rigid boxboards configured for luxury Indian wedding stationery production.
                                </p>
                            </div>
                        </div>

                        <div className="svc-paper-grid">
                            {PAPER_STOCKS.map((paper) => (
                                <div className="svc-paper-card" key={paper.id}>
                                    <div>
                                        <div className="svc-paper-header">
                                            <h4 className="svc-paper-name">{paper.name}</h4>
                                            <span className="svc-gsm-tag">{paper.gsm}</span>
                                        </div>
                                        <p className="svc-paper-desc">{paper.desc}</p>
                                        <div className="svc-paper-meta-specs">
                                            <div><strong>Surface Texture:</strong> {paper.surface}</div>
                                            <div><strong>Package Size:</strong> {paper.packSize}</div>
                                            <div><strong>Standard Rate:</strong> ₹{paper.pricePerReam.toLocaleString('en-IN')}</div>
                                        </div>
                                    </div>

                                    <div>
                                        <div className="svc-paper-stock-stat">
                                            <span style={{ fontSize: '13px', color: '#aaa9a4' }}>Available Factory Stock:</span>
                                            <span className="svc-stock-badge">{paper.currentReams} In Warehouse</span>
                                        </div>
                                        <button
                                            className="svc-card-action-btn"
                                            onClick={() => showToast(`Replenishment request logged for ${paper.name}`)}
                                        >
                                            <span>Request Ream Order</span>
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </main>

            {/* =========================================================
               CART DRAWER COMPONENT
               ========================================================= */}
            {cartDrawerOpen && (
                <div className="svc-cart-backdrop" onClick={() => setCartDrawerOpen(false)}>
                    <div className="svc-cart-drawer" onClick={(e) => e.stopPropagation()}>
                        <div className="svc-cart-header">
                            <h3>Ink Procurement Cart ({cartTotals.totalItems})</h3>
                            <button className="svc-cart-close-btn" onClick={() => setCartDrawerOpen(false)}>
                                ✕
                            </button>
                        </div>

                        <div className="svc-cart-items-list">
                            {cart.length === 0 ? (
                                <div className="svc-cart-empty">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                        <circle cx="9" cy="21" r="1" />
                                        <circle cx="20" cy="21" r="1" />
                                        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                                    </svg>
                                    <p>Your procurement cart is empty.</p>
                                    <button className="svc-btn-add-stock" onClick={() => { setCartDrawerOpen(false); setActiveTab('ink-stock'); }}>
                                        Browse Inks
                                    </button>
                                </div>
                            ) : (
                                cart.map((item) => (
                                    <div className="svc-cart-item-row" key={item.id}>
                                        <div className="svc-cart-item-info">
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                                                <span style={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: item.swatch, display: 'inline-block' }} />
                                                <h5 className="svc-cart-item-name">{item.name}</h5>
                                            </div>
                                            <span className="svc-cart-item-price-unit">
                                                ₹{item.unitPrice} × {item.quantity} {item.unit}s
                                            </span>
                                        </div>

                                        <div className="svc-cart-item-actions">
                                            <div className="svc-qty-stepper" style={{ transform: 'scale(0.9)' }}>
                                                <button className="svc-step-btn" onClick={() => handleUpdateCartItemQty(item.id, -1)}>
                                                    −
                                                </button>
                                                <span style={{ padding: '0 8px', fontFamily: 'var(--svc-font-mono)', fontSize: '13px' }}>
                                                    {item.quantity}
                                                </span>
                                                <button className="svc-step-btn" onClick={() => handleUpdateCartItemQty(item.id, 1)}>
                                                    +
                                                </button>
                                            </div>

                                            <span className="svc-cart-item-total">₹{item.lineTotal.toLocaleString('en-IN')}</span>

                                            <button className="svc-cart-remove-btn" onClick={() => handleRemoveFromCart(item.id)} title="Remove">
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="16" height="16">
                                                    <polyline points="3 6 5 6 21 6" />
                                                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                                </svg>
                                            </button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        {cart.length > 0 && (
                            <div className="svc-cart-footer">
                                <div className="svc-cart-calc-row">
                                    <span>Procurement Subtotal:</span>
                                    <span style={{ fontFamily: 'var(--svc-font-mono)' }}>₹{cartTotals.subtotal.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="svc-cart-calc-row">
                                    <span>Applicable GST (18%):</span>
                                    <span style={{ fontFamily: 'var(--svc-font-mono)' }}>₹{cartTotals.gstTax.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="svc-cart-calc-row">
                                    <span>Express Press Delivery:</span>
                                    <span style={{ fontFamily: 'var(--svc-font-mono)', color: cartTotals.shipping === 0 ? '#4ade80' : 'inherit' }}>
                                        {cartTotals.shipping === 0 ? 'FREE' : `₹${cartTotals.shipping}`}
                                    </span>
                                </div>

                                <div className="svc-cart-total-row">
                                    <span>Total Payable:</span>
                                    <span className="svc-cart-total-val">₹{cartTotals.total.toLocaleString('en-IN')}</span>
                                </div>

                                <button className="svc-btn-confirm-purchase" onClick={handleConfirmPurchase}>
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="18" height="18">
                                        <polyline points="20 6 9 17 4 12" />
                                    </svg>
                                    <span>Confirm Purchase Order</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* =========================================================
               ORDER CONFIRMATION RECEIPT MODAL
               ========================================================= */}
            {orderConfirmedModal && (
                <div className="svc-modal-overlay">
                    <div className="svc-modal-box">
                        <div className="svc-modal-header">
                            <h3 style={{ color: '#4ade80', display: 'flex', alignItems: 'center', gap: 8 }}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" width="22" height="22">
                                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                                    <polyline points="22 4 12 14.01 9 11.01" />
                                </svg>
                                <span>Purchase Confirmed!</span>
                            </h3>
                            <button className="svc-cart-close-btn" onClick={() => setOrderConfirmedModal(null)}>✕</button>
                        </div>

                        <p style={{ color: '#aaa9a4', fontSize: '13.5px', marginBottom: 16 }}>
                            Your offset ink purchase order has been confirmed and scheduled for delivery to Sabari Press Facilities.
                        </p>

                        <div className="svc-card-meta-list">
                            <div className="svc-meta-row">
                                <span className="svc-meta-label">Purchase Order ID:</span>
                                <span className="svc-meta-value" style={{ color: '#d4a574' }}>{orderConfirmedModal.orderId}</span>
                            </div>
                            <div className="svc-meta-row">
                                <span className="svc-meta-label">Items Ordered:</span>
                                <span className="svc-meta-value">{orderConfirmedModal.items.length} varieties</span>
                            </div>
                            <div className="svc-meta-row">
                                <span className="svc-meta-label">Total Amount Billed:</span>
                                <span className="svc-meta-value" style={{ color: '#4ade80', fontSize: '15px' }}>
                                    ₹{orderConfirmedModal.total.toLocaleString('en-IN')}
                                </span>
                            </div>
                        </div>

                        <div className="svc-modal-footer">
                            <button className="svc-btn-submit" onClick={() => setOrderConfirmedModal(null)}>
                                Close & Return to Services
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* =========================================================
               QUICK ADD STOCK MODAL (SERVICE 1)
               ========================================================= */}
            {addStockModalOpen && (
                <div className="svc-modal-overlay" onClick={() => setAddStockModalOpen(false)}>
                    <div className="svc-modal-box" onClick={(e) => e.stopPropagation()}>
                        <div className="svc-modal-header">
                            <h3>Log Stock Addition</h3>
                            <button className="svc-cart-close-btn" onClick={() => setAddStockModalOpen(false)}>✕</button>
                        </div>

                        <form onSubmit={handleQuickAddStockSubmit}>
                            <div className="svc-form-group">
                                <label>Wedding Card Name / Design Title:</label>
                                <input
                                    type="text"
                                    className="svc-form-input"
                                    placeholder="e.g. Golden Royal Invitation"
                                    value={addStockForm.cardTitle}
                                    onChange={(e) => setAddStockForm({ ...addStockForm, cardTitle: e.target.value })}
                                    required
                                />
                            </div>

                            <div className="svc-form-group">
                                <label>Design Category:</label>
                                <select
                                    className="svc-form-input"
                                    value={addStockForm.category}
                                    onChange={(e) => setAddStockForm({ ...addStockForm, category: e.target.value })}
                                >
                                    <option value="Royal">Royal</option>
                                    <option value="Floral">Floral</option>
                                    <option value="Scroll">Scroll</option>
                                    <option value="Traditional">Traditional</option>
                                    <option value="Modern">Modern</option>
                                    <option value="Luxury">Luxury</option>
                                </select>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                                <div className="svc-form-group">
                                    <label>Quantity Added (cards):</label>
                                    <input
                                        type="number"
                                        min="1"
                                        className="svc-form-input"
                                        placeholder="e.g. 100"
                                        value={addStockForm.quantity}
                                        onChange={(e) => setAddStockForm({ ...addStockForm, quantity: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="svc-form-group">
                                    <label>Unit Cost (₹ / card):</label>
                                    <input
                                        type="number"
                                        min="1"
                                        step="0.5"
                                        className="svc-form-input"
                                        placeholder="e.g. 45"
                                        value={addStockForm.unitPrice}
                                        onChange={(e) => setAddStockForm({ ...addStockForm, unitPrice: e.target.value })}
                                        required
                                    />
                                </div>
                            </div>

                            {addStockForm.quantity && addStockForm.unitPrice && (
                                <div style={{ background: 'rgba(74, 222, 128, 0.1)', border: '1px solid rgba(74, 222, 128, 0.3)', borderRadius: 10, padding: '10px 14px', marginBottom: 16 }}>
                                    <span style={{ fontSize: '13px', color: '#4ade80' }}>
                                        Added Investment Value: <strong>+₹{(parseInt(addStockForm.quantity, 10) * parseFloat(addStockForm.unitPrice)).toLocaleString('en-IN')}</strong>
                                    </span>
                                </div>
                            )}

                            <div className="svc-form-group">
                                <label>Batch Replenishment Notes (optional):</label>
                                <input
                                    type="text"
                                    className="svc-form-input"
                                    placeholder="e.g. Gold leaf stock batch #24"
                                    value={addStockForm.notes}
                                    onChange={(e) => setAddStockForm({ ...addStockForm, notes: e.target.value })}
                                />
                            </div>

                            <div className="svc-modal-footer">
                                <button type="button" className="svc-btn-cancel" onClick={() => setAddStockModalOpen(false)}>
                                    Cancel
                                </button>
                                <button type="submit" className="svc-btn-submit">
                                    Confirm Stock Addition
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}