import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { access, readdir, readFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import express from 'express';
import { fixture } from './fixture.js';

const require = createRequire(import.meta.url);
const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
const smoke=process.env.ERP_PRODUCTION_SMOKE && process.env.ERP_PRODUCTION_SMOKE===process.env.ERP_TEST_DB;
let liveStorage;
let uploadRoot, origin, server, browser, prisma, accounts;

before(async () => {
    const { chromium } = require(process.env.ERP_PLAYWRIGHT_PATH || 'playwright-core');
    await access(dist + 'index.html');
    const site = express();
    const args=['--enable-unsafe-swiftshader'];
    if(smoke){
        const {productionServer}=await import('./production-smoke.js');
        server=await productionServer(site,args);
    }else server=require('node:http').createServer(site);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    origin = (smoke?'https':'http')+'://127.0.0.1:' + server.address().port;
    process.env.CLIENT_URL = origin;
    uploadRoot=process.env.ERP_TEST_UPLOAD_ROOT;
    ({ prisma, accounts } = await fixture());
    const { default: api } = await import('../src/app.js');
    if(smoke){
        const {trackObjects}=await import('./production-smoke.js');
        liveStorage=await trackObjects();
    }else if(process.env.ERP_LIVE_STORAGE_DB===process.env.ERP_TEST_DB){
        liveStorage=await (await import('./live-storage.js')).connectTestBucket();
    }
    site.use((req, res, next) => req.path.startsWith('/api/') ? api(req, res, next) : next());
    site.use(express.static(dist));
    site.get('*', (req, res) => res.sendFile('index.html', { root: dist }));
    browser = await chromium.launch({ headless: true, args });
});

after(async () => {
    await browser?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await prisma?.$disconnect();
    await liveStorage?.verifyAndClean();
});

async function openCounter(t) {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } });
    t.after(() => context.close());
    context.setDefaultTimeout(15000);
    await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
        return route.abort();
    });
    const page=await context.newPage();
    page.on('pageerror',error=>console.log('CHECK script error',error.name));
    page.on('console',entry=>{
        if(entry.type()==='error' && !entry.text().startsWith('Failed to load resource'))
            console.log('CHECK console error',entry.text().includes('WebGL')?'graphics':'other');
    });
    page.on('requestfailed',request=>{
        if(!request.failure()?.errorText.includes('ABORTED'))console.log('CHECK network failure',request.resourceType(),request.failure()?.errorText);
    });
    return {context,page};
}

async function fillPrivate(field, value) {
    try { await field.fill(value); }
    catch { throw new Error('Credential field unavailable'); }
}

async function login(page, role) {
    await page.locator('input[name=email]').fill(accounts[role].email);
    await fillPrivate(page.locator('input[name=pass]'), accounts[role].password);
    await page.getByRole('button', { name: 'Login', exact: true }).click();
}

const staffHeaders = '.ph-topbar, .ord-topbar, .svc-topbar, .set-topbar, .wc-btn-add';
test('direct visits to staff pages and the display redirect an anonymous browser to Login', async t => {
    const { page } = await openCounter(t);
    await page.addInitScript(() => {
        localStorage.setItem('token', 'obsolete');
        localStorage.setItem('user', JSON.stringify({ role: 'ADMIN' }));
        sessionStorage.setItem('erp.publicCatalog', JSON.stringify([{ title: 'Old counter snapshot' }]));
        window.sawPrivateContent = false;
        new MutationObserver(() => {
            if (document.querySelector('.wc-badge-customer, .wc-card-title, .ph-topbar, .ord-topbar, .svc-topbar, .set-topbar, .wc-btn-add')
                || document.body?.textContent.includes('Old counter snapshot')) window.sawPrivateContent = true;
        }).observe(document, { childList: true, subtree: true });
    });
    for (const path of ['/dashboard', '/orders', '/services', '/settings', '/wedding-cards', '/wedding-cards/display']) {
        await page.goto(origin + path);
        await page.waitForURL('**/login');
        await page.locator('.login-form').waitFor();
        assert.equal(await page.locator(staffHeaders).count(), 0);
        assert.ok(await page.evaluate(() => !localStorage.getItem('token') && !localStorage.getItem('user')));
        assert.ok(await page.evaluate(() => !window.sawPrivateContent && !sessionStorage.getItem('erp.publicCatalog')));
    }
});

test('staff navigation, reload, draft preservation and logout across tabs and history', async t => {
    const { context, page } = await openCounter(t);
    await page.goto(origin + '/orders');
    await login(page, 'ADMIN');
    await page.locator('.ord-hero-title').waitFor();
    await page.getByTitle('User Profile').click();
    await page.locator('.ord-dropdown-item').filter({ hasText: 'Services' }).click();
    await page.locator('.svc-hero-title').waitFor();
    await page.locator('.svc-topbar-brand').click();
    await page.locator('.ph-main-title').waitFor();
    await page.getByTitle('Profile Options').click();
    await page.locator('.ph-dropdown-item').filter({ hasText: 'Settings' }).click();
    await page.getByRole('heading', { name: 'Create Staff Account' }).waitFor();
    await page.reload();
    const name = page.locator('.set-card:has(input[name=password]) input[name=name]');
    await name.fill('Unsaved staff name');
    const recheck = page.waitForResponse(r => r.url() === origin + '/api/auth/me' && r.status() === 200);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await recheck;
    assert.equal(await name.inputValue(), 'Unsaved staff name');
    const second = await context.newPage();
    await second.goto(origin + '/orders');
    await second.locator('.ord-hero-title').waitFor();
    await page.getByRole('button', { name: 'Log Out', exact: true }).click();
    const revoked = page.waitForResponse(r => r.url() === origin + '/api/auth/logout' && r.status() === 204);
    await page.getByRole('button', { name: 'Yes, Log Out' }).click();
    await revoked;
    await Promise.all([page.waitForURL('**/login'), second.waitForURL('**/login')]);
    assert.ok(!(await context.cookies()).some(cookie => cookie.name === 'erpRefresh'));
    await page.goBack();
    await page.waitForURL('**/login');
    await page.locator('.login-form').waitFor();
    assert.equal(await page.locator(staffHeaders).count(), 0);
});

test('a locked counter shows selected designs across reloads and requires the staff PIN after Back', async t => {
    const { context, page } = await openCounter(t);
    await page.goto(origin + '/settings');
    await login(page, 'ADMIN');
    const user = accounts.USER;
    const newPin = String((Number(user.pin) + 1) % 10000).padStart(4, '0');
    await page.locator('#staff-account option[value="' + user.id + '"]').waitFor({ state: 'attached' });
    await page.locator('#staff-account').selectOption(String(user.id));
    await fillPrivate(page.locator('#staff-pin'), newPin);
    await fillPrivate(page.locator('#staff-admin-password'), accounts.ADMIN.password);
    const saved = page.waitForResponse(r => r.url() === origin + '/api/auth/users/' + user.id + '/display-pin' && r.status() === 204);
    await page.getByRole('button', { name: 'Save Employee PIN' }).click();
    await saved;
    const oldPin = user.pin;
    user.pin = newPin;
    await page.goto(origin + '/login');
    await login(page, 'USER');
    await page.locator('.wc-btn-add').waitFor();
    await page.goto(origin + '/wedding-cards');
    await page.locator('.wc-btn-add').waitFor();
    const secondTab = await context.newPage();
    await secondTab.goto(origin + '/orders');
    await secondTab.locator('.ord-hero-title').waitFor();
    await page.getByRole('button', { name: 'Royal', exact: true }).click();
    await page.getByRole('button', { name: 'Display Cards' }).click();
    await fillPrivate(page.locator('#pin-slot-0'), oldPin);
    await page.getByRole('button', { name: 'Verify & Display Cards' }).click();
    await page.getByText('Incorrect display PIN.', { exact: true }).waitFor();
    await fillPrivate(page.locator('#pin-slot-0'), user.pin);
    await page.getByRole('button', { name: 'Verify & Display Cards' }).click();
    await page.locator('.wc-badge-customer').waitFor();
    assert.equal(await page.locator('.wc-btn-add, .wc-card-price, .wc-card-stock, .wc-profile-container').count(), 0);
    assert.ok(!(await context.cookies()).some(cookie => cookie.name === 'erpRefresh'));
    assert.equal(await page.getByRole('button', { name: 'Order Now' }).count(), 1);
    assert.equal(await page.locator('.wc-order-modal').count(), 0);
    await page.reload();
    await page.locator('.wc-badge-customer').waitFor();
    assert.deepEqual(await page.locator('.wc-card-title').allTextContents(), ['Royal Elegance Invite']);
    await secondTab.waitForURL('**/wedding-cards/unlock');
    assert.equal(await secondTab.locator(staffHeaders).count(), 0);
    await secondTab.close();
    await page.goBack();
    await page.waitForURL('**/wedding-cards/unlock');
    await page.goto(origin + '/dashboard');
    await page.waitForURL('**/wedding-cards/unlock');
    await page.goto(origin + '/wedding-cards/display');
    await page.getByRole('button', { name: 'Exit Customer View' }).click();
    await page.waitForURL('**/wedding-cards/unlock');
    await page.reload();
    await fillPrivate(page.locator('#unlock-pin'), oldPin);
    await page.getByRole('button', { name: 'Verify & Exit Customer View' }).click();
    await page.getByText('Incorrect display PIN.', { exact: true }).waitFor();
    await fillPrivate(page.locator('#unlock-pin'), user.pin);
    await page.getByRole('button', { name: 'Verify & Exit Customer View' }).click();
    await page.locator('.wc-btn-add').waitFor();
    assert.deepEqual((await context.cookies()).filter(c => c.name.startsWith('erp')).map(c => c.name), ['erpRefresh']);
    assert.equal(await page.locator('.wc-order-modal').count(), 0);
    await page.goto(origin + '/settings');
    await page.locator('.set-hero-title').waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Create Staff Account' }).count(), 0);
});

