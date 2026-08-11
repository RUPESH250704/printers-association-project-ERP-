import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './WeddingCards.css';

/* ---- Sample seed data ---- */
const INITIAL_CARDS = [
    {
        id: 1,
        title: 'Royal Elegance Invite',
        description: 'A luxurious gold-foil embossed invitation card with traditional motifs and a royal finish.',
        price: 45,
        stock: 120,
        image: '',
    },
    {
        id: 2,
        title: 'Floral Dream Card',
        description: 'Pastel watercolor florals with modern calligraphy on premium textured paper.',
        price: 32,
        stock: 5,
        image: '',
    },
    {
        id: 3,
        title: 'Classic Cream Scroll',
        description: 'Scroll-style invitation with satin ribbon, printed on thick ivory cardstock.',
        price: 68,
        stock: 0,
        image: '',
    },
];

function WeddingCards() {
    const navigate = useNavigate();
    const [cards, setCards] = useState(INITIAL_CARDS);
    const [modalOpen, setModalOpen] = useState(false);

    /* ---- New-card form state ---- */
    const [form, setForm] = useState({
        title: '',
        description: '',
        price: '',
        stock: '',
    });
    const [imagePreview, setImagePreview] = useState('');
    const [imageFile, setImageFile] = useState(null);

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

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!form.title.trim()) return;

        const newCard = {
            id: Date.now(),
            title: form.title.trim(),
            description: form.description.trim(),
            price: parseFloat(form.price) || 0,
            stock: parseInt(form.stock, 10) || 0,
            image: imagePreview,
        };

        setCards([newCard, ...cards]);
        setForm({ title: '', description: '', price: '', stock: '' });
        setImagePreview('');
        setImageFile(null);
        setModalOpen(false);
    };

    const handleDelete = (id) => {
        setCards(cards.filter((c) => c.id !== id));
    };

    const stockLabel = (qty) => {
        if (qty <= 0) return { text: 'Out of stock', cls: 'out-of-stock' };
        if (qty <= 10) return { text: `Low stock (${qty})`, cls: 'low-stock' };
        return { text: `In stock (${qty})`, cls: 'in-stock' };
    };

    return (
        <div className="wc-page">
            {/* ===== Navbar ===== */}
            <header className="wc-topbar">
                <div className="wc-topbar-brand">
                    {/* Simple decorative icon */}
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.501 5.501 0 1 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" />
                    </svg>
                    Print Hub ERP
                </div>

                <div className="wc-topbar-actions">
                    <button className="wc-btn-add" onClick={() => setModalOpen(true)}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        <span>Add Wedding Card</span>
                    </button>

                    <button className="wc-btn-logout" onClick={() => navigate('/login')}>
                        Logout
                    </button>
                </div>
            </header>

            {/* ===== Body ===== */}
            <main className="wc-body">
                <h1 className="wc-heading">Wedding Cards</h1>
                <p className="wc-subheading">Manage your wedding card inventory — view, add, or remove cards.</p>

                <div className="wc-grid">
                    {cards.length === 0 ? (
                        <div className="wc-empty">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                <circle cx="8.5" cy="8.5" r="1.5" />
                                <polyline points="21 15 16 10 5 21" />
                            </svg>
                            <p>No wedding cards yet. Click "Add Wedding Card" to get started.</p>
                        </div>
                    ) : (
                        cards.map((card) => {
                            const stock = stockLabel(card.stock);
                            return (
                                <div className="wc-card" key={card.id}>
                                    <button
                                        className="wc-card-delete"
                                        title="Remove card"
                                        onClick={() => handleDelete(card.id)}
                                    >
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <line x1="18" y1="6" x2="6" y2="18" />
                                            <line x1="6" y1="6" x2="18" y2="18" />
                                        </svg>
                                    </button>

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
                                    </div>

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
            </main>

            {/* ===== Add Wedding Card Modal ===== */}
            {modalOpen && (
                <div className="wc-modal-overlay" onClick={() => setModalOpen(false)}>
                    <div className="wc-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="wc-modal-header">
                            <h2>Add Wedding Card</h2>
                            <button className="wc-modal-close" onClick={() => setModalOpen(false)}>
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
                                    <img src={imagePreview} alt="preview" className="wc-img-preview" />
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

                            {/* Title */}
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

                            {/* Price & Stock */}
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
                                    <label>Stock</label>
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
                                Save Wedding Card
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default WeddingCards;
