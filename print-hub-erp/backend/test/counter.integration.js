import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.js';
import { requestApi } from './http.js';

let prisma, accounts, server, call, root;
const cards = [{ id: 1, title: 'Selected print', category: 'Sample', description: '', image: '' }];
const differentPin = pin => String((Number(pin) + 1) % 10000).padStart(4, '0');

before(async () => {
    // The separate lifecycle suite exercises two-second access token expiry.
    process.env.JWT_EXPIRES_IN = '1m';
    ({ prisma, accounts } = await fixture('-counter'));
    const { default: app } = await import('../src/app.js');
    server = await new Promise(resolve => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    root = 'http://127.0.0.1:' + server.address().port;
    call = requestApi(root);
});
after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await prisma?.$disconnect();
});

async function login(account) {
    const response = await call('POST', '/auth/login', { body: { email: account.email, password: account.password } });
    assert.equal(response.status, 200);
    return { token: response.data.token, cookie: response.cookie };
}
const lock = (staff, pin) => call('POST', '/auth/display', { ...staff, body: { pin, cards } });
const unlock = (cookie, pin) => call('POST', '/auth/unlock', { cookie, body: { pin } });

test('gallery previews validate limits and remain bound to their display grant', async () => {
    const image = 'data:image/jpeg;base64,/9j/2Q==';
    const staff = await login(accounts.USER);
    for (const gallery of [Array(8).fill(image), ['https://example.invalid/image.jpg'], ['data:image/svg+xml;base64,abcd'], [image + 'A'.repeat(512 * 1024)]])
        assert.equal((await call('POST', '/auth/display', { ...staff, body: { pin: accounts.USER.pin, cards, gallery } })).status, 400);
    const response = await call('POST', '/auth/display', { ...staff, body: { pin: accounts.USER.pin, cards, gallery: [image] } });
    assert.equal(response.status, 201);
    const cookie = response.displayCookie;
    const view = await call('GET', '/display', { cookie });
    assert.equal(view.data.gallery.length, 1);
    const path = view.data.gallery[0];
    const preview = await fetch(root + '/api' + path, { headers: { cookie } });
    assert.equal(preview.status, 200);
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), Buffer.from('/9j/2Q==', 'base64'));
    assert.equal((await call('GET', path)).status, 401);
    const other = await lock(await login(accounts.ADMIN), accounts.ADMIN.pin);
    assert.equal((await call('GET', path, { cookie: other.displayCookie })).status, 404);
    assert.equal((await call('GET', path.replace(/1$/, '2'), { cookie })).status, 404);
    assert.equal((await unlock(response.counterCookie, accounts.USER.pin)).status, 200);
    assert.equal((await call('GET', path, { cookie })).status, 401);
});

test('a PIN restores only the original locked device, with its original deadline', async () => {
    const account = accounts.USER;
    const staff = await login(account);
    const independent = await login(account);
    const sessionId = JSON.parse(Buffer.from(staff.token.split('.')[1], 'base64url')).sid;
    const where = { id: sessionId };
    const original = await prisma.authSession.findUniqueOrThrow({ where });
    assert.equal((await unlock(undefined, account.pin)).status, 401);
    assert.equal((await unlock(staff.cookie, account.pin)).status, 401);
    assert.equal((await lock(staff, differentPin(account.pin))).status, 403);
    assert.equal((await call('GET', '/auth/me', staff)).status, 200);
    const started = await lock(staff, account.pin);
    assert.equal(started.status, 201);
    const { counterCookie, displayCookie } = started;
    const flags = started.headers.getSetCookie().find(value => value.startsWith('erpCounter='));
    assert.ok(flags.includes('HttpOnly') && flags.includes('SameSite=Strict') && flags.includes('Path=/api/auth'));
    const locked = await prisma.authSession.findUniqueOrThrow({ where });
    assert.equal(locked.locked, true);
    assert.equal(locked.version, original.version + 1);
    assert.equal((await call('GET', '/auth/counter', { cookie: counterCookie })).data.expiresAt, original.expiresAt.getTime());
    assert.equal((await call('POST', '/auth/refresh', { cookie: counterCookie })).status, 423);
    assert.equal((await call('GET', '/orders', { token: staff.token, cookie: counterCookie })).status, 401);
    assert.equal((await unlock(displayCookie, account.pin)).status, 401);
    assert.equal((await unlock(counterCookie, differentPin(account.pin))).status, 403);
    assert.equal((await call('GET', '/auth/me', independent)).status, 200);
    assert.equal((await call('DELETE', '/display', { cookie: displayCookie })).status, 204);
    assert.equal((await call('GET', '/display', { cookie: displayCookie })).status, 401);
    assert.equal((await call('GET', '/auth/counter', { cookie: counterCookie })).status, 200);
    const outcomes = await Promise.all([unlock(counterCookie, account.pin), unlock(counterCookie, account.pin)]);
    assert.deepEqual(outcomes.map(r => r.status).sort(), [200, 401]);
    const resumed = outcomes.find(r => r.status === 200);
    const restored = await prisma.authSession.findUniqueOrThrow({ where });
    assert.equal(restored.locked, false);
    assert.equal(restored.version, locked.version + 1);
    assert.equal(restored.expiresAt.getTime(), original.expiresAt.getTime());
    assert.equal(resumed.data.user.id, account.id);
    assert.equal((await call('POST', '/auth/refresh', staff)).status, 401);
    assert.equal((await call('GET', '/auth/me', staff)).status, 401);
    assert.equal((await call('GET', '/auth/counter', { cookie: counterCookie })).status, 401);
    assert.equal((await call('GET', '/orders', { token: resumed.data.token })).status, 200);
    assert.equal((await call('POST', '/auth/refresh', { cookie: resumed.cookie })).status, 200);
});

