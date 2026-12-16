import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { fixture } from './fixture.js';
import { requestApi } from './http.js';

let prisma, accounts, server, call;
before(async () => {
    process.env.JWT_EXPIRES_IN = '1m';
    ({ prisma, accounts } = await fixture('-staff'));
    const { default: app } = await import('../src/app.js');
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    call = requestApi('http://127.0.0.1:' + server.address().port);
});
after(async () => { if (server) await new Promise(resolve => server.close(resolve)); await prisma?.$disconnect(); });
async function login(account = accounts.ADMIN) {
    const response = await call('POST', '/auth/login', { body: account });
    assert.equal(response.status, 200);
    return { token: response.data.token, cookie: response.cookie };
}
async function employee(role = 'USER') {
    const body = { email: randomUUID() + '@example.invalid', password: randomUUID(), name: 'Test employee', role };
    const result = await call('POST', '/auth/users', { ...await login(), body });
    assert.equal(result.status, 201);
    return { ...body, id: result.data.user.id };
}

test('email normalization preserves legacy login and rejects concurrent case variants', async () => {
    const account = await employee();
    await prisma.user.update({ where: { id: account.id }, data: { email: ' ' + account.email.toUpperCase() + ' ' } });
    await login(account);
    const admin = await login();
    const body = { email: randomUUID() + '@example.invalid', password: randomUUID(), name: 'Duplicate' };
    const results = await Promise.all([body, { ...body, email: ' ' + body.email.toUpperCase() + ' ' }].map(body => call('POST', '/auth/users', { ...admin, body })));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal((await call('PUT', '/settings/profile', { ...await login(account), body: { email: body.email.toUpperCase() } })).status, 409);
});

test('staff management and PIN configuration require an administrator', async () => {
    const user = await login(accounts.USER);
    for (const [method, path, body] of [
        ['GET', '/auth/users'], ['PATCH', '/auth/users/' + accounts.ADMIN.id, { isActive: false }],
        ['PUT', '/auth/users/' + accounts.ADMIN.id + '/password', { password: randomUUID() }],
        ['PUT', '/auth/users/' + accounts.USER.id + '/display-pin', { currentPassword: accounts.USER.password, pin: accounts.USER.pin }],
        ['PUT', '/auth/display-pin', { currentPassword: accounts.USER.password, pin: accounts.USER.pin }],
    ]) {
        assert.equal((await call(method, path, { body })).status, 401);
        assert.equal((await call(method, path, { ...user, body })).status, 403);
    }
    const result = await call('GET', '/auth/users', await login());
    assert.equal(result.status, 200);
    for (const row of result.data.users) {
        assert.equal(row.password, undefined); assert.equal(row.displayPinHash, undefined);
        assert.equal(row.pinFailures, undefined); assert.ok(row.createdAt && row.updatedAt);
    }
});

test('USER can create and update orders but cannot delete them', async () => {
    const user = await login(accounts.USER);
    const result = await call('POST', '/orders', { ...user, body: { orderNo: randomUUID(), items: [{ description: 'Print', quantity: 2, unitPrice: 5 }] } });
    assert.equal(result.status, 201);
    assert.equal((await call('PUT', '/orders/' + result.data.id, { ...user, body: { notes: 'Employee update' } })).status, 200);
    assert.equal((await call('DELETE', '/orders/' + result.data.id, user)).status, 403);
});

test('deactivation revokes staff and display sessions; reactivation preserves account history', async () => {
    const account = await employee(), admin = await login();
    const pin = '8026';
    assert.equal((await call('PUT', '/auth/users/' + account.id + '/display-pin', { ...admin, body: { pin, currentPassword: accounts.ADMIN.password } })).status, 204);
    const staff = await login(account), counter = await login(account);
    const display = await call('POST', '/auth/display', { ...counter, body: { pin, cards: [{ id: 1, title: 'Print', category: '', description: '', image: '' }] } });
    assert.equal(display.status, 201);
    const result = await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { isActive: false } });
    assert.equal(result.status, 200); assert.ok(result.data.user.deactivatedAt);
    assert.equal((await call('GET', '/auth/me', staff)).status, 401);
    assert.equal((await call('POST', '/auth/refresh', staff)).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: account })).status, 401);
    assert.equal((await call('GET', '/display', { cookie: display.displayCookie })).status, 401);
    assert.equal((await call('POST', '/auth/unlock', { cookie: display.counterCookie, body: { pin } })).status, 401);
    assert.equal((await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { isActive: true } })).status, 200);
    await login(account);
    assert.equal((await call('GET', '/auth/me', staff)).status, 401);
    assert.ok(await prisma.user.findUnique({ where: { id: account.id } }));
});

test('password resets and role changes retire previous credentials without affecting other employees', async () => {
    const account = await employee(), admin = await login(), independent = await login(accounts.USER);
    const old = await login(account), password = randomUUID();
    assert.equal((await call('PUT', '/auth/users/' + account.id + '/password', { ...admin, body: { password } })).status, 204);
    assert.equal((await call('GET', '/auth/me', old)).status, 401);
    assert.equal((await call('POST', '/auth/refresh', old)).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: account })).status, 401);
    const next = await login({ ...account, password });
    assert.ok((await prisma.user.findUnique({ where: { id: account.id } })).passwordChangedAt);
    assert.equal((await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { role: 'ADMIN' } })).status, 200);
    assert.equal((await call('GET', '/auth/me', next)).status, 401);
    assert.equal((await call('GET', '/auth/me', independent)).status, 200);
    assert.equal((await call('PATCH', '/auth/users/' + account.id, { ...admin, body: { role: 'USER' } })).status, 200);
});

test('concurrent deactivation or demotion cannot remove the last active administrator', async () => {
    // Other suites use separate fixture namespaces in this disposable database.
    await prisma.user.updateMany({ where: { role: 'ADMIN', id: { not: accounts.ADMIN.id } }, data: { isActive: false } });
    const second = await employee('ADMIN');
    const sessions = [await login(), await login(second)];
    const responses = await Promise.all([
        call('PATCH', '/auth/users/' + accounts.ADMIN.id, { ...sessions[0], body: { isActive: false } }),
        call('PATCH', '/auth/users/' + second.id, { ...sessions[1], body: { role: 'USER' } }),
    ]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    assert.equal(await prisma.user.count({ where: { isActive: true, role: 'ADMIN' } }), 1);
    await prisma.user.update({ where: { id: accounts.ADMIN.id }, data: { isActive: true } });
});

test('JWT without expiry or with the wrong algorithm is rejected', async () => {
    const staff = await login();
    const claims = jwt.decode(staff.token);
    delete claims.exp;
    for (const algorithm of ['HS256', 'HS384']) {
        const token = jwt.sign(claims, process.env.JWT_SECRET, { algorithm });
        assert.equal((await call('GET', '/auth/me', { token })).status, 401);
    }
});

test('login throttling counts normalized identities without blocking another employee', async () => {
    const account = await employee();
    for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/auth/login', { body: { email: i % 2 ? account.email.toUpperCase() : account.email, password: 'wrong' } })).status, 401);
    assert.equal((await call('POST', '/auth/login', { body: account })).status, 429);
    await login(accounts.USER);
});