test('authorized thumbnail renders and underlying session expiry sends an idle counter to login', async t => {
    const { context, page } = await openCounter(t);
    // Generate a synthetic image in the browser and exercise the staff editor.
    await page.goto(origin + '/login');
    await login(page, 'ADMIN');
    await page.getByRole('button', { name: 'Add Wedding Card' }).click();
    const png = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 1000;
        canvas.height = 500;
        return canvas.toDataURL('image/png').split(',')[1];
    });
    await page.locator('.wc-modal input[type=file]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await page.locator('.wc-img-preview').waitFor();
    await page.locator('input[name=title]').fill('Counter thumbnail');
    await page.locator('input[name=category]').fill('Counter samples');
    await page.locator('input[name=price]').fill('10');
    await page.locator('input[name=stock]').fill('1');
    await page.locator('.wc-modal button[type=submit]').click();
    await page.getByRole('button', { name: 'Display Cards' }).click();
    await fillPrivate(page.locator('#pin-slot-0'), accounts.ADMIN.pin);
    await page.getByRole('button', { name: 'Verify & Display Cards' }).click();
    await page.locator('.wc-badge-customer').waitFor();
    await page.waitForFunction(() => document.querySelector('img[alt="Counter thumbnail"]')?.naturalWidth === 640);
    const cookie = (await context.cookies()).find(c => c.name === 'erpDisplay');
    const hash = createHash('sha256').update('counter-display:' + cookie.value).digest('hex');
    const result = await prisma.authSession.updateMany({ where: { userId: accounts.ADMIN.id, displayHash: hash }, data: { expiresAt: new Date(Date.now() + 2500) } });
    assert.equal(result.count, 1);
    await page.goto(origin + '/wedding-cards/display?view=counter');
    await page.locator('.wc-badge-customer').waitFor();
    await page.waitForURL('**/login');
    await page.goBack();
    await page.waitForURL('**/login');
    assert.equal(await page.locator('.wc-card-title').count(), 0);
});

test('the five-minute presentation ends while a valid counter remains PIN-locked', async t => {
    const { page } = await openCounter(t);
    await page.goto(origin + '/login');
    await login(page, 'ADMIN');
    await page.getByRole('button', { name: 'Display Cards' }).click();
    await fillPrivate(page.locator('#pin-slot-0'), accounts.ADMIN.pin);
    await page.getByRole('button', { name: 'Verify & Display Cards' }).click();
    await page.locator('.wc-badge-customer').waitFor();
    const clock = Date.now();
    t.mock.timers.enable({ apis: ['Date'], now: clock });
    t.mock.timers.tick(5 * 60000 + 1000);
    await page.waitForURL('**/wedding-cards/unlock');
    await page.locator('#unlock-pin').waitFor();
    assert.equal(await page.locator(staffHeaders + ', .wc-card-title').count(), 0);
    await page.goto(origin + '/wedding-cards/display');
    await page.waitForURL('**/wedding-cards/unlock');
    await fillPrivate(page.locator('#unlock-pin'), accounts.ADMIN.pin);
    await page.getByRole('button', { name: 'Verify & Exit Customer View' }).click();
    await page.locator('.wc-btn-add').waitFor();
});

test('production assets exclude catalog artwork and business reference datasets', async () => {
    const privateDir = fileURLToPath(new URL('../private/catalog/', import.meta.url));
    const originals = await Promise.all((await readdir(privateDir)).map(name => readFile(join(privateDir, name))));
    assert.equal(originals.length, 7);
    const samples = ['Royal Elegance Invite', 'Pastel watercolor florals', 'Quick-Set High Gloss', 'Classic Recycled Kraft Board', 'Initial festival batch replenishment'];
    const files = await readdir(dist, { recursive: true, withFileTypes: true });
    for (const file of files.filter(entry => entry.isFile())) {
        const bytes = await readFile(join(file.parentPath, file.name));
        for (const original of originals) {
            assert.ok(!bytes.includes(original) && !bytes.includes(original.toString('base64')), file.name + ' contains private artwork');
        }
        for (const sample of samples) assert.ok(!bytes.includes(sample), file.name + ' embeds a private dataset');
    }
});

test('administrator manages staff accounts in Settings while employees retain only personal password controls', async t => {
    const { page } = await openCounter(t);
    await page.goto(origin + '/settings');
    await login(page, 'ADMIN');
    const email = randomBytes(8).toString('hex') + '@example.invalid';
    await page.locator('.set-card:has(input[name=password]) input[name=name]').fill('Managed employee');
    await page.locator('.set-card:has(input[name=password]) input[name=email]').fill(email);
    await fillPrivate(page.locator('input[name=password]'), randomBytes(16).toString('hex'));
    const created = page.waitForResponse(r => r.url().endsWith('/api/auth/users') && r.request().method() === 'POST' && r.status() === 201);
    await page.getByRole('button', { name: 'Create Account', exact: true }).click();
    const account = (await (await created).json()).user;
    await page.locator('#staff-account option[value="' + account.id + '"]').waitFor({ state: 'attached' });
    await page.locator('#staff-account').selectOption(String(account.id));
    const managed = action => page.waitForResponse(r => r.url().endsWith('/api/auth/users/' + account.id + action) && r.request().method() !== 'GET');
    let changed = managed('');
    await page.getByRole('button', { name: 'Deactivate Account', exact: true }).click();
    assert.equal((await changed).status(), 200);
    await page.getByRole('button', { name: 'Activate Account', exact: true }).waitFor();
    changed = managed('');
    await page.getByRole('button', { name: 'Activate Account', exact: true }).click();
    assert.equal((await changed).status(), 200);
    const password = randomBytes(16).toString('hex');
    await fillPrivate(page.locator('#staff-password'), password);
    changed = managed('/password');
    await page.getByRole('button', { name: 'Reset Employee Password', exact: true }).click();
    assert.equal((await changed).status(), 204);
    await fillPrivate(page.locator('#staff-pin'), '7308');
    await fillPrivate(page.locator('#staff-admin-password'), accounts.ADMIN.password);
    changed = managed('/display-pin');
    await page.getByRole('button', { name: 'Save Employee PIN', exact: true }).click();
    assert.equal((await changed).status(), 204);
    const { page: employee } = await openCounter(t);
    await employee.goto(origin + '/settings');
    await employee.locator('input[name=email]').fill(email);
    await fillPrivate(employee.locator('input[name=pass]'), password);
    await employee.getByRole('button', { name: 'Login', exact: true }).click();
    await employee.locator('.set-hero-title').waitFor();
    assert.equal(await employee.locator('#staff-account, #pin-password, .set-card:has(input[name=password]) input[name=name]').count(), 0);
    await employee.getByRole('button', { name: 'Update Password', exact: true }).waitFor();
});

test('idle staff screen renews access and returns to Login when another device changes the password', async t => {
    const { page } = await openCounter(t);
    const { page: other } = await openCounter(t);
    for (const device of [page, other]) {
        await device.goto(origin + '/settings');
        await login(device, 'USER');
        await device.locator('.set-hero-title').waitFor();
    }
    const isRefresh = response => response.url() === origin + '/api/auth/refresh';
    await other.waitForResponse(response => isRefresh(response) && response.status() === 200);
    const next = randomBytes(20).toString('hex');
    await fillPrivate(page.locator('input[name=current]'), accounts.USER.password);
    await fillPrivate(page.locator('input[name=next]'), next);
    await fillPrivate(page.locator('input[name=confirm]'), next);
    const denied = other.waitForResponse(response => isRefresh(response) && response.status() === 401);
    await page.getByRole('button', { name: 'Update Password' }).click();
    accounts.USER.password=next;
    await Promise.all([denied, page.waitForURL('**/login'), other.waitForURL('**/login')]);
    assert.equal(await other.locator(staffHeaders).count(), 0);
});

test('failed order stays open, then edits and payment survive signout, storage clearing and another employee', async t=>{
    const {page,context}=await openCounter(t);
    await page.goto(origin+'/login');
    await login(page,'ADMIN');
    await page.locator('.wc-btn-display').click();
    await fillPrivate(page.locator('#pin-slot-0'), accounts.ADMIN.pin);
    await page.getByRole('button', {name:'Verify & Display Cards'}).click();
    await page.locator('.wc-card').filter({hasText:'Royal Elegance Invite'}).locator('.wc-btn-order').click();
    await fillPrivate(page.locator('#unlock-pin'), String((Number(accounts.ADMIN.pin)+1)%10000).padStart(4,'0'));
    await page.locator('.wc-pin-dialog button[type=submit]').click();
    await page.getByText('Incorrect display PIN.',{exact:true}).waitFor();
    assert.equal(await page.locator('.wc-order-modal, .wc-card-price, .wc-btn-add').count(),0);
    await page.reload();
    await fillPrivate(page.locator('#unlock-pin'), accounts.ADMIN.pin);
    await page.locator('.wc-pin-dialog button[type=submit]').click();
    await page.locator('.wc-order-modal h2').filter({hasText:'Royal Elegance Invite'}).waitFor();
    assert.equal(await page.locator('.wc-order-modal [name=price]').inputValue(),'45');
    await page.locator('[name=quantity]').fill('12');
    await page.locator('[name=advanceAmount]').fill('100');
    await page.locator('[name=expectedDeliveryDate]').fill('2035-01-01');
    await page.locator('[name=description]').fill('Persistence proof');
    const sheet=await context.newPage();
    await sheet.setContent('<h1>Print proof</h1><p>Royal Elegance Invite</p>');
    const pdf=await sheet.pdf({format:'A4'});
    await sheet.close();
    await page.locator('.wc-order-modal input[type=file]').setInputFiles({name:'job.pdf',mimeType:'application/pdf',buffer:pdf});
    await page.route('**/api/print-orders',route=>route.fulfill({status:503,json:{}}),{times:1});
    const uploaded=page.waitForResponse(r=>r.url().endsWith('/api/upload/document'));
    await page.locator('.wc-btn-order-submit').click();
    assert.equal((await uploaded).status(),201);
    await page.locator('.wc-toast').filter({hasText:'service'}).waitFor();
    assert.equal(await page.locator('.wc-order-modal').count(),1);
    await page.locator('.wc-btn-order-submit').click();
    await page.locator('.wc-order-modal').waitFor({state:'detached'});
    await page.goto(origin+'/orders');
    await page.locator('summary').filter({hasText:'Royal Elegance Invite'}).first().click();
    await page.locator('[name=quantity]').first().fill('13');
    await page.getByText('Save order',{exact:true}).first().click();
    await page.locator('td').filter({hasText:/^13$/}).first().waitFor();
    assert.equal(await page.locator('.ord-advance-cell').first().innerText(),'₹100');
    assert.equal(await page.locator('.ord-remaining-cell').first().innerText(),'₹485');
    await page.locator('.ord-status-select').first().selectOption('Paid & Complete');
    await page.getByLabel('Final payment method').first().selectOption('Cash');
    await page.locator('.ord-btn-confirm').first().click();
    await page.locator('.ord-btn-confirm').waitFor({state:'detached'});
    await page.goto(origin+'/dashboard');
    await page.locator('.ph-stat-revenue .ph-stat-value').waitFor();
    const paid=await prisma.order.aggregate({where:{status:'COMPLETED'},_sum:{total:true}});
    assert.equal(paid._sum.total.toFixed(2),'585.00');
    assert.equal(await page.locator('.ph-stat-revenue .ph-stat-value').innerText(),'₹'+paid._sum.total);
    assert.equal(await page.locator('.ph-stat-remaining .ph-stat-value').innerText(),'0');
    await context.request.post(origin+'/api/auth/logout');
    await page.evaluate(()=>localStorage.clear());
    await page.goto(origin+'/orders');
    await login(page,'ADMIN');
    await page.locator('.ord-tab-btn').last().click();
    await page.locator('summary').filter({hasText:'Royal Elegance Invite'}).first().waitFor();
    const other=(await openCounter(t)).page;
    await other.goto(origin+'/orders');
    await login(other,'USER');
    await other.locator('.ord-hero-title').waitFor();
    await other.reload();
    await other.locator('.ord-tab-btn').last().click();
    await other.locator('summary').filter({hasText:'Royal Elegance Invite'}).first().click();
    await other.getByText(/Persistence proof/).first().waitFor();
    const downloaded=other.waitForEvent('download');
    await other.getByText('job.pdf',{exact:true}).click();
    const received=await downloaded;
    assert.equal(received.suggestedFilename(),'job.pdf');
    assert.ok((await readFile(await received.path())).equals(pdf));
});

