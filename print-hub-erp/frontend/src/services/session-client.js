import axios from 'axios';

export const sessionMarker = 'erp.session.status';
const messages = new Map([
    ['UNAUTHORIZED', 'Session expired. Sign in again.'],
    ['FORBIDDEN', 'Insufficient permissions.'],
    ['VALIDATION_ERROR', 'Check the values you entered.'],
    ['SHOP_REQUIRED','Set your shop name in Settings before issuing an invoice.'],
    ['PAYMENT_REQUIRED','Record or confirm the exact outstanding payment before completing.'],
    ['PAYMENT_CONFLICT','Check the amount or refresh the order. Collected payments cannot exceed the total.'],
    ['NOT_FOUND', 'Record changed or unavailable. Refresh and try again.'],
    ['CONFLICT', 'A record with this value already exists.'],
    ['LAST_ADMIN', 'Keep at least one active administrator.'],
    ['CURRENT_PASSWORD', 'Current password is incorrect.'],
    ['PIN_REQUIRED', 'Ask an administrator to configure your display PIN in Settings.'],
    ['PIN_INCORRECT', 'Incorrect display PIN.'],
    ['SESSION_LOCKED', 'Staff access is locked.'],
    ['REGISTRATION_DISABLED', 'Contact an administrator to create an account.'],
]);

function publicError(error) {
    const status = error.response?.status;
    const detail = error.response?.data?.error;
    let message = 'Could not reach the service. Please try again.';
    if (status === 429) message = detail?.code === 'PIN_LIMIT' ? 'Too many incorrect PINs. Try again in 15 minutes or sign in with your password.' : 'Too many requests. Please try again later.';
    else if (error.config?.method==='post' && error.config?.url?.startsWith('/upload/'))
        message=status===400?'Choose a valid image or PDF up to 5 MB with a safe filename.':'Upload failed. Check storage and try again.';
    else if (status === 401 && error.config?.url === '/auth/login') message = 'Invalid email or password.';
    else if (status < 500 && messages.has(detail?.code)) message = messages.get(detail.code);
    else if (status && status < 500) message = 'The request could not be completed.';
    return Object.assign(new Error(message), { status, code: messages.has(detail?.code) ? detail.code : undefined });
}