test('five incorrect PINs across lock and unlock block that account for fifteen minutes', async () => {
    const account = accounts.USER;
    const started = await lock(await login(account), account.pin);
    assert.equal(started.status, 201);
    const otherDevice = await login(account);
    const incorrect = differentPin(account.pin);
    const attempts = await Promise.all([
        lock(otherDevice, incorrect), ...Array.from({ length: 4 }, () => unlock(started.counterCookie, incorrect)),
    ]);
    assert.deepEqual(attempts.map(r => r.status).sort(), [403, 403, 403, 403, 429]);
    const blocked = await prisma.user.findUniqueOrThrow({ where: { id: account.id } });
    assert.equal(blocked.pinFailures, 5);
    assert.ok(Math.abs(blocked.pinBlockedUntil.getTime() - Date.now() - 15 * 60000) < 5000);
    assert.equal((await unlock(started.counterCookie, account.pin)).status, 429);
    assert.equal((await lock(otherDevice, account.pin)).status, 429);
    await prisma.user.update({ where: { id: account.id }, data: { pinBlockedUntil: new Date(0) } });
    assert.equal((await unlock(started.counterCookie, account.pin)).status, 200);
    const cleared = await prisma.user.findUniqueOrThrow({ where: { id: account.id } });
    assert.equal(cleared.pinFailures, 0);
    assert.equal(cleared.pinBlockedUntil, null);
});

test('setting and changing a PIN requires the account password and revokes its locked counters', async () => {
    const account = accounts.ADMIN;
    const staff = await login(account);
    const another = await login(account);
    await prisma.user.update({ where: { id: account.id }, data: { displayPinHash: null } });
    assert.equal((await lock(staff, account.pin)).data.error.code, 'PIN_REQUIRED');
    const setPin = (pin, currentPassword) => call('PUT', '/auth/display-pin', { ...staff, body: { pin, currentPassword } });
    assert.equal((await setPin('123', account.password)).status, 400);
    assert.equal((await setPin(account.pin, 'wrong')).status, 400);
    assert.equal((await setPin(account.pin, account.password)).status, 204);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: account.id } });
    assert.ok(stored.displayPinHash.startsWith('$2') && stored.displayPinHash !== account.pin);
    const started = await lock(another, account.pin);
    assert.equal(started.status, 201);
    const replacement = differentPin(account.pin);
    assert.equal((await setPin(replacement, account.password)).status, 204);
    assert.equal((await unlock(started.counterCookie, replacement)).status, 401);
    assert.equal((await call('GET', '/display', { cookie: started.displayCookie })).status, 401);
    assert.equal((await lock(staff, account.pin)).status, 403);
    assert.equal((await lock(staff, replacement)).status, 201);
    account.pin = replacement;
});

test('expired and signed-out counters require full authentication', async () => {
    const account = accounts.USER;
    for (const reason of ['expiry', 'logout']) {
        const staff = await login(account);
        const started = await lock(staff, account.pin);
        assert.equal(started.status, 201);
        if (reason === 'expiry') {
            const id = JSON.parse(Buffer.from(staff.token.split('.')[1], 'base64url')).sid;
            await prisma.authSession.update({ where: { id }, data: { expiresAt: new Date(0) } });
        } else {
            assert.equal((await call('POST', '/auth/logout', { cookie: started.counterCookie })).status, 204);
        }
        assert.equal((await call('GET', '/display', { cookie: started.displayCookie })).status, 401);
        assert.equal((await call('GET', '/auth/counter', { cookie: started.counterCookie })).status, 401);
        assert.equal((await unlock(started.counterCookie, account.pin)).status, 401);
        assert.equal((await call('POST', '/auth/refresh', staff)).status, 401);
    }
});