test('stock additions and ink invoices persist after reload',async t=>{
    const {page}=await openCounter(t);
    await page.goto(origin+'/services');
    await login(page,'ADMIN');
    await page.locator('.svc-tab-btn').nth(1).click();
    await page.locator('.svc-btn-add-stock').first().click();
    await page.getByPlaceholder('e.g. Golden Royal Invitation').fill('Inventory proof');
    await page.getByPlaceholder('e.g. 100',{exact:true}).fill('25');
    await page.getByPlaceholder('e.g. 45',{exact:true}).fill('20');
    await page.getByText('Confirm Stock Addition').click();
    await page.getByText('Inventory proof',{exact:true}).first().waitFor();
    await page.reload();
    await page.locator('.svc-tab-btn').nth(1).click();
    await page.getByText('Inventory proof',{exact:true}).first().waitFor();
    await page.locator('.svc-tab-btn').nth(2).click();
    await page.locator('.svc-btn-add-cart').first().click();
    await page.locator('.svc-btn-add-stock').first().click();
    const saved=page.waitForResponse(r=>r.url().endsWith('/api/ink-purchases'));
    await page.locator('.svc-btn-confirm-purchase').click();
    const invoice=await (await saved).json();
    assert.ok(invoice.total>0);
    await page.reload();
    await page.locator('.svc-tab-btn').nth(2).click();
    await page.getByText('Purchase History',{exact:true}).click();
    await page.getByText(invoice.orderId,{exact:true}).waitFor();
});

test('shared shop, customer and service price are loaded from PostgreSQL',async t=>{
    const {page}=await openCounter(t);
    await page.goto(origin+'/settings');
    await login(page,'ADMIN');
    const panel=text=>page.locator('details.set-card').filter({hasText:text});
    for(const [label,name] of [['Manage customers','Test buyer'],['Shop settings','Shared shop']]){
        const card=panel(label);
        await card.locator('summary').click();
        await card.locator('input[name=name]').fill(name);
        await card.locator('button').first().click();
        await card.getByRole('status').filter({hasText:/saved/i}).waitFor();
        if(label==='Manage customers'){
            await card.locator('[name=name]').fill('Edited buyer');
            const update=page.waitForResponse(r=>r.request().method()==='PUT' && r.url().includes('/api/customers/'));
            await card.locator('button').first().click();
            assert.equal((await update).status(),200);
        }
    }
    await page.goto(origin+'/services');
    const products=panel('Manage services');
    await products.locator('summary').click();
    await products.locator('[name=name]').fill('Test binding');
    await products.locator('[name=basePrice]').fill('42.50');
    await products.locator('button').first().click();
    await products.getByRole('status').filter({hasText:/saved/i}).waitFor();
    await products.locator('[name=basePrice]').fill('48.25');
    const changed=page.waitForResponse(r=>r.request().method()==='PUT' && r.url().includes('/api/services/'));
    await products.locator('button').first().click();
    assert.equal((await changed).status(),200);
    const other=(await openCounter(t)).page;
    await other.goto(origin+'/settings');
    await login(other,'USER');
    await other.getByText('Shop settings',{exact:true}).click();
    assert.equal(await other.locator('details').filter({hasText:'Shop settings'}).locator('[name=name]').inputValue(),'Shared shop');
    await other.goto(origin+'/services');
    await other.getByText('Manage services',{exact:true}).click();
    await other.locator('details.set-card select').first().selectOption({label:'Test binding'});
    assert.equal(await other.locator('[name=basePrice]').inputValue(),'48.25');
    await other.goto(origin+'/wedding-cards');
    await other.locator('.wc-card').first().getByRole('button',{name:'Order Now'}).click();
    await other.locator('select[name=customerId] option').filter({hasText:'Edited buyer'}).waitFor({state:'attached'});
});

test('empty catalogue, private carousel, manual PIN entry and persisted card CRUD',async t=>{
    const {page}=await openCounter(t);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    page.on('response',r=>{
        if(r.status()>=400 && r.url().startsWith(origin+'/api/'))
            console.log('Browser API',r.request().method(),new URL(r.url()).pathname.split('/')[2],r.status());
    });
    const where={id:{in:(await prisma.weddingCard.findMany({where:{isActive:true},select:{id:true}})).map(c=>c.id)}};
    await prisma.weddingCard.updateMany({where,data:{isActive:false}});
    t.after(()=>prisma.weddingCard.updateMany({where,data:{isActive:true}}));
    await page.goto(origin+'/login');
    await login(page,'ADMIN');
    await page.locator('.wc-empty').waitFor();
    await page.locator('.wc-btn-display').click();
    await page.locator('.wc-gallery-choice').waitFor();
    const submit=page.locator('.wc-pin-dialog button[type=submit]');
    assert.ok(await submit.isDisabled());
    await page.getByRole('checkbox').check();
    assert.ok(await submit.isEnabled());
    const enter=async pin=>{
        await page.locator('.wc-otp-slot').first().focus();
        for(const digit of pin)await page.keyboard.press(digit);
        await submit.click();
    };
    const wrong=String((Number(accounts.ADMIN.pin)+1)%10000).padStart(4,'0');
    await enter(wrong);
    await page.getByText('Incorrect display PIN.',{exact:true}).waitFor();
    await enter(accounts.ADMIN.pin);
    await page.locator('.wc-badge-customer').waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll('.wc-hero-carousel-container img')].filter(i=>i.naturalWidth).length===7);
    await page.locator('.wc-hero-carousel-container').click();
    const preview=page.getByAltText('Selected Wedding Card');
    await preview.waitFor();
    await preview.locator('..').locator('button').click();
    await preview.waitFor({state:'detached'});
    await page.locator('.wc-btn-admin-mode').click();
    await enter(accounts.ADMIN.pin);
    await page.locator('.wc-btn-add').click();
    const modal=page.locator('.wc-modal');
    const save=modal.locator('[type=submit]');
    await save.click();
    assert.ok(await modal.isVisible());
    const png=await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]);
    await modal.locator('[type=file]').setInputFiles({name:'proof.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await modal.locator('.wc-img-preview').waitFor();
    await modal.locator('[name=title]').fill('Real disk proof');
    await modal.locator('[name=category]').fill('Royal');
    await modal.locator('[name=price]').fill('12.50');
    await modal.locator('[name=stock]').fill('8');
    await save.click();
    await modal.waitFor({state:'detached'});
    const card=await prisma.weddingCard.findFirstOrThrow({where:{title:'Real disk proof'}});
    assert.ok(Buffer.from(png,'base64').equals(await readFile(join(uploadRoot,'image',card.imageUrl.split('/').at(-1)))));
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('img[alt="Real disk proof"]')?.naturalWidth===300);
    await page.getByRole('button',{name:'Royal',exact:true}).click();
    await page.locator('[title="Edit card"]').click();
    await modal.locator('[name=category]').fill('Custom');
    await modal.locator('[name=addStock]').fill('4');
    await save.click();
    await page.locator('.wc-card').filter({hasText:'Custom'}).waitFor();
    assert.equal((await prisma.weddingCard.findUniqueOrThrow({where:{id:card.id}})).stock,12);
    await page.getByRole('button',{name:'Order Now'}).click();
    assert.equal(await modal.locator('[name=price]').inputValue(),'12.5');
    await modal.locator('.wc-modal-close').click();
    const target='/api/wedding-cards/'+card.id;
    let requests=0;
    page.on('request',r=>{if(r.method()==='DELETE' && new URL(r.url()).pathname===target)requests++;});
    const current=()=>prisma.weddingCard.findUniqueOrThrow({where:{id:card.id}});
    const history=()=>prisma.stockHistory.findMany({where:{cardId:card.id},orderBy:{id:'asc'}});
    const before=await current(), entries=await history();
    assert.equal(entries.length,2);
    await page.locator('[title="Edit card"]').click();
    await modal.locator('.wc-modal-close').click();
    const trash=page.getByRole('button',{name:'Delete Real disk proof'});
    const dialog=page.getByRole('dialog',{name:'Delete wedding card?'});
    await trash.click();
    await dialog.getByText('Real disk proof',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Cancel'}).click();
    await trash.click();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.equal(requests,0);
    assert.deepEqual(await current(),before);
    const confirm=dialog.getByRole('button',{name:'Delete card'});
    await page.route(url=>url.pathname===target,r=>r.fulfill({status:503,json:{}}),{times:1});
    await trash.click();
    await confirm.click();
    await page.locator('.wc-toast').filter({hasText:'Could not remove card'}).waitFor();
    assert.deepEqual(await current(),before);
    await trash.click();
    await confirm.click();
    await page.locator('.wc-toast').filter({hasText:'removed from inventory'}).waitFor();
    await page.reload();
    await page.locator('.wc-empty').waitFor();
    assert.equal((await current()).isActive,false);
    assert.deepEqual(await history(),entries);
    assert.deepEqual(errors,[]);
});