export function createSessionClient({ baseURL, adapter, storage, lock = fn => fn() }) {
    const options = { baseURL, withCredentials: true, timeout: 15000, ...(adapter && { adapter }) };
    const http = axios.create(options);
    const api = axios.create(options);
    const listeners = new Set();
    let state = { user: null, expiresAt: 0, generation: 0 };
    let token = null;
    let refreshBlocked = false;
    let pendingRefresh = null;
    let pendingLogout = null;
    function publish(user, expiresAt, generation = state.generation) {
        state = { user, expiresAt, generation };
        for (const fn of listeners) fn();
    }
    function clear(blockRefresh = true) {
        refreshBlocked = blockRefresh;
        token = null;
        pendingRefresh = null;
        publish(null, 0, state.generation + 1);
    }
    function mark(value) {
        storage.setItem(sessionMarker, value + ':' + globalThis.crypto.randomUUID());
    }
    function logoutPending() { return storage.getItem(sessionMarker)?.startsWith('pending:'); }
    function isLocked() { return storage.getItem(sessionMarker)?.startsWith('locked:'); }
    function signedOut() { return logoutPending() || isLocked() || storage.getItem(sessionMarker)?.startsWith('out:'); }
    function accept(data, generation) {
        if (generation !== state.generation || !data?.token || !data?.user || !Number.isFinite(data.accessExpiresAt))
            throw new Error('Sign in again.');
        if (state.user && state.user.id !== data.user.id) throw new Error('Account changed. Sign in again.');
        token = data.token;
        publish(data.user, data.accessExpiresAt);
        return data.user;
    }
    async function refresh() {
        if (refreshBlocked || signedOut()) throw new Error('Sign in again.');
        if (!pendingRefresh) {
            const generation = state.generation;
            const operation = lock(async () => {
                if (generation !== state.generation || signedOut()) throw new Error('Sign in again.');
                const { data } = await http.post('/auth/refresh');
                return accept(data, generation);
            }).catch(error => {
                if (generation === state.generation) {
                    if (error.response?.status === 423) mark('locked');
                    clear();
                }
                throw publicError(error);
            }).finally(() => { if (pendingRefresh === operation) pendingRefresh = null; });
            pendingRefresh = operation;
        }
        return pendingRefresh;
    }

    api.interceptors.request.use(config => {
        config.sessionGeneration ??= state.generation;
        if (config.sessionGeneration !== state.generation) throw new Error('Sign in again.');
        if (token) config.headers.Authorization = 'Bearer ' + token;
        config.sentAccess = token;
        return config;
    });
    api.interceptors.response.use(response => {
        if (response.config.sessionGeneration !== state.generation || signedOut()) throw new Error('Sign in again.');
        return response.data;
    }, async error => {
        const config = error.config;
        if (error.response?.status === 401 && config?.sessionGeneration === state.generation) {
            if (!config.retried && !signedOut()) {
                config.retried = true;
                if (!token || token === config.sentAccess) await refresh();
                return api.request(config);
            }
            if (config.retried) clear();
        }
        throw publicError(error);
    });

    return {
        api, refresh, logoutPending, isLocked, getSnapshot: () => state,
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        onRemoteChange: () => clear(false),
        async startDisplay(cards, pin, generation = state.generation, gallery = []) {
            if (!token || signedOut() || generation !== state.generation) throw new Error('Sign in again.');
            return lock(async () => {
                try {
                    if (generation !== state.generation || signedOut()) throw new Error('Sign in again.');
                    if (state.expiresAt <= Date.now() + 1000) {
                        const renewed = await http.post('/auth/refresh');
                        accept(renewed.data, generation);
                    }
                    await http.post('/auth/display', { cards, pin, gallery }, { headers: { Authorization: 'Bearer ' + token } });
                    if (generation !== state.generation) throw new Error('Sign in again.');
                    mark('locked');
                    clear();
                } catch (err) {
                    // A lost response may mean the server already exchanged the staff session.
                    if (generation === state.generation && (!err.response || err.response.status >= 500)) {
                        mark('pending');
                        clear();
                    } else if (generation === state.generation && err.response?.status === 401) {
                        clear();
                    }
                    throw publicError(err);
                }
            });
        },
        async counterStatus(signal) {
            if (logoutPending()) throw new Error('Sign in again.');
            try { return (await http.get('/auth/counter', { signal })).data; }
            catch (error) { throw publicError(error); }
        },
        async unlock(pin) {
            const generation = state.generation;
            return lock(async () => {
                if (logoutPending() || generation !== state.generation) throw new Error('Sign in again.');
                try {
                    const { data } = await http.post('/auth/unlock', { pin });
                    accept(data, generation);
                    refreshBlocked = false;
                    mark('in');
                } catch (error) {
                    // The server may have rotated the counter credential before the response was lost.
                    if (generation === state.generation && (!error.response || error.response.status >= 500)) {
                        mark('pending');
                        clear();
                    }
                    throw publicError(error);
                }
            });
        },
        async readDisplay(signal) {
            if (logoutPending()) throw new Error('Sign in again.');
            const { data } = await http.get('/display', { signal });
            return data;
        },
        displayPreviewUrl(path) { return http.getUri({ url: path }); },
        async validate() {
            if (signedOut()) throw new Error('Sign in again.');
            if (!token) return refresh();
            const generation = state.generation;
            const { user } = await api.get('/auth/me');
            if (generation !== state.generation) throw new Error('Sign in again.');
            publish(user, state.expiresAt);
            return user;
        },
        async login(credentials) {
            clear(false);
            const generation = state.generation;
            return lock(async () => {
                try {
                    if (logoutPending()) await http.post('/auth/logout');
                    const { data } = await http.post('/auth/login', credentials);
                    const user = accept(data, generation);
                    mark('in');
                    return user;
                } catch (err) { throw publicError(err); }
            });
        },
        logout() {
            if (pendingLogout) return pendingLogout;
            const previous = token;
            mark('pending');
            clear();
            pendingLogout = lock(async () => {
                try {
                    await http.post('/auth/logout', null, { headers: previous ? { Authorization: 'Bearer ' + previous } : {} });
                    mark('out');
                }
                catch (err) { throw publicError(err); }
            }).finally(() => { pendingLogout = null; });
            return pendingLogout;
        },
        async changePassword(values) {
            await api.put('/auth/change-password', values);
            mark('out');
            clear();
        },
    };
}
