import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import WeddingCeremonyScene from './WeddingCeremonyScene';
import useScrollReveal from './useScrollReveal';
import ThreeDPhotoCarousel from '@/components/ui/3d-carousel';
import CAROUSEL_CARDS from '@/assets/cards';
import WarpText from './WarpText';
import { addStockRecord } from '../services/stockHistoryStore';
import { addOrder } from '../orders/ordersStore';
import { verifyPin } from '../settings/settingsStore';
import './WeddingCards.css';

/* ---- Sample seed data ---- */
const INITIAL_CARDS = [
    {
        id: 1,
        title: 'Royal Elegance Invite',
        category: 'Royal',
        description: 'A luxurious gold-foil embossed invitation card with traditional motifs and a royal finish.',
        price: 45,
        stock: 120,
        image: '',
    },
    {
        id: 2,
        title: 'Floral Dream Card',
        category: 'Floral',
        description: 'Pastel watercolor florals with modern calligraphy on premium textured paper.',
        price: 32,
        stock: 5,
        image: '',
    },
    {
        id: 3,
        title: 'Classic Cream Scroll',
        category: 'Scroll',
        description: 'Scroll-style invitation with satin ribbon, printed on thick ivory cardstock.',
        price: 68,
        stock: 0,
        image: '',
    },
];

const PREDEFINED_CATEGORIES = ['Royal', 'Floral', 'Scroll', 'Traditional', 'Modern', 'Minimalist', 'Luxury'];
const DEFAULT_PIN = '1234';

const getTodayDate = () => {
    const today = new Date();
    return today.toISOString().split('T')[0];
};