test('invalid prices, double click, competing employee edit and administrator cancellation',async t=>{
    const {page}=await openCounter(t);
    await page.goto(origin+'/login');
    await login(page,'ADMIN');
    await page.locator('.wc-card').first().getByRole('button',{name:'Order Now'}).click();
    const modal=page.locator('.wc-order-modal');
    const field=name=>modal.locator('[name='+name+']');
    await field('expectedDeliveryDate').fill('2035-01-01');
    for(const [name,value,valid] of [['quantity','0','3'],['price','-1','0.10'],['advanceAmount','0.31','0.20']]){
        await field(name).fill(value);
        await modal.locator('.wc-btn-order-submit').click();
        assert.equal(await field(name).evaluate(el=>el.validity.valid),false);
        await field(name).fill(valid);
    }
    await field('description').fill('Concurrency proof');
    const saved=page.waitForResponse(r=>r.url().endsWith('/api/print-orders'));
    await modal.locator('.wc-btn-order-submit').dblclick();
    const order=await (await saved).json();
    assert.equal(order.remainingAmount,0.1);
    assert.equal(await prisma.order.count({where:{notes:'Concurrency proof'}}),1);
    const other=(await openCounter(t)).page;
    await other.goto(origin+'/orders');
    await login(other,'USER');
    await page.goto(origin+'/orders');
    const details=p=>p.locator('details').filter({hasText:order.orderNo});
    for(const p of [page,other])await details(p).locator('summary').click();
    assert.equal(await details(other).getByText('Cancel order').count(),0);
    await details(other).locator('[name=quantity]').fill('5');
    await details(other).getByText('Save order').click();
    await other.getByText('Order updated.',{exact:true}).waitFor();
    await details(page).locator('[name=quantity]').fill('4');
    await details(page).getByText('Save order').click();
    await page.getByText('Order changed. Reload and try again.').waitFor();
    await page.reload();
    await details(page).locator('summary').click();
    assert.equal(await details(page).locator('[name=quantity]').inputValue(),'5');
    page.once('dialog',dialog=>dialog.accept());
    await details(page).getByText('Cancel order').click();
    await details(page).waitFor({state:'detached'});
    await other.reload();
    await other.locator('.ord-hero-title').waitFor();
    assert.equal(await details(other).count(),0);
    const retained=await prisma.order.findUniqueOrThrow({where:{id:order.id}});
    assert.equal(retained.status,'CANCELLED');
    assert.equal(retained.total.toFixed(2),'0.50');
});

