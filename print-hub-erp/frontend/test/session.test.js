import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSessionClient, sessionMarker } from '../src/services/session-client.js';
import { passwordValidationError } from '../src/features/auth/password-validation.js';
import { presentationCard } from '../src/features/wedding-cards/display-cards.js';

function harness(handler, values = new Map()) {
    const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
    const calls = [];
    const adapter = async config => {
        calls.push(config.url);
        const [status, data] = await handler(config);
        const response = { config, status, data, headers: {} };
        if (status >= 400) throw Object.assign(new Error('HTTP failure'), { config, response });
        return response;
    };
    return { client: createSessionClient({ baseURL: '/api', storage, adapter }), values, calls };
}
const sessionData = (id = 1) => ({
    user: { id, role: 'USER' }, token: randomUUID(), accessExpiresAt: Date.now() + 60000,
});
const deferred = () => Promise.withResolvers();

test('login holds the credential and identity only in memory and validates with the server', async () => {
    const data = sessionData();
    const { client, values, calls } = harness(config => {
        if (config.url === '/auth/login') return [200, data];
        assert.ok(config.headers.Authorization === 'Bearer ' + data.token);
        return [200, { user: data.user }];
    });
    await client.login({});
    assert.deepEqual(await client.validate(), data.user);
    assert.deepEqual(calls, ['/auth/login', '/auth/me']);
    assert.deepEqual([...values.keys()], [sessionMarker]);
    assert.match(values.get(sessionMarker), /^in:/);
    assert.ok(!values.get(sessionMarker).includes(data.token));
});

test('concurrent 401 responses share one refresh and each request retries once', async () => {
    const before = sessionData(), after = sessionData();
    const { client, calls } = harness(config => {
        if (config.url === '/auth/login') return [200, before];
        if (config.url === '/auth/refresh') return [200, after];
        return config.headers.Authorization === 'Bearer ' + after.token ? [200, 'ok'] : [401];
    });
    await client.login({});
    assert.deepEqual(await Promise.all([client.api.get('/a'), client.api.get('/b')]), ['ok', 'ok']);
    assert.equal(calls.filter(path => path === '/auth/refresh').length, 1);
    assert.equal(calls.length, 6);
});

for (const refreshSucceeds of [false, true]) {
    test(refreshSucceeds ? 'a second 401 ends the session without a retry loop' : 'failed refresh ends the session', async () => {
        const { client, calls } = harness(config =>
            config.url === '/auth/login' || (refreshSucceeds && config.url === '/auth/refresh')
                ? [200, sessionData()] : [401]);
        await client.login({});
        await assert.rejects(client.api.get('/private'));
        await assert.rejects(client.validate());
        assert.equal(client.getSnapshot().user, null);
        assert.equal(calls.filter(path => path === '/auth/refresh').length, 1);
        assert.equal(calls.filter(path => path === '/private').length, refreshSucceeds ? 2 : 1);
    });
}

test('logout wins over a pending refresh and a delayed protected response', async () => {
    const ready = deferred(), requested = deferred(), refresh = deferred(), response = deferred();
    const { client } = harness(config => {
        if (config.url === '/auth/login') return [200, sessionData()];
        if (config.url === '/auth/refresh') { ready.resolve(); return refresh.promise; }
        if (config.url === '/slow') { requested.resolve(); return response.promise; }
        return [204];
    });
    await client.login({});
    const pending = client.refresh(), slow = client.api.get('/slow');
    await Promise.all([ready.promise, requested.promise]);
    await client.logout();
    refresh.resolve([200, sessionData()]);
    response.resolve([200, 'private']);
    await Promise.all([assert.rejects(pending), assert.rejects(slow)]);
    assert.equal(client.getSnapshot().user, null);
});

test('a failed sign-out locks a reload and the next login first completes server logout', async () => {
    const first = harness(config => config.url === '/auth/logout' ? [503] : [200, sessionData()]);
    await first.client.login({});
    await assert.rejects(first.client.logout());
    assert.ok(first.client.logoutPending());
    const second = harness(config => config.url === '/auth/logout' ? [204] : [200, sessionData()], first.values);
    await assert.rejects(second.client.validate());
    assert.equal(second.calls.length, 0);
    await second.client.login({});
    assert.deepEqual(second.calls, ['/auth/logout', '/auth/login']);
});

