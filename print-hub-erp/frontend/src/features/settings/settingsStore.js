// LocalStorage-backed settings store — mirrors the pattern used in stockHistoryStore.js / ordersStore.js
const PIN_KEY = 'sabari_display_pin';
const DEFAULT_PIN = '1234';

export function getPin() {
    try {
        return localStorage.getItem(PIN_KEY) || DEFAULT_PIN;
    } catch (e) {
        console.error('Failed reading PIN from storage:', e);
        return DEFAULT_PIN;
    }
}

export function verifyPin(pin) {
    return pin === getPin();
}

export function setPin(newPin) {
    localStorage.setItem(PIN_KEY, newPin);
    window.dispatchEvent(new CustomEvent('sabari-pin-updated', { detail: newPin }));
    return newPin;
}