test('staff billing, overdue balances, reversal, invoice printing, report exports and inventory thresholds',async t=>{
    const {page}=await openCounter(t);
    const {day}=await import('../src/services/financial.js');
    const today=day(new Date()),yesterday=day(Date.now()-86400000);
    const buyer=await prisma.customer.create({data:{name:'Billing buyer',phone:'12345'}});
    await prisma.shop.upsert({where:{id:1},create:{name:'Invoice shop'},update:{name:'Invoice shop'}});
    const card=await prisma.weddingCard.create({data:{title:'Billing design',stock:3,priceFrom:25}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    page.on('response',r=>{if(r.status()>=400 && r.url().includes('/api/'))console.log('Browser API',r.request().method(),new URL(r.url()).pathname,r.status());});
    const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
    await page.goto(origin+'/wedding-cards');
    await login(page,'ADMIN');
    await button('Order Now',page.locator('.wc-card').filter({hasText:card.title})).click();
    const modal=page.locator('.wc-order-modal');
    await modal.locator('[name=customerId]').selectOption(String(buyer.id));
    await modal.locator('[name=quantity]').fill('4');
    await modal.locator('[name=dateOrdered]').fill(yesterday);
    await modal.locator('[name=expectedDeliveryDate]').fill(yesterday);
    await modal.locator('[name=advanceAmount]').fill('10');
    await modal.getByLabel('Advance method').selectOption('Cash');
    await modal.locator('.wc-btn-order-submit').click();
    await modal.waitFor({state:'detached'});
    await page.goto(origin+'/orders');
    await button('Deliveries').click();
    await page.getByLabel('Filter records').selectOption('Overdue');
    const panel=page.locator('.biz-panel');
    await panel.locator('summary').filter({hasText:card.title}).waitFor();
    await page.getByLabel('Filter records').selectOption('Due today');
    assert.equal(await panel.locator('summary').filter({hasText:card.title}).count(),0);
    await button('Outstanding').click();
    await page.getByLabel('Search records').fill(buyer.name);
    await panel.locator('summary').click();
    async function pay(amount,method){
        await button('Record payment').click();
        await panel.locator('[name=amount]').fill(amount);
        await panel.locator('[name=method]').selectOption(method);
        const response=page.waitForResponse(r=>r.url().endsWith('/payments'));
        await button('Save payment').dblclick();
        assert.equal((await response).status(),200);
        await button('Record payment').waitFor();
    }
    await pay('20','UPI');
    await pay('30','Bank transfer');
    await panel.getByText(/Outstanding ₹40.00/).waitFor();
    assert.equal(await prisma.payment.count({where:{order:{customerId:buyer.id}}}),3);
    page.once('dialog',dialog=>dialog.accept('Wrong amount'));
    await button('Reverse').last().click();
    await panel.getByText(/Outstanding ₹70.00/).waitFor();
    await button('Generate invoice').click();
    const doc=page.locator('.biz-document');
    await doc.getByText('Balance at issue ₹70.00').waitFor();
    await page.evaluate(()=>{window.addEventListener('beforeprint',()=>document.body.dataset.printed='yes',{once:true});});
    await button('Print / Save PDF').click();
    assert.equal(await page.locator('body').getAttribute('data-printed'),'yes');
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('.ord-topbar').isVisible(),false);
    assert.ok(await doc.isVisible());
    assert.ok((await page.pdf({format:'A4'})).length>3000);
    await page.emulateMedia({media:'screen'});
    await button('Close').click();
    await prisma.customer.update({where:{id:buyer.id},data:{name:'Updated buyer'}});
    await prisma.shop.update({where:{id:1},data:{name:'Changed shop'}});
    await page.reload();
    await button('Invoices').click();
    await panel.locator('button').filter({hasText:buyer.name}).click();
    await doc.getByText('Invoice shop').waitFor();
    await doc.getByText(buyer.name).waitFor();
    await button('Close').click();
    await button('Customers').click();
    await page.getByLabel('Search records').fill('12345');
    await page.getByLabel('Customer history').selectOption(String(buyer.id));
    await panel.locator('summary').click();
    await panel.getByText(/Reversal of/).waitFor();
    await button('Reports').click();
    for(const period of ['Daily','Weekly','Monthly']){
        const fetched=page.waitForResponse(r=>r.url().includes('/api/reports?'));
        await page.getByLabel('Report period').selectOption(period);
        const values=await (await fetched).json();
        await panel.getByText('Business report · '+values.from+' – '+values.to).waitFor();
    }
    await page.getByLabel('Report period').selectOption('Custom');
    await panel.locator('input[type=date]').first().fill(yesterday);
    await panel.getByText(card.title,{exact:true}).waitFor();
    const receipts=await prisma.payment.aggregate({where:{paidOn:{gte:new Date(yesterday),lte:new Date(today)}},_sum:{amount:true}});
    assert.equal(await panel.locator('dl div').filter({hasText:'Net collections'}).locator('dd').innerText(),
        '₹'+Number(receipts._sum.amount).toLocaleString('en-IN',{minimumFractionDigits:2}));
    const csv=page.waitForEvent('download');
    await button('Export CSV').click();
    assert.equal((await csv).suggestedFilename(),'sales-'+yesterday+'-'+today+'.csv');
    await button('Print report').click();
    await doc.getByText(card.title,{exact:true}).waitFor();
    await button('Print / Save PDF').click();
    await button('Close').click();
    await button('Activity').click();
    await panel.getByText(/Invoice generated/).first().waitFor();
    await page.goto(origin+'/services');
    await page.locator('summary').filter({hasText:'Stock alerts'}).click();
    await page.getByLabel('Show all tracked items').check();
    const stock=page.locator('.biz-panel form').filter({hasText:card.title});
    await stock.locator('input').fill('4');
    await button('Save minimum',stock).click();
    await stock.filter({hasText:'Low stock'}).waitFor();
    const other=(await openCounter(t)).page;
    await other.goto(origin+'/services');
    await login(other,'USER');
    await other.locator('summary').filter({hasText:'Stock alerts'}).click();
    await other.locator('.biz-panel form').filter({hasText:card.title}).waitFor();
    assert.equal(await button('Save minimum',other).count(),0);
    await other.goto(origin+'/orders');
    await button('Outstanding',other).click();
    await other.locator('.biz-panel summary').filter({hasText:card.title}).click();
    assert.equal(await button('Activity',other).count(),0);
    assert.equal(await button('Reverse',other).count(),0);
    assert.ok(await button('Record payment',other).isVisible());
    assert.deepEqual(errors,[]);
});

test('Phase 4 acceptance: settlement, dated orders, printed documents and physical stock', async t=>{
    const {page}=await openCounter(t);
    const {day}=await import('../src/services/financial.js');
    const today=day(new Date()),past=day(Date.now()-86400000),future=day(Date.now()+86400000);
    const folder=process.env.ERP_ACCEPTANCE_DIR||uploadRoot;
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    page.on('console',m=>{if(m.type()==='error')console.log('Acceptance console',m.text().startsWith('Failed to load resource')?'Resource error':'Script error');});
    page.on('requestfailed',r=>console.log('Acceptance failed',r.resourceType(),r.failure()?.errorText));
    page.on('response',r=>{if(r.status()>=400)console.log('Acceptance response',r.status(),new URL(r.url()).pathname);});
    const go=path=>page.goto(origin+path);
    const btn=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
    const name='Acceptance Press',design='=Marigold invitation';
    await go('/settings');
    await login(page,'ADMIN');
    for(const [section,value] of [['Shop settings','Lotus Print Studio'],['Manage customers',name]]){
        const editor=page.locator('details.set-card').filter({hasText:section});
        await editor.locator('summary').click();
        await editor.locator('[name=name]').fill(value);
        await editor.locator('[name=address]').fill('Test Street');
        await editor.locator('[name=phone]').fill('0000000100');
        await editor.locator('button').first().click();
        await editor.getByRole('status').filter({hasText:/saved/i}).waitFor();
    }
    const customer=await prisma.customer.findFirstOrThrow({where:{name}});
    await go('/wedding-cards');
    await page.locator('.wc-btn-add').click();
    const modal=page.locator('.wc-modal');
    const fill=(field,value)=>modal.locator('[name='+field+']').fill(String(value));
    for(const [key,value] of Object.entries({title:design,category:'Royal',price:100,stock:10}))await fill(key,value);
    await modal.locator('[type=submit]').click();
    await modal.waitFor({state:'detached'});
    const card=page.locator('.wc-card').filter({hasText:design});
    async function create(quantity,date,label){
        await btn('Order Now',card).click();
        await modal.locator('[name=customerId]').selectOption(String(customer.id));
        await fill('quantity',quantity);
        await fill('dateOrdered',date<today?past:today);
        await fill('expectedDeliveryDate',date);
        await fill('description',label);
        await modal.locator('.wc-btn-order-submit').click();
        await modal.waitFor({state:'detached'});
        return prisma.order.findFirstOrThrow({where:{customerId:customer.id,notes:label}});
    }
    const main=await create(100,past,'Wedding invitations');
    const partial=await create(20,today,'Family set');
    const unpaid=await create(10,future,'Extra set');
    const cancelled=await create(5,past,'Duplicate request');
    await go('/orders');
    const panel=page.locator('.biz-panel');
    const row=o=>page.locator('details').filter({hasText:o.orderNo});
    const tool=async label=>{await btn(label).click();await page.getByLabel('Search records').fill(name);};
    await tool('Deliveries');
    for(const [label,count] of [['Overdue',2],['Due today',1],['Upcoming',1]]){
        await page.getByLabel('Filter records').selectOption(label);
        assert.equal(await panel.locator('summary').count(),count);
    }
    await tool('Outstanding');
    async function pay(order,value,method){
        const target=row(order);
        if(!await target.evaluate(el=>el.open))await target.locator('summary').click();
        await btn('Record payment',target).click();
        await target.locator('[name=amount]').fill(String(value));
        await target.locator('[name=method]').selectOption(method);
        const response=page.waitForResponse(r=>r.url().endsWith('/payments'));
        await btn('Save payment',target).dblclick();
        assert.equal((await response).status(),200);
        await target.locator('[name=amount]').waitFor({state:'detached'});
    }
    await pay(main,3000,'Cash');
    await pay(main,2000,'UPI');
    await row(main).getByText(/Collected ₹5,000.00 · Due ₹5,000.00/).waitFor();
    const receipts=()=>prisma.payment.findMany({where:{orderId:main.id},orderBy:{id:'asc'}}).then(list=>list.map(p=>Number(p.amount)));
    assert.deepEqual(await receipts(),[3000,2000]);
    await btn('Generate invoice',row(main)).click();
    const doc=page.locator('.biz-document');
    await doc.getByText('Balance at issue ₹5,000.00').waitFor();
    const invoice=await prisma.invoice.findUniqueOrThrow({where:{orderId:main.id}});
    const number='INV-'+String(invoice.id).padStart(6,'0');
    assert.match(await doc.innerText(),new RegExp(number));
    console.log('Acceptance invoice',number,main.orderNo);
    const print=async file=>{
        await btn('Print / Save PDF').click();
        const pdf=await page.pdf({format:'A4',path:join(folder,file+'.pdf')});
        assert.ok(pdf.length>3000);
        await btn('Close').click();
    };
    await print('invoice');
    await pay(main,5000,'Bank transfer');
    await row(main).waitFor({state:'detached'});
    assert.deepEqual(await receipts(),[3000,2000,5000]);
    await pay(partial,500,'Card');
    await btn('Outstanding').click();
    await row(main).locator('summary').click();
    await row(main).getByText(/Collected ₹10,000.00 · Due ₹0.00/).waitFor();
    const tr=row(main).locator('xpath=ancestor::tr');
    await tr.locator('.ord-status-select').selectOption('Paid & Complete');
    await tr.locator('.ord-btn-confirm').click();
    await row(main).waitFor({state:'detached'});
    await row(cancelled).locator('summary').click();
    page.once('dialog',d=>d.accept());
    await btn('Cancel order',row(cancelled)).click();
    await row(cancelled).waitFor({state:'detached'});
    await page.reload();
    await tool('Deliveries');
    await page.getByLabel('Filter records').selectOption('Overdue');
    assert.equal(await panel.locator('summary').count(),0);
    await tool('Outstanding');
    assert.equal(await panel.locator('summary').count(),2);
    await panel.getByText(/Outstanding ₹2,500.00/).waitFor();
    assert.match(await row(partial).innerText(),/1,500.00 due/);
    assert.match(await row(unpaid).innerText(),/1,000.00 due/);
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    const profile=page.locator('.ord-btn-profile-circle');
    assert.ok(await profile.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
    await profile.click();
    await page.locator('.ord-profile-dropdown').waitFor();
    await profile.click();
    await tool('Customers');
    await page.getByLabel('Customer history').selectOption(String(customer.id));
    assert.equal(await panel.locator('summary').count(),4);
    await panel.getByText(/Collected ₹10,500.00 · Outstanding ₹2,500.00/).waitFor();
    await row(main).locator('summary').click();
    assert.equal(await row(main).locator('p').filter({hasText:/Receipt/}).count(),3);
    if(process.env.ERP_ACCEPTANCE_DIR)await page.screenshot({path:join(folder,'history.png')});
    await btn('Invoices').click();
    await panel.getByText(new RegExp(number)).click();
    await doc.getByText('Balance at issue ₹5,000.00').waitFor();
    assert.ok(await doc.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.ok(await doc.locator('tbody td').last().evaluate(el=>{
        const range=document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length===1;
    }));
    if(process.env.ERP_ACCEPTANCE_DIR)await page.screenshot({path:join(folder,'mobile-invoice.png')});
    await btn('Close').click();
    await btn('Reports').click();
    for(const period of ['Daily','Weekly','Monthly','Custom']){
        const periodSelect=page.getByLabel('Report period');
        await periodSelect.selectOption(period);
        const start=new Date(today);
        if(period==='Weekly')start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
        if(period==='Monthly')start.setUTCDate(1);
        if(period==='Custom'){start.setUTCDate(start.getUTCDate()-1);await panel.locator('input[type=date]').first().fill(past);}
        const from=start.toISOString().slice(0,10);
        await panel.getByText('Business report · '+from+' – '+today).waitFor();
        const data=await prisma.order.findMany({where:{status:{not:'CANCELLED'}},include:{payments:true}});
        const included=data.filter(o=>(o.print?.dateOrdered||day(o.createdAt))>=from && (o.print?.dateOrdered||day(o.createdAt))<=today);
        const paid=await prisma.payment.aggregate({where:{paidOn:{gte:start,lte:new Date(today)}},_sum:{amount:true}});
        const sales=included.reduce((sum,o)=>sum+Number(o.total),0);
        const due=sales-included.flatMap(o=>o.payments).reduce((sum,p)=>sum+Number(p.amount),0);
        const inRange=date=>day(date)>=from && day(date)<=today;
        const stockCost=(await prisma.stockHistory.findMany({where:{type:'IN'}})).filter(r=>inRange(r.createdAt))
            .reduce((sum,r)=>sum+r.unitPrice.times(r.quantity).toNumber(),0);
        const inkCost=(await prisma.inkPurchase.findMany()).filter(r=>inRange(r.date)).reduce((sum,r)=>sum+Number(r.total),0);
        const expected={'Sales':sales,'Net collections':Number(paid._sum.amount),'Still due on these orders':due,
            'Stock entries':stockCost,'Ink purchases':inkCost,'Recorded expenses':stockCost+inkCost};
        for(const [k,v] of Object.entries(expected)){
            assert.equal(await panel.locator('dl div').filter({hasText:k}).locator('dd').innerText(),'₹'+v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}));
        }
        assert.equal(await panel.locator('dd').first().innerText(),String(included.length));
        if(period==='Custom'){
            assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
            if(process.env.ERP_ACCEPTANCE_DIR)await page.screenshot({path:join(folder,'mobile-report.png')});
            const download=page.waitForEvent('download');
            await btn('Export CSV').click();
            const text=await readFile(await (await download).path(),'utf8');
            for(const [label,value] of Object.entries(expected))assert.ok(text.includes('"'+label+'","'+value+'"'));
            assert.ok(text.includes('"Wedding card","'+"'" +design+'","130","13000"'));
            assert.ok(text.includes('"Orders","'+included.length+'"'));
            await btn('Print report').click();
            await print('report');
        }
    }
    const levels=async()=>{
        await go('/services');
        await page.locator('summary').filter({hasText:'Stock alerts'}).click();
        await page.getByLabel('Show all tracked items').check();
        return panel.locator('form').filter({hasText:design});
    };
    let stock=await levels();
    await stock.locator('input').fill('4');
    await btn('Save minimum',stock).click();
    await page.getByText(/Minimum saved/).waitFor();
    assert.match(await stock.innerText(),/In stock/);
    for(const [count,state] of [[4,'Low stock'],[0,'Out of stock'],[12,'In stock']]){
        await go('/wedding-cards');
        await card.locator('[title="Edit card"]').click();
        await fill(count===12?'addStock':'stock',count);
        await modal.locator('[type=submit]').click();
        await modal.waitFor({state:'detached'});
        stock=await levels();
        await stock.filter({hasText:state}).waitFor();
        assert.equal((await prisma.weddingCard.findFirstOrThrow({where:{title:design}})).stock,count);
        await page.getByLabel('Show all tracked items').uncheck();
        assert.equal(await stock.count(),count===12?0:1);
    }
    assert.deepEqual(errors,[]);
});

test('private storage rejects invalid uploads, fails closed and verifies replacement bytes',async t=>{
    const {page,context}=await openCounter(t);
    const {uploadService}=await import('../src/services/upload.service.js');
    const {AppError}=await import('../src/utils/errors.js');
    await page.goto(origin+'/login');
    await login(page,'ADMIN');
    await page.locator('.wc-btn-add').click();
    const modal=page.locator('.wc-modal');
    const input=modal.locator('[type=file]');
    const save=modal.locator('[type=submit]');
    const title='Storage acceptance';
    await modal.locator('[name=title]').fill(title);
    await modal.locator('[name=category]').fill('Royal');
    await modal.locator('[name=price]').fill('18');
    await modal.locator('[name=stock]').fill('5');
    const choose=buffer=>input.setInputFiles({name:'design.png',mimeType:'image/png',buffer});
    await choose(Buffer.alloc(5242881));
    await page.locator('.wc-toast').filter({hasText:'up to 5 MB'}).waitFor();
    const send=async expected=>{
        const response=page.waitForResponse(r=>r.url().endsWith('/upload/image') && r.request().method()==='POST');
        await save.click();
        assert.equal((await response).status(),expected);
    };
    await choose(Buffer.from('MZ invalid image'));
    await modal.locator('.wc-img-preview').waitFor();
    await send(400);
    await page.locator('.wc-toast').filter({hasText:'valid image'}).waitFor();
    const change=()=>modal.getByText('Change Image',{exact:true}).click();
    const png=async color=>Buffer.from(await page.evaluate(c=>{
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        ctx.fillStyle=c;ctx.fillRect(0,0,300,150);
        return canvas.toDataURL().split(',')[1];
    },color),'base64');
    await change();
    const first=await png('gold');
    await choose(first);
    await modal.locator('.wc-img-preview').waitFor();
    const failure=t.mock.method(uploadService,'upload',async()=>{throw new AppError('Storage unavailable',503,'STORAGE_UNAVAILABLE');},{times:1});
    await send(503);
    await page.locator('.wc-toast').filter({hasText:'Upload failed'}).waitFor();
    assert.equal(await prisma.weddingCard.count({where:{title}}),0);
    failure.mock.restore();
    await send(201);
    await modal.waitFor({state:'detached'});
    const current=()=>prisma.weddingCard.findFirstOrThrow({where:{title}});
    const original=await current();
    const card=page.locator('.wc-card').filter({hasText:title});
    await card.locator('[title="Edit card"]').click();
    await change();
    const second=await png('teal');
    await choose(second);
    await modal.locator('.wc-img-preview').waitFor();
    await send(201);
    await modal.waitFor({state:'detached'});
    const updated=await current();
    assert.notEqual(updated.imageUrl,original.imageUrl);
    for(const [path,expected] of [[original.imageUrl,first],[updated.imageUrl,second]]){
        const name=path.split('/').at(-1);
        const bytes=liveStorage ? (await uploadService.read('images/'+name,'image')).bytes
            : await readFile(join(uploadRoot,'image',name));
        assert.ok(bytes.equals(expected));
    }
    const loaded=page.waitForResponse(r=>r.url()===origin+updated.imageUrl);
    await page.reload();
    const response=await loaded;
    assert.equal(response.status(),200);
    assert.match(response.headers()['cache-control'],/no-store/);
    assert.ok((await response.body()).equals(second));
    const copied=await context.newPage();
    assert.equal((await copied.goto(origin+updated.imageUrl)).status(),401);
    await copied.close();
    await page.locator('.wc-btn-display').click();
    await fillPrivate(page.locator('#pin-slot-0'),accounts.ADMIN.pin);
    await page.locator('.wc-pin-dialog button[type=submit]').click();
    await page.locator('.wc-badge-customer').waitFor();
    const locked=await context.newPage();
    for(const path of [updated.imageUrl,'/api/invoices','/api/reports','/api/reference/orders']){
        assert.equal((await locked.goto(origin+path)).status(),401);
    }
    await locked.close();
});

if(process.env.ERP_PERF_DB && process.env.ERP_PERF_DB===process.env.ERP_TEST_DB)
test('bounded shop workload with two independent sessions',async t=>{
    const rows=Array.from({length:2000},(_,i)=>i+1);
    const day=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
    await prisma.customer.createMany({data:rows.map(i=>({name:'Shop '+i}))});
    const customers=await prisma.customer.findMany();
    await prisma.weddingCard.createMany({data:rows.map(i=>({title:'Design '+i,stock:20,category:'Royal',priceFrom:10}))});
    await prisma.stockHistory.createMany({data:rows.map(i=>({itemName:'Design '+i,type:'IN',quantity:20,unitPrice:5}))});
    await prisma.order.createMany({data:rows.map(i=>({orderNo:'TEST-'+i,total:100,customerId:customers[i-1].id,
        print:{quantity:10,cardTitle:'Design '+i,dateOrdered:day,description:'Invitation',status:'Designing'}}))});
    const orders=await prisma.order.findMany({select:{id:true}});
    await prisma.payment.createMany({data:orders.map(({id})=>({orderId:id,submissionId:'test-'+id,amount:20,method:'Cash',paidOn:new Date(day)}))});
    await prisma.invoice.createMany({data:orders.map(({id})=>({orderId:id,snapshot:{total:100}}))});
    const sessions=[];
    for(const role of ['ADMIN','USER']){
        const {page}=await openCounter(t);
        await page.setViewportSize({width:820,height:1024});
        await page.addInitScript(()=>{
            const observer=new MutationObserver(()=>{
                if(!document.querySelector('.ph-stat-revenue .ph-stat-value'))return;
                window.readyBytes=performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.js'))
                    .reduce((sum,r)=>sum+r.decodedBodySize,0);
                observer.disconnect();
            });
            observer.observe(document,{childList:true,subtree:true});
        });
        const start=performance.now();
        await page.goto(origin+'/dashboard');
        await page.locator('input[name=email]').waitFor();
        const loginMs=performance.now()-start;
        const headers=page.waitForRequest(r=>r.url().includes('/reference/dashboard'));
        const begin=performance.now();
        await login(page,role);
        await page.locator('.ph-stat-revenue .ph-stat-value').waitFor();
        const dashboardMs=performance.now()-begin;
        const authorization=(await (await headers).allHeaders()).authorization;
        assert.ok(authorization);
        sessions.push(async path=>{
            const response=await fetch(origin+'/api/'+path,{headers:{authorization}});
            assert.equal(response.status,200);
            return response.text();
        });
        const js=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.js')).reduce((sum,r)=>sum+r.decodedBodySize,0));
        console.log('PERF at dashboard render',await page.evaluate(()=>window.readyBytes));
        const startCards=performance.now();
        await page.goto(origin+'/wedding-cards');
        await page.locator('.wc-card').first().waitFor({timeout:30000});
        console.log('PERF',role,Math.round(loginMs),Math.round(dashboardMs),js,Math.round(performance.now()-startCards),await page.locator('.wc-card').count());
        assert.ok(await page.locator('.wc-btn-add').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
        await page.locator('.wc-card').last().scrollIntoViewIfNeeded();
        await page.waitForFunction(()=>document.querySelectorAll('.wc-card').length>36);
        await page.goto(origin+'/orders');
        await page.getByText('Page 1',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Next',exact:true}).click();
        await page.getByText('Page 2',{exact:true}).waitFor();
        await page.getByRole('button',{name:'Outstanding',exact:true}).click();
        await page.getByLabel('Search records').fill('Design 2000');
        await page.locator('.biz-panel summary').filter({hasText:'Design 2000'}).waitFor();
        await page.close();
    }
    for(const path of ['reference/dashboard','reference/services','reference/orders?page=1&limit=50','reference/wedding-cards','invoices']){
        const times=[];
        let text;
        for(let i=0;i<3;i++){
            const start=performance.now();
            [text]=await Promise.all(sessions.map(get=>get(path)));
            times.push(Math.round(performance.now()-start));
        }
        console.log('PERF',path,times.sort((a,b)=>a-b)[1],Buffer.byteLength(text),Math.round(process.memoryUsage().rss/1048576));
        if(path.startsWith('reference/orders')){
            const first=JSON.parse(text);
            assert.equal(first.records.length,50);
            assert.equal(first.summary.outstanding,160000);
            assert.equal(first.summary.active,2000);
            const second=JSON.parse(await sessions[0]('reference/orders?page=2&limit=50'));
            assert.ok(second.records.every(r=>!first.records.some(o=>o.id===r.id)));
        }
        if(path==='reference/dashboard')assert.equal(JSON.parse(text).timeframes['7d'].stats.orders,'2,000');
    }
    const get=async path=>JSON.parse(await sessions[0](path));
    assert.equal((await get('customers?page=1&search=Shop%202000')).pagination.total,1);
    assert.equal((await get('payments?method=Cash&sort=amount&limit=10')).length,10);
    assert.equal((await get('invoices?search=INV-000001')).length,1);
    const invoices=await get('invoices');
    assert.equal(invoices.length,100);
    assert.ok((await get('invoices?before='+invoices.at(-1).id)).every(i=>i.id<invoices.at(-1).id));
    assert.equal((await get('stock-history?search=Design%202000&sort=itemName')).pagination.total,1);
    assert.equal((await get('wedding-cards?search=Design%202000&sort=title')).pagination.total,1);
    assert.equal((await get('orders?search=TEST-2000&sort=total')).pagination.total,1);
    const report=await get('reports?from='+day+'&to='+day);
    assert.equal(report.totals.sales,200000);
    assert.equal(report.totals.outstanding,160000);
});

test('tablet staff can retry a slow failed page and browse a private thumbnail',async t=>{
    const {page}=await openCounter(t);
    await page.setViewportSize({width:820,height:1024});
    let resume;
    const delay=new Promise(resolve=>{resume=resolve;});
    await page.route('**/api/reference/dashboard',async route=>{
        await delay;
        await route.fulfill({status:503,json:{}});
    },{times:1});
    await page.goto(origin+'/dashboard');
    await login(page,'ADMIN');
    await page.locator('.session-loading').waitFor();
    resume();
    await page.getByRole('button',{name:'Retry'}).click();
    await page.locator('.ph-stat-revenue .ph-stat-value').waitFor();
    await page.locator('.ph-scene-canvas canvas').waitFor({state:'attached'});
    await page.goto(origin+'/wedding-cards');
    const face=page.getByRole('button',{name:'Preview design 1',exact:true});
    await face.focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('Close preview').waitFor();
    await page.keyboard.press('Escape');
    await page.getByLabel('Close preview').waitFor({state:'detached'});
    await page.locator('.wc-btn-add').click();
    await page.keyboard.press('Escape');
    await page.locator('.wc-modal').waitFor({state:'detached'});
    await page.locator('.wc-btn-add').click();
    const modal=page.locator('.wc-modal');
    const image=Buffer.from(await page.evaluate(()=>{
        const c=document.createElement('canvas');
        c.width=900;c.height=700;
        const ctx=c.getContext('2d');
        const pixels=ctx.createImageData(c.width,c.height);
        for(let i=0;i<pixels.data.length;i+=4){
            pixels.data[i]=Math.random()*255;
            pixels.data[i+1]=Math.random()*255;
            pixels.data[i+3]=255;
        }
        ctx.putImageData(pixels,0,0);
        return c.toDataURL().split(',')[1];
    }),'base64');
    assert.ok(image.length>512*1024);
    await modal.getByLabel('Card image').setInputFiles({name:'proof.png',mimeType:'image/png',buffer:image});
    await modal.getByLabel('Card Title').fill('Tablet proof');
    await modal.locator('[name=category]').fill('Royal');
    await modal.locator('[name=price]').fill('20');
    await modal.locator('[name=stock]').fill('1');
    await modal.locator('[type=submit]').click();
    await modal.waitFor({state:'detached'});
    const card=await prisma.weddingCard.findFirstOrThrow({where:{title:'Tablet proof'}});
    assert.ok(card.thumbnailUrl && card.thumbnailUrl!==card.imageUrl);
    if(smoke){
        const {uploadService}=await import('../src/services/upload.service.js');
        assert.ok((await uploadService.read(card.imageUrl.split('/').slice(4).join('/'),'image')).bytes.equals(image));
        assert.ok((await page.context().cookies()).some(c=>c.name==='erpRefresh'&&c.httpOnly&&c.secure));
    }else assert.deepEqual(await readFile(join(uploadRoot,'image',card.imageUrl.split('/').at(-1))),image);
    const files=[];
    page.on('request',r=>{if(r.url().includes('/api/upload/'))files.push(new URL(r.url()).pathname);});
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('img[alt="Tablet proof"]')?.naturalWidth===640);
    assert.ok(files.includes(card.thumbnailUrl)&&!files.includes(card.imageUrl));
    if(smoke){
        await page.locator('.wc-card').filter({hasText:'Tablet proof'}).locator('[title="Order Now"]').click();
        await page.locator('[name=expectedDeliveryDate]').fill('2035-01-01');
        await page.locator('.wc-btn-order-submit').click();
        await page.locator('.wc-order-modal').waitFor({state:'detached'});
        const other=(await openCounter(t)).page;
        await other.goto(origin+'/orders');
        await login(other,'USER');
        await other.locator('summary').filter({hasText:'Tablet proof'}).click();
        assert.equal(await other.getByText('Cancel order').count(),0);
        await other.getByRole('button',{name:'Reports',exact:true}).click();
        await other.getByText(/Business report ·/).waitFor();
        console.log('CHECK HTTPS production cookies, thumbnail, employee order and report');
    }
});

test('shop acceptance paper requests, history filters and charts',async t=>{
    const {page}=await openCounter(t);
    await page.goto(origin+'/services');
    await login(page,'USER');
    await page.locator('.svc-tab-btn').nth(3).click();
    const button=page.getByText('Request Ream Order',{exact:true}).first();
    const before=await prisma.stockHistory.count({where:{type:'REQUEST'}});
    const result=page.waitForResponse(r=>r.url().endsWith('/api/stock-history'));
    await button.dblclick();
    assert.equal((await result).status(),201);
    const row=await (await result).json();
    assert.equal(await prisma.stockHistory.count({where:{type:'REQUEST'}}),before+1);
    await page.reload();
    await page.locator('.svc-tab-btn').nth(1).click();
    for(const i of [1,0])await page.locator('.svc-view-toggle-btn').nth(i).click();
    const search=page.getByPlaceholder('Search card or batch...');
    await search.fill(row.itemName);
    await page.locator('tbody tr').filter({hasText:'Replenishment requested'}).first().waitFor();
    await page.locator('select.svc-select').selectOption('Floral');
    assert.equal(await page.getByText('Replenishment requested').count(),0);
    await page.locator('select.svc-select').selectOption('Paper');
    assert.equal(await page.locator('tbody tr').filter({hasText:'Replenishment requested'}).first().locator('.svc-qty-added').innerText(),'1');
    await page.locator('select.svc-select').selectOption('All');
    await page.getByText('Replenishment requested').first().waitFor();
});

test('shop acceptance ink minimum then checkout without reloading',async t=>{
    const {page}=await openCounter(t);
    await page.goto(origin+'/services');
    await login(page,'ADMIN');
    const alerts=page.locator('details.biz-tools');
    await alerts.locator('summary').click();
    await alerts.getByLabel('Show all tracked items').check();
    const ink=await prisma.service.findFirstOrThrow({where:{category:'Ink',isActive:true},orderBy:{id:'asc'}});
    const form=alerts.locator('form').filter({hasText:ink.name}).first();
    await form.locator('input').fill(String(ink.stock+1));
    await form.locator('button').click();
    await alerts.getByText(/Minimum saved/).waitFor();
    await page.locator('.svc-tab-btn').nth(2).click();
    const item=page.locator('.svc-ink-card').filter({hasText:ink.name}).first();
    await item.locator('.svc-step-btn').last().click();
    await item.locator('.svc-step-btn').first().click();
    await item.locator('.svc-qty-input').fill('2');
    await item.locator('.svc-search-input').fill('55');
    await item.locator('.svc-btn-add-cart').click();
    await page.locator('.svc-btn-add-stock').first().click();
    await page.locator('.svc-cart-drawer .svc-step-btn').last().click();
    await page.locator('.svc-cart-drawer .svc-step-btn').first().click();
    await page.locator('.svc-cart-remove-btn').click();
    await page.locator('.svc-cart-close-btn').first().click();
    await item.locator('.svc-btn-add-cart').click();
    await page.locator('.svc-btn-add-stock').first().click();
    const result=page.waitForResponse(r=>r.url().endsWith('/api/ink-purchases'));
    await page.locator('.svc-btn-confirm-purchase').click();
    assert.equal((await result).status(),200);
    const saved=await prisma.service.findUniqueOrThrow({where:{id:ink.id}});
    assert.equal(saved.stock,ink.stock+2);
    assert.equal(Number(saved.basePrice),55);
    await page.locator('.svc-btn-submit').last().click();
    await form.getByText(ink.name,{exact:true}).waitFor();
    assert.match(await form.innerText(),/In stock/);
});

test('counter acceptance login, administrator safeguards, own PIN and lock',async t=>{
    const {page}=await openCounter(t);
    const btn=name=>page.getByRole('button',{name,exact:true});
    await page.goto(origin+'/settings');
    await page.locator('input[name=email]').fill(accounts.ADMIN.email);
    await fillPrivate(page.locator('input[name=pass]'),randomBytes(12).toString('hex'));
    await page.locator('.btn-show-pass').focus();
    await page.keyboard.press('Space');
    assert.equal(await page.locator('input[name=pass]').getAttribute('type'),'text');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('input[name=pass]').getAttribute('type'),'password');
    await btn('Login').click();
    await page.getByText('Invalid email or password.').waitFor();
    await login(page,'ADMIN');
    await page.locator('#staff-account').selectOption(String(accounts.ADMIN.id));
    for(const action of ['Deactivate Account','Change to User']){
        const result=page.waitForResponse(r=>r.request().method()==='PATCH');
        await btn(action).click();
        assert.equal((await result).status(),409);
    }
    for(const action of ['Change to Admin','Change to User']){
        await page.locator('#staff-account').selectOption(String(accounts.USER.id));
        const result=page.waitForResponse(r=>r.request().method()==='PATCH');
        await btn(action).click();
        assert.equal((await result).status(),200);
    }
    const pin=String((Number(accounts.ADMIN.pin)+1)%10000).padStart(4,'0');
    await fillPrivate(page.locator('#pin-password'),accounts.ADMIN.password);
    await fillPrivate(page.locator('#new-pin-0'),pin);
    await fillPrivate(page.locator('#confirm-pin-0'),pin);
    const saved=page.waitForResponse(r=>r.url().endsWith('/auth/display-pin'));
    await btn('Save PIN').click();
    assert.equal((await saved).status(),204);
    accounts.ADMIN.pin=pin;
    await page.goto(origin+'/wedding-cards');
    await page.locator('.wc-btn-display').click();
    await fillPrivate(page.locator('#pin-slot-0'),pin);
    await btn('Verify & Display Cards').click();
    await page.locator('.wc-badge-customer').waitFor();
    await page.locator('.wc-btn-admin-mode').first().click();
    await fillPrivate(page.locator('#unlock-pin'),pin);
    await page.locator('.wc-pin-dialog [type=submit]').click();
    await page.locator('.wc-btn-add').waitFor();
});

test('counter acceptance full image order, production stages, archive and charts',async t=>{
    const {page}=await openCounter(t);
    const btn=name=>page.getByRole('button',{name,exact:true});
    const failures=[];
    page.on('pageerror',e=>failures.push(e.name));
    await page.goto(origin+'/settings');
    await login(page,'ADMIN');
    const customers=page.locator('details').filter({hasText:'Manage customers'}).first();
    await customers.locator('summary').click();
    const name='Rose acceptance '+randomBytes(3).toString('hex');
    for(const [key,value] of Object.entries({name,phone:'0000000015',company:'Rose',email:'shop@example.invalid',address:'Garden Road'}))
        await customers.locator('[name='+key+']').fill(value);
    await customers.locator('button').first().click();
    await customers.getByText('Saved.').waitFor();
    const buyer=await prisma.customer.findFirstOrThrow({where:{name}});
    await page.goto(origin+'/wedding-cards');
    await page.waitForFunction(()=>document.querySelectorAll('.wc-hero-carousel-container img').length===7);
    const face=page.getByRole('button',{name:'Preview design 1',exact:true});
    const position=()=>face.evaluate(el=>el.parentElement.style.transform);
    const start=await position();
    await page.waitForTimeout(300);
    assert.notEqual(await position(),start);
    await page.locator('.wc-card').first().locator('[title="Order Now"]').click();
    const modal=page.locator('.wc-order-modal');
    const field=key=>modal.locator('[name='+key+']');
    await field('customerId').selectOption(String(buyer.id));
    await field('colorType').selectOption('multi');
    await field('quantity').fill('7');
    await field('price').fill('60.50');
    await field('advanceAmount').fill('23.5');
    await field('advanceMethod').selectOption('UPI');
    await field('description').fill('Blue and gold');
    await field('expectedDeliveryDate').fill('2035-01-02');
    const png=Buffer.from(await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]),'base64');
    await modal.locator('[type=file]').setInputFiles({name:'blue.png',mimeType:'image/png',buffer:png});
    const posted=page.waitForResponse(r=>r.url().endsWith('/api/print-orders'));
    await modal.locator('.wc-btn-order-submit').click();
    const order=await (await posted).json();
    assert.equal(order.remainingAmount,400);
    assert.equal(order.colorType,'multi');
    assert.equal(order.customer.phone,buyer.phone);
    assert.equal(order.attachmentName,'blue.png');
    const go=path=>page.goto(origin+path);
    await go('/orders');
    const detail=page.locator('details').filter({hasText:order.orderNo});
    await detail.locator('summary').click();
    const file=page.waitForEvent('download');
    await detail.getByText('blue.png').click();
    assert.ok((await readFile(await (await file).path())).equals(png));
    const row=detail.locator('xpath=ancestor::tr');
    for(const status of ['Printing','Packing','Ready','Designing','Paid & Complete']){
        const result=page.waitForResponse(r=>r.request().method()==='PUT' && r.url().endsWith('/print-orders/'+order.id));
        await row.locator('.ord-status-select').selectOption(status);
        assert.equal((await (await result).json()).status,status);
    }
    await row.getByLabel('Final payment method').selectOption('Card');
    await row.locator('.ord-btn-confirm').click();
    await detail.waitFor({state:'detached'});
    const record=await prisma.order.findUniqueOrThrow({where:{id:order.id},include:{payments:true}});
    assert.equal(record.status,'COMPLETED');
    assert.equal(record.payments.reduce((n,p)=>n+Number(p.amount),0),423.5);
    assert.equal(record.print.expectedDeliveryDate,'2035-01-02');
    assert.equal(record.print.description,'Blue and gold');
    await btn('Activity').click();
    const log=await prisma.activity.findFirstOrThrow({where:{recordId:String(order.id),action:'Order completed'}});
    assert.equal(log.employeeId,accounts.ADMIN.id);
    await page.locator('.biz-panel p').filter({hasText:'Order completed #'+order.id}).first().waitFor();
    await go('/settings');
    await customers.locator('summary').click();
    await customers.locator('select').selectOption(String(buyer.id));
    page.once('dialog',dialog=>dialog.dismiss());
    await customers.getByText('Remove',{exact:true}).click();
    assert.ok((await prisma.customer.findUniqueOrThrow({where:{id:buyer.id}})).isActive);
    page.once('dialog',dialog=>dialog.accept());
    await customers.getByText('Remove',{exact:true}).click();
    await customers.getByText('Removed.').waitFor();
    assert.ok(!(await prisma.customer.findUniqueOrThrow({where:{id:buyer.id}})).isActive);
    await go('/orders');
    await btn('Customers').click();
    await page.getByLabel('Customer history').selectOption(String(buyer.id));
    await page.locator('.biz-panel').getByText(/Garden Road/).first().waitFor();
    await detail.locator('summary').click();
    await detail.getByText(/Advance/).first().waitFor();
    await go('/dashboard');
    const {day}=await import('../src/services/financial.js');
    const today=Date.parse(day(new Date()));
    const orders=await prisma.order.findMany({where:{status:{not:'CANCELLED'}}});
    const payments=await prisma.payment.findMany();
    const chart=page.locator('.ph-chart-svg');
    for(const [i,n] of [7,30,60,90].entries()){
        await page.locator('.ph-timeframe-btn').click();
        await page.locator('.ph-timeframe-item').nth(i).click();
        const within=d=>Date.parse(d)<=today && Date.parse(d)>today-n*86400000;
        const included=orders.filter(o=>within(o.print?.dateOrdered||day(o.createdAt)));
        const done=included.filter(o=>o.status==='COMPLETED').length;
        const net=payments.filter(p=>p.paidOn&&within(day(p.paidOn))).reduce((s,p)=>s+Math.round(Number(p.amount)*100),0)/100;
        for(const [key,value] of Object.entries({orders:included.length,completed:done,remaining:included.length-done,revenue:'₹'+net.toLocaleString('en-IN')}))
            assert.equal(await page.locator('.ph-stat-'+key+' .ph-stat-value').innerText(),String(value));
        await chart.hover();
        await page.locator('.ph-chart-tooltip').waitFor();
        assert.ok(await chart.evaluate(el=>![...el.querySelectorAll('path')].some(p=>/NaN|Infinity/.test(p.getAttribute('d')))));
    }
    assert.equal(await prisma.order.count({where:{orderNo:record.orderNo}}),1);
    assert.deepEqual(failures,[]);
});

