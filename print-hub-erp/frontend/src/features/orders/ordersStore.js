// LocalStorage-backed Orders store — mirrors the pattern used in stockHistoryStore.js
const ORDERS_KEY = 'sabari_orders';
const COMPLETED_ORDERS_KEY = 'sabari_completed_orders';

export function getOrders() {
    try {
        const stored = localStorage.getItem(ORDERS_KEY);
        if (stored) return JSON.parse(stored);
    } catch (e) {
        console.error('Failed reading orders from storage:', e);
    }
    return [];
}

export function getCompletedOrders() {
    try {
        const stored = localStorage.getItem(COMPLETED_ORDERS_KEY);
        if (stored) return JSON.parse(stored);
    } catch (e) {
        console.error('Failed reading completed orders from storage:', e);
    }
    return [];
}

/**
 * Creates a new order and stores it in the "active" orders list.
 * Accepts either a pre-computed totalAmount/remainingAmount, or derives
 * them from quantity/agreedPrice/advanceAmount if omitted.
 */
export function addOrder(orderData) {
    const qty = parseInt(orderData.quantity, 10) || 0;
    const agreedPrice = parseFloat(orderData.agreedPrice) || 0;
    const advanceAmount = parseFloat(orderData.advanceAmount) || 0;

    const totalAmount = orderData.totalAmount != null
        ? Number(orderData.totalAmount)
        : qty * agreedPrice;

    const remainingAmount = orderData.remainingAmount != null
        ? Number(orderData.remainingAmount)
        : Math.max(0, totalAmount - advanceAmount);

    const newOrder = {
        id: 'ord-' + Date.now(),
        cardId: orderData.cardId || null,
        cardTitle: (orderData.cardTitle || 'Custom Order').trim(),
        cardImage: orderData.cardImage || '',
        quantity: qty,
        colorType: orderData.colorType === 'multi' ? 'multi' : 'single',
        agreedPrice,
        totalAmount,
        advanceAmount,
        remainingAmount,
        dateOrdered: orderData.dateOrdered || new Date().toISOString().split('T')[0],
        expectedDeliveryDate: orderData.expectedDeliveryDate || '',
        description: orderData.description || '',
        attachmentName: orderData.attachmentName || '',
        status: orderData.status || 'Designing',
        createdAt: new Date().toISOString(),
    };

    const existing = getOrders();
    const updated = [newOrder, ...existing];
    localStorage.setItem(ORDERS_KEY, JSON.stringify(updated));

    window.dispatchEvent(new CustomEvent('sabari-orders-updated', { detail: newOrder }));
    return newOrder;
}

export function updateOrderStatus(orderId, status) {
    const existing = getOrders();
    const updated = existing.map((order) =>
        order.id === orderId ? { ...order, status } : order
    );
    localStorage.setItem(ORDERS_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('sabari-orders-updated', { detail: { orderId, status } }));
}

/**
 * Moves an order from the active list into the completed list.
 * Intended to be called after the user confirms "Paid & Complete".
 */
export function completeOrder(orderId) {
    const existing = getOrders();
    const target = existing.find((order) => order.id === orderId);
    if (!target) return null;

    const remainingActive = existing.filter((order) => order.id !== orderId);
    localStorage.setItem(ORDERS_KEY, JSON.stringify(remainingActive));

    const completedRecord = { ...target, completedAt: new Date().toISOString() };
    const completedExisting = getCompletedOrders();
    const completedUpdated = [completedRecord, ...completedExisting];
    localStorage.setItem(COMPLETED_ORDERS_KEY, JSON.stringify(completedUpdated));

    window.dispatchEvent(new CustomEvent('sabari-orders-updated', { detail: completedRecord }));
    return completedRecord;
}