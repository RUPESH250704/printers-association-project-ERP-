import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fixture } from './fixture.js';
import { requestApi } from './http.js';

let prisma, accounts, server, root, call;
before(async () => {
    ({ prisma, accounts } = await fixture());
    const { default: app } = await import('../src/app.js');
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    root = 'http://127.0.0.1:' + server.address().port;
    call = requestApi(root);
});
after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await prisma?.$disconnect();
});
async function login(role = 'ADMIN') {
    const result = await call('POST', '/auth/login', { body: accounts[role] });
    assert.equal(result.status, 200);
    return { token: result.data.token, cookie: result.cookie };
}
test('valid login issues scoped HttpOnly refresh cookie and a safe identity', async () => {
    const r = await call('POST', '/auth/login', { body: accounts.ADMIN });
    assert.equal(r.status, 200);
    for (const flag of ['HttpOnly', 'SameSite=Lax', 'Path=/api/auth']) assert.ok(r.set.includes(flag));
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Object.keys(r.data.user).sort(), ['email','id','name','role']);
    assert.equal(r.data.refreshToken, undefined);
    assert.equal((await call('GET','/auth/me',{token:r.data.token})).status,200);
});
test('invalid credentials return 401 without reflecting the password', async () => {
    const password = randomBytes(20).toString('hex');
    const r = await call('POST','/auth/login',{body:{email:accounts.ADMIN.email,password}});
    assert.equal(r.status,401);
    assert.equal(JSON.stringify(r.data).includes(password),false);
});
const businessRequests = [
    ['POST','/print-orders/1/payments'],['POST','/print-orders/1/reversals'],['POST','/print-orders/1/invoice'],
    ['GET','/payments'],['GET','/invoices'],['GET','/reports'],['GET','/activity'],['GET','/inventory-levels'],['PUT','/inventory-levels'],
    ['GET','/reference/orders'], ['POST','/print-orders'], ['PUT','/print-orders/1'],
    ['POST','/legacy'], ['POST','/ink-purchases'], ['GET','/settings/shop'], ['PUT','/settings/shop'],
    ['GET', '/auth/me'], ['GET', '/customers'], ['POST', '/customers'],
    ['GET', '/orders'], ['POST', '/orders'], ['GET', '/services'], ['GET', '/services/1'],
    ['GET', '/stock-history'], ['GET', '/settings/profile'], ['GET', '/dashboard/stats'],
    ['GET', '/wedding-cards'], ['GET', '/wedding-cards?active=false'], ['GET', '/wedding-cards/1'],
    ['POST', '/wedding-cards'], ['PUT', '/wedding-cards/1'], ['DELETE', '/wedding-cards/1'],
    ['POST', '/upload/image'], ['GET', '/upload/image/images/sample.png'],
    ['DELETE', '/upload/image/images/sample.png'], ['POST', '/auth/users'],
    ['GET', '/customers/1'], ['PUT', '/customers/1'], ['DELETE', '/customers/1'],
    ['GET', '/orders/1'], ['PUT', '/orders/1'], ['DELETE', '/orders/1'],
    ['POST', '/services'], ['PUT', '/services/1'], ['DELETE', '/services/1'],
    ['GET', '/stock-history/1'], ['POST', '/stock-history'], ['PUT', '/settings/profile'],
    ['PUT', '/auth/change-password'], ['PUT', '/auth/display-pin'], ['GET', '/reference/dashboard'], ['GET', '/reference/services'],
    ['GET', '/reference/wedding-cards'], ['GET', '/catalog/previews/1'],
    ['POST', '/upload/document'], ['GET', '/upload/document/documents/sample.pdf'],
    ['DELETE', '/upload/document/documents/sample.pdf'], ['HEAD', '/catalog/previews/1'],
    ['HEAD', '/wedding-cards/1'], ['GET', '/wedding-cards?active=true&search=test&page=2&limit=1'],
    ['GET', '/orders/export'], ['GET', '/inventory'], ['GET', '/suppliers'], ['GET', '/reports/summary'],
];
test('all mounted business APIs require staff authentication before reading or writing', async () => {
    for (const [method, path] of businessRequests) {
        const result = await call(method, path);
        assert.equal(result.status, 401, method + ' ' + path);
        if (method !== 'HEAD') assert.deepEqual(Object.keys(result.data), ['error']);
    }
    for (const path of ['/products', '/inventory', '/suppliers', '/reports/summary']) {
        assert.ok([401, 404].includes((await call('GET', path)).status), path);
    }
});
test('expired access token is rejected and a rotated refresh restores access', async () => {
    const first = await login();
    await new Promise(resolve => setTimeout(resolve, 2100));
    assert.equal((await call('GET','/auth/me',first)).status,401);
    const renewed = await call('POST','/auth/refresh',first);
    assert.equal(renewed.status,200);
    assert.ok(renewed.cookie !== first.cookie);
    assert.equal((await call('GET','/auth/me',{token:renewed.data.token})).status,200);
});
test('missing refresh returns 401 and foreign browser origin returns 403', async () => {
    assert.equal((await call('POST','/auth/refresh')).status,401);
    assert.equal((await call('POST','/auth/refresh',{origin:'https://example.invalid'})).status,403);
});
test('a spent refresh credential retires only its device session', async () => {
    const first = await login(), other = await login();
    const next = await call('POST','/auth/refresh',first);
    assert.equal(next.status,200);
    assert.equal((await call('POST','/auth/refresh',first)).status,401);
    assert.equal((await call('GET','/auth/me',{token:next.data.token})).status,401);
    assert.equal((await call('GET','/auth/me',other)).status,200);
});
test('simultaneous rotations consume the stored digest once', async () => {
    const session = await login();
    const responses = await Promise.all([call('POST','/auth/refresh',session),call('POST','/auth/refresh',session)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,401]);
});
test('logout revokes access and refresh and is idempotent', async () => {
    const credentials = await login();
    assert.equal((await call('POST','/auth/logout',credentials)).status,204);
    assert.equal((await call('GET','/auth/me',credentials)).status,401);
    assert.equal((await call('POST','/auth/refresh',credentials)).status,401);
    assert.equal((await call('POST','/auth/logout',credentials)).status,204);
});
test('public registration is disabled', async () => {
    assert.equal((await call('POST','/auth/register',{body:{}})).status,403);
});
test('changing accounts on a browser retires its previous session after a successful login', async () => {
    const browser = await login(), independent = await login();
    const replacement = await call('POST', '/auth/login', { cookie: browser.cookie, body: accounts.USER });
    assert.equal(replacement.status, 200);
    assert.equal(replacement.data.user.role, 'USER');
    assert.equal((await call('GET', '/auth/me', browser)).status, 401);
    assert.equal((await call('POST', '/auth/refresh', browser)).status, 401);
    assert.equal((await call('GET', '/auth/me', independent)).status, 200);
});
test('absolute session expiry ends access and refresh together', async () => {
    const session = await login();
    // Set the deadline on this disposable fixture without waiting for the refresh lifetime.
    const { createHash } = await import('node:crypto');
    const hash = createHash('sha256').update(session.cookie.slice('erpRefresh='.length)).digest('hex');
    const expired = await prisma.authSession.updateMany({ where: { refreshHash: hash }, data: { expiresAt: new Date(0) } });
    assert.equal(expired.count, 1);
    assert.equal((await call('GET', '/auth/me', session)).status, 401);
    assert.equal((await call('POST', '/auth/refresh', session)).status, 401);
});
const staff = () => ({ email:randomBytes(8).toString('hex')+'@example.invalid',name:'Test Staff',password:randomBytes(16).toString('hex'),role:'USER' });
test('administrator creates staff and response omits password', async () => {
    const r=await call('POST','/auth/users',{...await login(),body:staff()});
    assert.equal(r.status,201); assert.equal(r.data.user.role,'USER'); assert.equal(r.data.user.password,undefined);
});
test('normal user can read own identity and cannot create accounts', async () => {
    const creds=await login('USER');
    assert.equal((await call('GET','/auth/me',creds)).data.user.role,'USER');
    assert.equal((await call('POST','/auth/users',{...creds,body:staff()})).status,403);
});
test('administrator receives 400 for retired role or invalid passwords', async () => {
    const creds=await login();
    for (const fields of [{role:'STAFF'},{role:'CUSTOMER'},{password:'short'},{password:'ü'.repeat(37)}])
        assert.equal((await call('POST','/auth/users',{...creds,body:{...staff(),...fields}})).status,400);
});
test('catalog list and detail stay private for both active and inactive designs', async () => {
    const privateCard = await prisma.weddingCard.create({data:{title:'Draft',isActive:false,priceFrom:45}});
    const activeCard = await prisma.weddingCard.create({data:{title:'Active',priceFrom:50}});
    for (const path of ['/wedding-cards?active=false', '/wedding-cards/'+activeCard.id, '/wedding-cards/'+privateCard.id]) {
        assert.equal((await call('GET', path)).status, 401);
    }
    const privateRead = await call('GET','/wedding-cards/'+privateCard.id,await login());
    assert.equal(privateRead.data.priceFrom,45);
    assert.ok(privateRead.headers.get('cache-control').includes('no-store'));
});
test('creating a customer record never creates a login', async () => {
    const email = randomBytes(8).toString('hex') + '@example.invalid';
    const user = await login('USER');
    const r = await call('POST', '/customers', { ...user, body: { name: 'Print buyer', email } });
    assert.equal(r.status, 201);
    assert.equal((await call('PUT', '/customers/' + r.data.id, { ...user, body: { company: 'Test shop' } })).status, 200);
    assert.equal((await call('POST', '/customers', { ...user, body: { name: 'Test', role: 'ADMIN' } })).status, 400);
    assert.ok(await prisma.customer.findFirst({ where: { email } }));
    assert.equal(await prisma.user.count({ where: { email } }), 0);
});
test('the display credential reads only its authorized presentation and cannot restore staff access', async () => {
    const card = { id: 8, title: 'Foil invitation', category: 'Foil', description: 'Gold print', image: '' };
    assert.equal((await call('GET', '/display')).status, 401);
    assert.equal((await call('POST', '/auth/display', { body: { cards: [card] } })).status, 401);
    const staffSession = await login('USER');
    const separateDevice = await login('USER');
    for (const extra of [{ stock: 18 }, { price: 100 }, { image: 'https://example.invalid/original.png' }])
        assert.equal((await call('POST', '/auth/display', { ...staffSession, body: { pin: accounts.USER.pin, cards: [{ ...card, ...extra }] } })).status, 400);
    assert.equal((await call('POST', '/auth/display', { ...staffSession, cookie: separateDevice.cookie, body: { pin: accounts.USER.pin, cards: [card] } })).status, 401);
    const start = await call('POST', '/auth/display', { ...staffSession, body: { pin: accounts.USER.pin, cards: [card] } });
    assert.equal(start.status, 201);
    assert.ok(start.displayCookie);
    assert.match(start.headers.getSetCookie().find(line => line.startsWith('erpDisplay=')), /HttpOnly.*SameSite=Strict/i);
    const display = { cookie: start.displayCookie };
    const view = await call('GET', '/display', display);
    assert.equal(view.status, 200);
    assert.deepEqual(view.data.cards, [card]);
    assert.ok(view.data.expiresAt > Date.now() && view.data.expiresAt <= Date.now() + 300000);
    assert.match(view.headers.get('cache-control'), /no-store/);
    assert.equal((await call('GET', '/auth/me', staffSession)).status, 401);
    assert.equal((await call('POST', '/auth/refresh', staffSession)).status, 401);
    for (const [method, path] of businessRequests) assert.equal((await call(method, path, display)).status, 401, path);
    assert.equal((await call('POST', '/auth/refresh', display)).status, 401);
    assert.equal((await call('GET', '/auth/me', { token: display.cookie.slice('erpDisplay='.length) })).status, 401);
    assert.equal((await call('DELETE', '/display', { ...display, origin: 'https://example.invalid' })).status, 403);
    assert.equal((await call('GET', '/auth/me', separateDevice)).status, 200);
    assert.equal((await call('DELETE', '/display', display)).status, 204);
    assert.equal((await call('GET', '/display', display)).status, 401);
});
const previewCard = { id: 7, title: 'Counter proof', description: 'Blue border', category: 'Test',
    image: 'data:image/jpeg;base64,' + Buffer.from([255,216,255,219,0,4,255,217]).toString('base64') };