test('shop edges mobile chart and menu navigation',async t=>{
    const {page}=await openCounter(t);
    await page.setViewportSize({width:390,height:844});
    await page.goto(origin+'/dashboard');
    await login(page,'ADMIN');
    const chart=page.locator('.ph-chart-svg');
    await chart.scrollIntoViewIfNeeded();
    const box=await chart.boundingBox();
    for(const x of [5,box.width-5]){
        await chart.hover({position:{x,y:80}});
        const tip=page.locator('.ph-chart-tooltip');
        await tip.waitFor();
        const bounds=await tip.boundingBox();
        console.log('CHECK mobile chart',Math.round(bounds.x),Math.round(bounds.x+bounds.width));
        assert.ok(bounds.x>=0 && bounds.x+bounds.width<=390);
    }
    for(const [prefix,label,route] of [['ph','Settings','settings'],['set','Services','services'],['svc','Orders','orders'],['ord','Wedding','wedding-cards'],['wc','Dashboard','dashboard']]){
        await page.locator(prefix==='ph'?'.ph-profile-avatar-btn':'.'+prefix+'-btn-profile-circle').click();
        await page.locator('.'+prefix+'-dropdown-item').filter({hasText:label}).click();
        await page.waitForURL(origin+'/'+route);
    }
});