function useScrollY() {
    const [scrollY, setScrollY] = useState(0);

    useEffect(() => {
        let ticking = false;
        const handleScroll = () => {
            if (ticking) return;
            window.requestAnimationFrame(() => {
                setScrollY(window.scrollY);
                ticking = false;
            });
            ticking = true;
        };
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    return scrollY;
}

function WeddingCards() {
    const navigate = useNavigate();
    const [cards, setCards] = useState(INITIAL_CARDS);
    const scrollY = useScrollY();

    /* ---- Mode & PIN States ---- */
    const [isCustomerView, setIsCustomerView] = useState(false);
    const [pinModalOpen, setPinModalOpen] = useState(false);
    const [pinInput, setPinInput] = useState('');
    const [pinError, setPinError] = useState('');
    const pinSlotRefs = useRef([]);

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

    const gridRef = useScrollReveal([filteredCards.length, selectedCategoryFilter]);

    /* ---- Form & PIN Handlers ---- */
    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
    };

    const handleImageChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            setImageFile(file);
            const reader = new FileReader();
            reader.onloadend = () => setImagePreview(reader.result);
            reader.readAsDataURL(file);
        }
    };

    const handlePinSubmit = (e) => {
        e.preventDefault();
        if (verifyPin(pinInput)) {
            const nextMode = !isCustomerView;
            setIsCustomerView(nextMode);
            setPinModalOpen(false);
            setPinInput('');
            setPinError('');
            showToast(nextMode ? 'Entered Customer Display Mode' : 'Exited Customer Display Mode (Admin Mode)');
        } else {
            setPinError('Incorrect PIN. Please try again.');
        }
    };

    const handlePinSlotChange = (index, value) => {
        const digits = value.replace(/\D/g, '');
        if (!digits) {
            setPinInput((current) => current.slice(0, index) + current.slice(index + 1));
            setPinError('');
            return;
        }

        const nextPin = index === 0 && digits.length > 1
            ? digits.slice(0, 4)
            : `${pinInput.slice(0, index)}${digits[0]}${pinInput.slice(index + 1)}`.slice(0, 4);
        setPinInput(nextPin);
        setPinError('');
        pinSlotRefs.current[Math.min(index + digits.length, 3)]?.focus();
    };

    const handlePinSlotKeyDown = (index, event) => {
        if (event.key === 'Backspace' && !pinInput[index] && index > 0) {
            pinSlotRefs.current[index - 1]?.focus();
        }
    };

    const handleOpenAddModal = () => {
        setEditingCardId(null);
        setCurrentStock(0);
        setForm({ title: '', category: '', description: '', price: '', stock: '', addStock: '' });
        setImagePreview('');
        setImageFile(null);
        setModalOpen(true);
    };

    const handleOpenEditModal = (card) => {
        setEditingCardId(card.id);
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

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!form.title.trim()) return;

        const addedUnits = parseInt(form.addStock, 10);
        const hasAddStock = form.addStock !== '' && !isNaN(addedUnits);
        const finalStock = editingCardId
            ? (hasAddStock ? Math.max(0, currentStock + addedUnits) : (parseInt(form.stock, 10) || 0))
            : (parseInt(form.stock, 10) || 0);

            if (editingCardId) {
                if (hasAddStock && addedUnits > 0) {
                    addStockRecord({
                        cardId: editingCardId,
                        cardTitle: form.title.trim(),
                        category: form.category.trim() || 'General',
                        quantity: addedUnits,
                        unitPrice: parseFloat(form.price) || 0,
                        notes: 'Restocked from Wedding Cards inventory',
                    });
                }
                setCards((prev) =>
                    prev.map((c) =>
                    c.id === editingCardId
                        ? {
                                  ...c,
                                  title: form.title.trim(),
                                  category: form.category.trim(),
                                  description: form.description.trim(),
                                  price: parseFloat(form.price) || 0,
                                  stock: finalStock,
                                  image: imagePreview,
                              }
                        : c
                )
            );
            showToast(`Card updated successfully! Stock: ${finalStock}`);
        } else {
            const newCard = {
                id: Date.now(),
                title: form.title.trim(),
                category: form.category.trim(),
                description: form.description.trim(),
                price: parseFloat(form.price) || 0,
                stock: finalStock,
                image: imagePreview,
            };
            if (finalStock > 0) {
                addStockRecord({
                    cardId: newCard.id,
                    cardTitle: newCard.title,
                    category: newCard.category || 'General',
                    quantity: finalStock,
                    unitPrice: newCard.price,
                    notes: 'Initial card creation stock',
                });
            }
            setCards((prev) => [newCard, ...prev]);
            showToast('New card added successfully!');
        }

        handleCloseModal();
    };

    const handleDelete = (id) => {
        setCards((prev) => prev.filter((c) => c.id !== id));
        showToast('Card removed.');
    };

    /* ---- Order Modal Handlers ---- */
    const handleOpenOrderModal = (card) => {
        setOrderingCard(card);
        setOrderForm({
            quantity: 1,
            price: card.price ? card.price : '',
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

    const handleOrderChange = (e) => {
        setOrderForm({ ...orderForm, [e.target.name]: e.target.value });
    };

    const handleAttachmentChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            setOrderForm({
                ...orderForm,
                attachmentName: file.name,
                attachmentFile: file,
            });
        }
    };

    // Auto-calculated totals for the order form (re-derived on every render)
    const orderQuantityNum = parseInt(orderForm.quantity, 10) || 0;
    const orderPriceNum = parseFloat(orderForm.price) || 0;
    const orderAdvanceNum = parseFloat(orderForm.advanceAmount) || 0;
    const orderTotalAmount = orderQuantityNum * orderPriceNum;
    const orderRemainingAmount = Math.max(0, orderTotalAmount - orderAdvanceNum);

    const handleOrderSubmit = (e) => {
        e.preventDefault();

        addOrder({
            cardId: orderingCard?.id,
            cardTitle: orderingCard?.title,
            cardImage: orderingCard?.image,
            quantity: orderQuantityNum,
            colorType: orderForm.colorType,
            agreedPrice: orderPriceNum,
            totalAmount: orderTotalAmount,
            advanceAmount: orderAdvanceNum,
            remainingAmount: orderRemainingAmount,
            dateOrdered: orderForm.dateOrdered,
            expectedDeliveryDate: orderForm.expectedDeliveryDate,
            description: orderForm.description,
            attachmentName: orderForm.attachmentName,
        });

        showToast(`Order placed successfully for "${orderingCard?.title}"! Track it from the Orders page.`);
        setOrderModalOpen(false);
        setOrderingCard(null);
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
            {/* Notification Toast */}
            {toastMessage && <div className="wc-toast">{toastMessage}</div>}

            {/* ===== Navbar ===== */}
            <header className="wc-topbar">
                <div className="wc-topbar-brand">
                    <div className="wc-logo-wrapper" title="Sabari ERP">
                        <svg className="wc-sabari-emblem" viewBox="0 0 50 52" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <defs>
                                <linearGradient id="sabariGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor="#faf2e6" />
                                    <stop offset="40%" stopColor="#e5c39c" />
                                    <stop offset="100%" stopColor="#ba8b56" />
                                </linearGradient>
                                <linearGradient id="sabariDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                                    <stop offset="0%" stopColor="#ad7d49" />
                                    <stop offset="100%" stopColor="#57381b" />
                                </linearGradient>
                            </defs>
                            <path d="M25 4 L45 16 V38 L25 50 L5 38 V16 Z" stroke="url(#sabariGoldGrad)" strokeWidth="3.5" strokeLinejoin="round" fill="none" />
                            <path d="M34 15 C34 15 16 15 16 23 C16 31 34 29 34 37 C34 43 16 43 16 43" stroke="url(#sabariGoldGrad)" strokeWidth="4" strokeLinecap="round" fill="none" />
                            <rect x="33" y="19" width="2" height="4" rx="0.5" fill="url(#sabariGoldGrad)" />
                            <rect x="37" y="16" width="2" height="7" rx="0.5" fill="url(#sabariGoldGrad)" />
                            <rect x="41" y="13" width="2" height="10" rx="0.5" fill="url(#sabariGoldGrad)" />
                            <path d="M16 38 L25 43 L34 38 L25 33 Z" fill="url(#sabariGoldGrad)" opacity="0.9" />
                            <path d="M16 38 L25 43 V48 L16 43 Z" fill="url(#sabariDarkGrad)" />
                            <path d="M25 43 L34 38 V43 L25 48 Z" fill="url(#sabariGoldGrad)" />
                        </svg>

                        <div className="wc-brand-text-container">
                            <div className="wc-brand-title">SABARI</div>
                            <div className="wc-brand-tagline">INVENTORY • ORDERS • ANALYTICS</div>
                        </div>
                    </div>
                    {isCustomerView && <span className="wc-badge-customer">Customer Catalog</span>}
                </div>

                <div className="wc-topbar-actions">
                    {!isCustomerView ? (
                        <>
                            <button className="wc-btn-display" onClick={() => setPinModalOpen(true)}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                    <circle cx="12" cy="12" r="3" />
                                </svg>
                                <span>Display Cards</span>
                            </button>

                            <button className="wc-btn-add" onClick={handleOpenAddModal}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="12" y1="5" x2="12" y2="19" />
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                </svg>
                                <span>Add Wedding Card</span>
                            </button>
                        </>
                    ) : (
                        <button className="wc-btn-admin-mode" onClick={() => setPinModalOpen(true)}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </svg>
                            <span>Exit Customer View</span>
                        </button>
                    )}

                    {/* Profile Dropdown */}
                    {!isCustomerView && <div className="wc-profile-container" ref={profileRef}>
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
                    </div>}
                </div>
            </header>

            {/* ===== Body ===== */}
            <main className="wc-body">
                {/* Hero Section with Title on Left & 3D Carousel on Right */}
                <div className="wc-hero-section">
                    <div
                        className="wc-hero-text"
                        style={{ transform: `translateY(${Math.min(scrollY * 0.12, 40)}px)`, opacity: 1 - Math.min(scrollY / 420, 0.6) }}
                    >
                        <span className="wc-eyebrow">{isCustomerView ? 'The Collection' : 'Inventory Console'}</span>
                        <div className="wc-warp-heading-container">
                            <WarpText
                                text={isCustomerView ? "Wedding Cards\nCatalog" : "Wedding Cards\nInventory"}
                                color="#f5e6d3"
                                warpStrength={0.08}
                                warpScale={1.7}
                                speed={0.55}
                                pointerInfluence={0.42}
                                pointerStrength={0.38}
                                refraction={0.018}
                                ripple
                                fontSize={84}
                                fontWeight={800}
                                style={{ height: '200px', width: '100%' }}
                                fontFamily="'Outfit', sans-serif"
                                letterSpacing={-0.035}
                                lineHeight={0.96}
                                align="left"
                            />
                        </div>
                        <p className="wc-subheading">
                            {isCustomerView
                                ? 'Browse our exclusive wedding card collections and place your order.'
                                : 'Manage your wedding card inventory — view, add, edit, or remove cards.'}
                        </p>
                    </div>

                    <div className="wc-hero-carousel-container">
                        <ThreeDPhotoCarousel
                            images={CAROUSEL_CARDS}
                            height={310}
                        />
                    </div>
                </div>

                {/* ===== Category Filter Bar ===== */}
                <div className="wc-filter-bar">
                    <span className="wc-filter-label">Filter by Category:</span>
                    <div className="wc-filter-pills">
                        {availableCategories.map((cat) => (
                            <button
                                key={cat}
                                className={`wc-filter-pill ${selectedCategoryFilter === cat ? 'active' : ''}`}
                                onClick={() => setSelectedCategoryFilter(cat)}
                            >
                                {cat}
                            </button>
                        ))}
                    </div>
                </div>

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
                        filteredCards.map((card, index) => {
                            const stock = stockLabel(card.stock);
                            return (
                                <div
                                    className="wc-card"
                                    key={card.id}
                                    data-reveal
                                    style={{ transitionDelay: `${(index % 6) * 70}ms` }}
                                >
                                    {/* Edit / Delete overlay buttons (Admin mode only) */}
                                    {!isCustomerView && (
                                        <div className="wc-card-actions">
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
                                            <button
                                                className="wc-card-action-btn wc-card-delete"
                                                title="Remove card"
                                                onClick={() => handleDelete(card.id)}
                                            >
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                    <line x1="18" y1="6" x2="6" y2="18" />
                                                    <line x1="6" y1="6" x2="18" y2="18" />
                                                </svg>
                                            </button>
                                        </div>
                                    )}

                                    <div className="wc-card-img-wrap">
                                        {card.image ? (
                                            <img src={card.image} alt={card.title} />
                                        ) : (
                                            <svg className="wc-card-placeholder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                                <circle cx="8.5" cy="8.5" r="1.5" />
                                                <polyline points="21 15 16 10 5 21" />
                                            </svg>
                                        )}
                                        {card.category && (
                                            <span className="wc-card-category-badge">{card.category}</span>
                                        )}
                                    </div>

                                    <div className="wc-card-body">
                                        <h3 className="wc-card-title">{card.title}</h3>
                                        <p className="wc-card-desc">{card.description || 'No description provided.'}</p>

                                        {/* Price & Stock hidden in Customer mode */}
                                        {!isCustomerView ? (
                                            <div className="wc-card-meta">
                                                <span className="wc-card-price">₹{card.price.toFixed(2)}</span>
                                                <span className={`wc-card-stock ${stock.cls}`}>
                                                    <span className="wc-card-stock-dot" />
                                                    {stock.text}
                                                </span>
                                            </div>
                                        ) : (
                                            <div className="wc-card-customer-actions">
                                                <button
                                                    className="wc-btn-order"
                                                    onClick={() => handleOpenOrderModal(card)}
                                                >
                                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                        <circle cx="9" cy="21" r="1" />
                                                        <circle cx="20" cy="21" r="1" />
                                                        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                                                    </svg>
                                                    Order Now
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </main>

            {/* ===== PIN Modal ===== */}
            {pinModalOpen && (
                <div className="wc-modal-overlay" onClick={() => { setPinModalOpen(false); setPinInput(''); setPinError(''); }}>
                    <div className="wc-pin-modal-dark" onClick={(e) => e.stopPropagation()}>
                        <div className="wc-modal-header">
                            <h2>Enter Security PIN</h2>
                            <button className="wc-modal-close wc-modal-close--dark" onClick={() => { setPinModalOpen(false); setPinInput(''); setPinError(''); }}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                            </button>
                        </div>

                        <form className="wc-modal-body" onSubmit={handlePinSubmit}>
                            <p className="wc-pin-hint">
                                {isCustomerView
                                    ? 'Enter PIN to exit Customer Display Mode and switch to Admin Mode'
                                    : 'Enter PIN to access Customer Display Mode'}
                            </p>
                            <div className="wc-otp-field">
                                <label className="wc-otp-label">Enter 4-digit PIN</label>
                                <div className="wc-otp-group" role="group" aria-label="Enter 4-digit PIN">
                                    {[0, 1, 2, 3].map((index) => (
                                        <input
                                            key={index}
                                            id={`pin-slot-${index}`}
                                            ref={(element) => { pinSlotRefs.current[index] = element; }}
                                            className={`wc-otp-slot${pinInput[index] ? ' wc-otp-slot--filled' : ''}`}
                                            type="password"
                                            inputMode="numeric"
                                            maxLength={index === 0 ? 4 : 1}
                                            value={pinInput[index] || ''}
                                            onChange={(e) => handlePinSlotChange(index, e.target.value)}
                                            onKeyDown={(e) => handlePinSlotKeyDown(index, e)}
                                            autoFocus={index === 0}
                                            aria-label={`PIN digit ${index + 1}`}
                                        />
                                    ))}
                                </div>
                                {pinError && <span className="wc-pin-error">{pinError}</span>}
                            </div>
                            <button type="submit" className="wc-btn-submit">
                                {isCustomerView ? 'Verify & Exit Customer View' : 'Verify & Display Cards'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* ===== Add / Edit Wedding Card Modal ===== */}
            {modalOpen && (
                <div className="wc-modal-overlay" onClick={handleCloseModal}>
                    <div className="wc-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="wc-modal-header">
                            <h2>{editingCardId ? 'Edit Wedding Card' : 'Add Wedding Card'}</h2>
                            <button className="wc-modal-close" onClick={handleCloseModal}>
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
                                            onClick={() => setImagePreview('')}
                                        >
                                            Change Image
                                        </button>
                                    </div>
                                ) : (
                                    <div className="wc-img-upload">
                                        <input type="file" accept="image/*" onChange={handleImageChange} />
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
                                        type="text"
                                        name="title"
                                        placeholder="e.g. Royal Elegance Invite"
                                        value={form.title}
                                        onChange={handleChange}
                                        required
                                    />
                                </div>

                                <div className="wc-field">
                                    <label>Category</label>
                                    <input
                                        type="text"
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
                                            type="number"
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
                                            type="number"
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
                                                type="number"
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
                                                name="addStock"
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
                                                type="number"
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
                                    name="description"
                                    placeholder="Brief description of the wedding card…"
                                    value={form.description}
                                    onChange={handleChange}
                                />
                            </div>

                            <button type="submit" className="wc-btn-submit">
                                {editingCardId ? 'Update Wedding Card' : 'Save Wedding Card'}
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* ===== Customer Order Modal ===== */}
            {orderModalOpen && orderingCard && (
                <div className="wc-modal-overlay" onClick={() => setOrderModalOpen(false)}>
                    <div className="wc-modal wc-order-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="wc-modal-header">
                            <h2>Place Order - {orderingCard.title}</h2>
                            <button className="wc-modal-close" onClick={() => setOrderModalOpen(false)}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                            </button>
                        </div>

                        <form className="wc-modal-body" onSubmit={handleOrderSubmit}>
                            {/* Quantity & Price */}
                            <div className="wc-field-row">
                                <div className="wc-field">
                                    <label>Quantity</label>
                                    <input
                                        type="number"
                                        name="quantity"
                                        min="1"
                                        value={orderForm.quantity}
                                        onChange={handleOrderChange}
                                        required
                                    />
                                </div>
                                <div className="wc-field">
                                    <label>Agreed Price (₹ / unit)</label>
                                    <input
                                        type="number"
                                        name="price"
                                        placeholder="Enter price"
                                        min="0"
                                        step="0.01"
                                        value={orderForm.price}
                                        onChange={handleOrderChange}
                                    />
                                </div>
                            </div>

                            {/* Color Type & Auto-Calculated Total Amount */}
                            <div className="wc-field-row">
                                <div className="wc-field">
                                    <label>Print Color Type</label>
                                    <select
                                        name="colorType"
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
                                        type="text"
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
                                        type="number"
                                        name="advanceAmount"
                                        placeholder="e.g. 500"
                                        min="0"
                                        step="0.01"
                                        value={orderForm.advanceAmount}
                                        onChange={handleOrderChange}
                                    />
                                </div>
                                <div className="wc-field">
                                    <label>Remaining Amount (₹)</label>
                                    <input
                                        type="text"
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
                                        type="date"
                                        name="dateOrdered"
                                        value={orderForm.dateOrdered}
                                        onChange={handleOrderChange}
                                        required
                                    />
                                </div>
                                <div className="wc-field">
                                    <label>Expected Delivery Date</label>
                                    <input
                                        type="date"
                                        name="expectedDeliveryDate"
                                        value={orderForm.expectedDeliveryDate}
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
                                    name="description"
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
                                            onClick={() => setOrderForm({ ...orderForm, attachmentName: '', attachmentFile: null })}
                                        >
                                            ×
                                        </button>
                                    </div>
                                )}
                            </div>

                            <button type="submit" className="wc-btn-submit wc-btn-order-submit">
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