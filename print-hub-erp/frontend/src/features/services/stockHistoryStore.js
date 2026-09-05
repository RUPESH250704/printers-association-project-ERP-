// LocalStorage keys
const STOCK_HISTORY_KEY = 'sabari_stock_history';
const INK_PURCHASES_KEY = 'sabari_ink_purchases';

// Pre-seeded realistic history data so the investment graph starts with meaningful visual curves
const INITIAL_STOCK_HISTORY = [
    {
        id: 'sh-101',
        cardId: 1,
        cardTitle: 'Golden Royal Invitation',
        category: 'Royal',
        quantity: 200,
        unitPrice: 45,
        totalValue: 9000,
        date: '2026-08-10',
        notes: 'Initial festival batch replenishment',
    },
    {
        id: 'sh-102',
        cardId: 2,
        cardTitle: 'Floral Dream Card',
        category: 'Floral',
        quantity: 150,
        unitPrice: 32,
        totalValue: 4800,
        date: '2026-08-15',
        notes: 'Spring wedding catalog restock',
    },
    {
        id: 'sh-103',
        cardId: 3,
        cardTitle: 'Classic Cream Scroll',
        category: 'Scroll',
        quantity: 100,
        unitPrice: 68,
        totalValue: 6800,
        date: '2026-08-20',
        notes: 'Luxury satin roll supply restock',
    },
    {
        id: 'sh-104',
        cardId: 1,
        cardTitle: 'Golden Royal Invitation',
        category: 'Royal',
        quantity: 120,
        unitPrice: 45,
        totalValue: 5400,
        date: '2026-08-26',
        notes: 'Pre-season surge order stock',
    },
    {
        id: 'sh-105',
        cardId: 2,
        cardTitle: 'Floral Dream Card',
        category: 'Floral',
        quantity: 80,
        unitPrice: 32,
        totalValue: 2560,
        date: '2026-08-31',
        notes: 'Pastel handmade paper addition',
    },
    {
        id: 'sh-106',
        cardId: 3,
        cardTitle: 'Classic Cream Scroll',
        category: 'Scroll',
        quantity: 90,
        unitPrice: 68,
        totalValue: 6120,
        date: '2026-09-03',
        notes: 'Gold finial ivory stock replenishment',
    },
];

export function getStockHistory() {
    try {
        const stored = localStorage.getItem(STOCK_HISTORY_KEY);
        if (stored) {
            return JSON.parse(stored);
        }
    } catch (e) {
        console.error('Failed reading stock history from storage:', e);
    }
    // Seed initial data if none exists
    localStorage.setItem(STOCK_HISTORY_KEY, JSON.stringify(INITIAL_STOCK_HISTORY));
    return INITIAL_STOCK_HISTORY;
}

export function addStockRecord({ cardId, cardTitle, category, quantity, unitPrice, date, notes }) {
    const qty = parseInt(quantity, 10) || 0;
    const price = parseFloat(unitPrice) || 0;
    const totalValue = qty * price;
    const nowStr = date || new Date().toISOString().split('T')[0];

    const newRecord = {
        id: 'sh-' + Date.now(),
        cardId: cardId || 0,
        cardTitle: (cardTitle || 'Custom Stock').trim(),
        category: category || 'General',
        quantity: qty,
        unitPrice: price,
        totalValue,
        date: nowStr,
        notes: notes || 'Direct stock addition',
    };

    const history = getStockHistory();
    const updated = [newRecord, ...history];
    localStorage.setItem(STOCK_HISTORY_KEY, JSON.stringify(updated));

    // Dispatch event so any listening component (Services/WeddingCards) reacts instantly
    window.dispatchEvent(new CustomEvent('sabari-stock-history-updated', { detail: newRecord }));
    return newRecord;
}

export function getInkPurchases() {
    try {
        const stored = localStorage.getItem(INK_PURCHASES_KEY);
        if (stored) return JSON.parse(stored);
    } catch (e) {
        console.error('Failed reading ink purchases:', e);
    }
    return [];
}

export function logInkPurchase(purchaseOrder) {
    const existing = getInkPurchases();
    const updated = [purchaseOrder, ...existing];
    localStorage.setItem(INK_PURCHASES_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('sabari-ink-purchases-updated', { detail: purchaseOrder }));
    return purchaseOrder;
}