test('shop edges missing image, interrupted save, reselected attachment and expired order',async t=>{
    const {page}=await openCounter(t);
    const user=accounts.USER;
    const stub=await prisma.weddingCard.create({data:{title:'Missing image',category:'Royal',priceFrom:25,stock:10,
        imageUrl:'/api/upload/image/images/123-aaaaaaaa-1111-2222-3333-aaaaaaaaaaaa.png'}});
    t.after(()=>prisma.weddingCard.update({where:{id:stub.id},data:{isActive:false}}));
    await page.goto(origin+'/wedding-cards');
    await login(page,'USER');
    await page.getByText('Could not load a private card image.').waitFor();
    await page.locator('.wc-card').filter({hasText:stub.title}).locator('[title="Order Now"]').click();
    const modal=page.locator('.wc-order-modal');
    await modal.locator('[name=expectedDeliveryDate]').fill('2035-01-01');
    await modal.locator('[name=description]').fill('Network interruption');
    const attach=modal.locator('[type=file]');
    const png=Buffer.from(await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]),'base64');
    const file={name:'local.png',mimeType:'image/png',buffer:png};
    await attach.setInputFiles(file);
    await modal.locator('.wc-attachment-badge button').click();
    assert.equal(await attach.evaluate(el=>el.files.length),0);
    await attach.setInputFiles(file);
    await modal.locator('.wc-attachment-badge button').click();
    await page.route('**/api/print-orders',r=>r.abort('internetdisconnected'),{times:1});
    await modal.locator('[type=submit]').click();
    await modal.locator('[type=submit]:enabled').waitFor();
    assert.equal(await modal.locator('[name=description]').inputValue(),'Network interruption');
    await page.route('**/api/print-orders',async r=>{
        await prisma.authSession.updateMany({where:{userId:user.id},data:{expiresAt:new Date(Date.now()-1000)}});
        await r.continue();
    },{times:1});
    await modal.locator('[type=submit]').click();
    await page.waitForURL('**/login');
    assert.equal(await prisma.order.count({where:{notes:'Network interruption'}}),0);
});