test('account changes cannot replay pending writes under the new identity', async () => {
    const { client, calls } = harness(config => {
        if (config.url === '/auth/login') return [200, sessionData(1)];
        if (config.url === '/auth/refresh') return [200, sessionData(2)];
        return [401];
    });
    await client.login({});
    await assert.rejects(client.api.post('/private', {}));
    assert.equal(calls.filter(path => path === '/private').length, 1);
    assert.equal(client.getSnapshot().user, null);
});

test('structured errors preserve status and never reflect arbitrary server text', async () => {
    const { client } = harness(() => [403, { error: { code: 'FORBIDDEN', message: randomUUID() } }]);
    await assert.rejects(client.api.get('/private'), { message: 'Insufficient permissions.', status: 403, code: 'FORBIDDEN' });
});

test('new-password rules enforce length and the UTF-8 bcrypt boundary', () => {
    assert.ok(passwordValidationError('a'.repeat(7)));
    assert.equal(passwordValidationError('a'.repeat(8)), '');
    assert.equal(passwordValidationError('é'.repeat(36)), '');
    assert.ok(passwordValidationError('é'.repeat(36) + 'a'));
});

test('the display snapshot includes only approved fields and rejects external images', async () => {
    const fields = { id: 1, title: 'Card', category: 'Floral', description: 'Flowers', image: '' };
    assert.deepEqual(await presentationCard({ ...fields, price: 45, stock: 3, privateNotes: 'staff' }), fields);
    await assert.rejects(presentationCard({ ...fields, image: 'https://example.invalid/file.png' }));
});

test('the display handoff clears staff access and display reads cannot renew it', async () => {
    const login = sessionData();
    const { client, calls, values } = harness(config => {
        if (config.url === '/auth/login') return [200, login];
        if (config.url === '/auth/display') {
            assert.equal(config.headers.Authorization, 'Bearer ' + login.token);
            return [201, {}];
        }
        assert.equal(config.headers.Authorization, undefined);
        return [200, { cards: [] }];
    });
    await client.login({});
    await client.startDisplay([]);
    assert.equal(client.getSnapshot().user, null);
    assert.match(values.get(sessionMarker), /^locked:/);
    await client.readDisplay();
    await assert.rejects(client.validate());
    assert.deepEqual(calls, ['/auth/login', '/auth/display', '/display']);
});

test('a lost handoff response locks both views until sign-out is reconciled', async () => {
    const { client, calls } = harness(config => {
        if (config.url === '/auth/login') return [200, sessionData()];
        if (config.url === '/auth/display') throw new Error('Connection interrupted');
        return [204, null];
    });
    await client.login({});
    await assert.rejects(client.startDisplay([]));
    assert.ok(client.logoutPending());
    await assert.rejects(client.readDisplay());
    await assert.rejects(client.validate());
    await client.login({});
    assert.deepEqual(calls, ['/auth/login', '/auth/display', '/auth/logout', '/auth/login']);
});

test('the server can recover the locked state after browser storage is cleared', async () => {
    const resumed = sessionData();
    const { client, calls, values } = harness(config => {
        if (config.url === '/auth/refresh') return [423, { error: { code: 'SESSION_LOCKED' } }];
        if (config.url === '/auth/unlock') return [200, resumed];
        return [200, { user: resumed.user }];
    });
    await assert.rejects(client.validate(), { status: 423 });
    assert.ok(client.isLocked());
    await assert.rejects(client.validate());
    await client.unlock('0123');
    assert.deepEqual(await client.validate(), resumed.user);
    assert.deepEqual(calls, ['/auth/refresh', '/auth/unlock', '/auth/me']);
    assert.deepEqual([...values.keys()], [sessionMarker]);
    assert.match(values.get(sessionMarker), /^in:/);
});

test('a rejected PIN keeps the counter locked and a lost unlock response requires a fresh login', async () => {
    const values = new Map([[sessionMarker, 'locked:fixture']]);
    let interrupted = false;
    const { client, calls } = harness(config => {
        if (config.url === '/auth/unlock') {
            if (interrupted) throw new Error('Connection interrupted');
            return [403, { error: { code: 'PIN_INCORRECT' } }];
        }
        return config.url === '/auth/login' ? [200, sessionData()] : [204];
    }, values);
    await assert.rejects(client.unlock('0123'), { status: 403 });
    assert.ok(client.isLocked());
    interrupted = true;
    await assert.rejects(client.unlock('0123'));
    await assert.rejects(client.validate());
    assert.ok(client.logoutPending());
    await client.login({});
    assert.deepEqual(calls, ['/auth/unlock', '/auth/unlock', '/auth/logout', '/auth/login']);
});