async function present(role) {
    const result = await call('POST', '/auth/display', { ...await login(role), body: { pin: accounts[role].pin, cards: [previewCard] } });
    assert.equal(result.status, 201);
    return { cookie: result.displayCookie, counterCookie: result.counterCookie };
}
test('preview reads are bound to one display and its fixed deadline', async () => {
    const first = await present('ADMIN'), second = await present('USER');
    const view = await call('GET', '/display', first);
    const path = view.data.cards[0].image;
    const read = await fetch(root + '/api' + path, { headers: { cookie: first.cookie } });
    assert.equal(read.status, 200);
    assert.match(read.headers.get('cache-control'), /no-store/);
    assert.deepEqual(Buffer.from(await read.arrayBuffer()), Buffer.from(previewCard.image.split(',')[1], 'base64'));
    assert.equal((await call('GET', path)).status, 401);
    assert.equal((await call('GET', path, second)).status, 404);
    assert.equal((await call('GET', path.replace(/0$/, '1'), first)).status, 404);
    assert.equal((await call('GET', '/display/previews/1', first)).status, 404);
    assert.equal((await call('GET', '/display', first)).data.expiresAt, view.data.expiresAt);
    const hash = createHash('sha256').update('counter-display:' + first.cookie.slice('erpDisplay='.length)).digest('hex');
    const retired = await prisma.authSession.updateMany({ where: { displayHash: hash, userId: accounts.ADMIN.id }, data: { expiresAt: new Date(0) } });
    assert.equal(retired.count, 1);
    assert.equal((await call('GET', path, first)).status, 401);
    assert.equal((await call('GET', '/display', first)).status, 401);
    assert.equal((await call('GET', '/display', second)).status, 200);
    await call('DELETE', '/display', second);
});
test('private image and PDF routes authorize bytes and reject a public bucket', async t => {
    const { privateFiles } = await import('../src/services/private-files.js');
    const { uploadService } = await import('../src/services/upload.service.js');
    const objects = new Map();
    let isPublic = false;
    const files = privateFiles({
        getBucket: async () => ({ data: { public: isPublic } }),
        from: () => ({
            async upload(key, bytes) { objects.set(key, new Blob([bytes])); return {}; },
            async download(key) { return objects.has(key) ? { data: objects.get(key) } : { error: { status: 404 } }; },
            async remove([key]) { objects.delete(key); return {}; },
        }),
    }, 'test-private');
    for (const method of ['upload', 'read', 'remove']) t.mock.method(uploadService, method, files[method]);
    const user = await login('USER');
    const display = await present('USER');
    const bearer = { Authorization: 'Bearer ' + user.token };
    const other=await login('ADMIN');
    const colleague={Authorization:'Bearer '+other.token};
    const expired = await login();
    const hash = createHash('sha256').update(expired.cookie.slice('erpRefresh='.length)).digest('hex');
    await prisma.authSession.updateMany({ where: { refreshHash: hash }, data: { expiresAt: new Date(0) } });
    for (const [kind, type, bytes] of [
        ['image', 'image/png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],
        ['document', 'application/pdf', Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\nxref\n0 1\n0000000000 65535 f \ntrailer << /Size 1 >>\nstartxref\n45\n%%EOF')],
    ]) {
        if(kind==='image'){
            for(const [filename,content] of [['../test.png',bytes],['test.exe.png',bytes],['test.jpg',bytes],
                ['test.png',Buffer.from('MZ')],['test.png',bytes.subarray(0,30)],['large.png',Buffer.alloc(5242881)]]){
                const form=new FormData();
                form.set(kind,new Blob([content],{type}),filename);
                assert.equal((await fetch(root+'/api/upload/image',{method:'POST',headers:bearer,body:form})).status,400);
            }
        }
        const body = new FormData();
        body.set(kind, new Blob([bytes], { type }), kind==='image'?'fixture.png':'fixture.pdf');
        const stored = await fetch(root + '/api/upload/' + kind, { method: 'POST', headers: bearer, body });
        assert.equal(stored.status, 201);
        const { key, url } = await stored.json();
        assert.ok(url.endsWith('/' + key) && url.startsWith('/api/upload/'));
        for (const headers of [{}, { Cookie: display.cookie }, { Authorization: 'Bearer ' + expired.token }]) {
            const denied = await fetch(root + url, { headers });
            assert.equal(denied.status, 401);
            assert.deepEqual(Object.keys(await denied.json()), ['error']);
        }
        assert.equal((await fetch(root+url,{headers:colleague})).status,404);
        assert.equal((await fetch(root+url,{headers:colleague,method:'DELETE'})).status,404);
        const response = await fetch(root + url, { headers: bearer });
        assert.equal(response.status, 200);
        assert.match(response.headers.get('cache-control'), /no-store/);
        assert.equal(response.headers.get('content-type'), type);
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
        if (kind === 'document') assert.match(response.headers.get('content-disposition'), /^attachment/);
        isPublic = true;
        assert.equal((await fetch(root + url, { headers: bearer })).status, 503);
        assert.equal((await fetch(root + '/api/upload/' + kind, { method: 'POST', headers: bearer, body })).status, 503);
        isPublic = false;
        assert.equal((await fetch(root + url, { method: 'DELETE', headers: bearer })).status, 204);
        assert.equal((await fetch(root + url, { headers: bearer })).status, 404);
    }
    assert.equal(objects.size, 0);
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
    const form=new FormData();
    form.set('image',new Blob([png],{type:'image/png'}),'shared.png');
    const stored=await fetch(root+'/api/upload/image',{method:'POST',headers:bearer,body:form});
    const {key,url}=await stored.json();
    const body={title:'Protected card',imageUrl:url};
    assert.equal((await call('POST','/wedding-cards',{...other,body})).status,404);
    assert.equal((await call('POST','/wedding-cards',{...user,body})).status,201);
    assert.equal((await fetch(root+url,{method:'DELETE',headers:bearer})).status,404);
    assert.equal((await fetch(root+url,{headers:colleague})).status,200);
    objects.set(key,new Blob([Buffer.from('changed')]));
    assert.equal((await fetch(root+url,{headers:colleague})).status,503);
});
test('catalog writes and historical reads return only private image references', async () => {
    const { env } = await import('../src/config/env.js');
    const key = 'images/123-12a45678-1234-1234-1234-123456789abc.jpg';
    const legacy = env.SUPABASE_URL + '/storage/v1/object/public/' + env.SUPABASE_BUCKET + '/' + key;
    const privatePath = '/api/upload/image/' + key;
    const creds = await login('ADMIN');
    for (const [resource, model, fields] of [
        ['services', prisma.service, { name: 'Test design' }], ['wedding-cards', prisma.weddingCard, { title: 'Test design' }],
    ]) {
        const historical = await model.create({ data: { ...fields, imageUrl: legacy } });
        const item = '/' + resource + '/' + historical.id;
        assert.equal((await call('GET', item, creds)).data.imageUrl, privatePath);
        assert.equal((await call('GET', '/' + resource + '?search=Test%20design', creds)).data.data[0].imageUrl, privatePath);
        const updated = await call('PUT', item, { ...creds, body: { imageUrl: privatePath } });
        assert.equal(updated.status, 200);
        assert.equal(updated.data.imageUrl, privatePath);
        assert.equal((await call('PUT', item, { ...creds, body: { imageUrl: 'https://example.invalid/design.jpg' } })).status, 400);
        await model.update({ where: { id: historical.id }, data: { imageUrl: 'https://example.invalid/old.jpg' } });
        assert.equal((await call('GET', item, creds)).data.imageUrl, null);
    }
});
test('staff operations retain their role checks behind the common API gate', async () => {
    const user = await login('USER'), admin = await login('ADMIN');
    const service = await call('POST', '/services', { ...user, body: { name: 'Sample binding' } });
    assert.equal(service.status, 201);
    const url = '/services/' + service.data.id;
    assert.equal((await call('GET', url, user)).status, 200);
    assert.equal((await call('DELETE', url, user)).status, 403);
    assert.equal((await call('DELETE', url, admin)).status, 204);
    assert.equal((await call('POST', '/orders', { ...user, body: { orderNo: 'TEST-1' } })).status, 201);
});
test('repeated bootstrap preserves an existing non-admin role and password hash', async () => {
    const {id,email}=accounts.USER;
    const before=await prisma.user.findUnique({where:{id}});
    const r=spawnSync(process.execPath,['prisma/seed.js'],{env:{...process.env,SEED_ADMIN_EMAIL:email.toUpperCase(),SEED_ADMIN_PASSWORD:randomBytes(20).toString('hex')},encoding:'utf8'});
    assert.equal(r.status,0);
    const after=await prisma.user.findUnique({where:{id}});
    assert.equal(after.role,'USER'); assert.ok(after.password===before.password);
});
test('password change verifies the old password and invalidates all sessions for that user', async () => {
    const display = await present('USER');
    const first=await login('USER'), second=await login('USER'), other=await login();
    const newPassword=randomBytes(16).toString('hex');
    const change=currentPassword=>call('PUT','/auth/change-password',{...first,body:{currentPassword,newPassword}});
    assert.equal((await change(newPassword)).status,400);
    assert.equal((await change(accounts.USER.password)).status,204);
    assert.equal((await call('GET', '/display', display)).status, 401);
    assert.equal((await call('POST', '/auth/unlock', { cookie: display.counterCookie, body: { pin: accounts.USER.pin } })).status, 401);
    for(const creds of [first,second]){
        assert.equal((await call('GET','/auth/me',creds)).status,401);
        assert.equal((await call('POST','/auth/refresh',creds)).status,401);
    }
    assert.equal((await call('GET','/auth/me',other)).status,200);
    assert.equal((await call('POST','/auth/login',{body:accounts.USER})).status,401);
    assert.equal((await call('POST','/auth/login',{body:{email:accounts.USER.email,password:newPassword}})).status,200);
});

test('readiness distinguishes database outages without exposing errors',async t=>{
    const ok=await fetch(root+'/ready');
    assert.equal(ok.status,200);
    assert.ok(ok.headers.get('x-request-id'));
    const {default:db}=await import('../src/lib/prisma.js');
    const query=db.$queryRaw;
    try{
        db.$queryRaw=async()=>{throw Object.assign(new Error('private marker'),{code:'P1001'});};
        const failed=await fetch(root+'/ready');
        assert.equal(failed.status,503);
        assert.notEqual(ok.headers.get('x-request-id'),failed.headers.get('x-request-id'));
        const body=await failed.json();
        assert.equal(body.error.requestId,failed.headers.get('x-request-id'));
        assert.ok(!JSON.stringify(body).includes('private marker'));
        assert.equal((await fetch(root+'/health')).status,200);
    }finally{db.$queryRaw=query;}
});
