import { createSessionClient, sessionMarker } from './session-client.js';

// Older clients stored bearer tokens and profiles in this origin.
localStorage.removeItem('token');
localStorage.removeItem('user');
localStorage.removeItem('sabari_display_pin');
sessionStorage.removeItem('erp.publicCatalog');
export const session = createSessionClient({
    baseURL: import.meta.env.VITE_API_URL || '/api',
    storage: localStorage,
    lock: fn => navigator.locks ? navigator.locks.request('erp-session-cookie', fn) : Promise.resolve().then(fn),
});
window.addEventListener('storage', event => {
    if (event.key === sessionMarker || event.key === null) session.onRemoteChange();
});
export default session.api;
