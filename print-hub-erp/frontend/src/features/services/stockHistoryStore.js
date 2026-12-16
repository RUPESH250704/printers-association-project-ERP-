// LocalStorage keys
const STOCK_HISTORY_KEY = 'sabari_stock_history';
const INK_PURCHASES_KEY = 'sabari_ink_purchases';

export function getStockHistory(initialHistory) {
    try {
        const stored = localStorage.getItem(STOCK_HISTORY_KEY);
        if (stored) {
            return JSON.parse(stored);
        }
    } catch (e) {
        console.error('Failed reading stock history from storage:', e);
    }
    // Seed initial data if none exists
    localStorage.setItem(STOCK_HISTORY_KEY, JSON.stringify(initialHistory));
    return initialHistory;
}

export function addStockRecord({ cardId, cardTitle, category, quantity, unitPrice, date, notes }, initialHistory) {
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

    const history = getStockHistory(initialHistory);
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