test('shop edges stock decreases and restorations, service controls and safe removal',async t=>{
    const {page}=await openCounter(t);
    await page.goto(origin+'/login');
    await login(page,'ADMIN');
    const modal=page.locator('.wc-modal');
    const title='Movement example';
    await page.locator('.wc-btn-add').click();
    for(const [key,value] of Object.entries({title,category:'Traditional',price:'12',stock:'8'}))
        await modal.locator('[name='+key+']').fill(value);
    await modal.locator('[type=submit]').click();
    await modal.waitFor({state:'detached'});
    const card=page.locator('.wc-card').filter({hasText:title});
    for(const [field,n] of [['stock',3],['addStock',5]]){
        await card.locator('[title="Edit card"]').click();
        await modal.locator('[name='+field+']').fill(String(n));
        await modal.locator('[type=submit]').click();
        await modal.waitFor({state:'detached'});
    }
    const saved=await prisma.weddingCard.findFirstOrThrow({where:{title},include:{history:{orderBy:{id:'asc'}}}});
    assert.equal(saved.stock,8);
    assert.deepEqual(saved.history.map(h=>[h.type,h.quantity]),[['IN',8],['OUT',5],['IN',5]]);
    await page.locator('.wc-btn-profile-circle').click();
    await page.locator('.wc-dropdown-item').filter({hasText:'Services'}).click();
    const open=text=>page.getByText(text,{exact:true}).first().click();
    const overview=()=>page.locator('.svc-tab-btn').first().click();
    await open('Open Stock Dashboard');
    await page.getByPlaceholder('Search card or batch...').fill(title);
    await page.locator('select.svc-select').selectOption('Traditional');
    const quantities=await page.locator('.svc-qty-added').allInnerTexts();
    assert.ok(quantities.includes('−5') && quantities.includes('+5'));
    await open('Log Stock Addition');
    await page.getByPlaceholder('e.g. Golden Royal Invitation').fill('Invalid stock');
    await page.getByPlaceholder('e.g. 100',{exact:true}).fill('-2');
    await page.getByPlaceholder('e.g. 45',{exact:true}).fill('5');
    await open('Confirm Stock Addition');
    assert.ok(await page.locator('.svc-modal-box input:invalid').count()>0);
    await page.locator('.svc-btn-cancel').click();
    await open('Log Stock Addition');
    await page.locator('.svc-cart-close-btn').click();
    assert.equal(await prisma.stockHistory.count({where:{itemName:'Invalid stock'}}),0);
    await overview();
    await open('Inspect Paper Stocks');
    await page.locator('.svc-paper-grid').waitFor();
    await overview();
    await open('Browse & Purchase Inks');
    await page.locator('.svc-btn-add-stock').first().click();
    await open('Browse Inks');
    await overview();
    await open('Manage services');
    const editor=page.locator('details.set-card').filter({hasText:'Manage services'});
    await editor.locator('[name=name]').fill('Trim proof');
    await editor.locator('[name=basePrice]').fill('12.50');
    await editor.locator('button').first().click();
    await editor.getByText('Saved.').waitFor();
    page.once('dialog',dialog=>dialog.dismiss());
    await open('Remove');
    assert.ok(await prisma.service.count({where:{name:'Trim proof',isActive:true}}));
    page.once('dialog',dialog=>dialog.accept());
    await open('Remove');
    await editor.getByText('Removed.').waitFor();
    assert.equal(await prisma.service.count({where:{name:'Trim proof',isActive:false}}),1);
});
