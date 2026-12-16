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
let uploadRoot, origin, server, browser, prisma, accounts;

before(async () => {
    const { chromium } = require(process.env.ERP_PLAYWRIGHT_PATH || 'playwright-core');
    await access(dist + 'index.html');
    const site = express();
    server = await new Promise(resolve => {
        const listener = site.listen(0, '127.0.0.1', () => resolve(listener));
    });
    origin = 'http://127.0.0.1:' + server.address().port;
    process.env.CLIENT_URL = origin;
    uploadRoot=process.env.ERP_TEST_UPLOAD_ROOT;
    ({ prisma, accounts } = await fixture());
    const { default: api } = await import('../src/app.js');
    site.use((req, res, next) => req.path.startsWith('/api/') ? api(req, res, next) : next());
    site.use(express.static(dist));
    site.get('*', (req, res) => res.sendFile('index.html', { root: dist }));
    browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-swiftshader'] });
});

after(async () => {
    await browser?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await prisma?.$disconnect();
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
    return { context, page: await context.newPage() };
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
    await page.locator('.wc-order-modal input[type=file]').setInputFiles({name:'job.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nfixture\n%%EOF')});
    await page.route('**/api/print-orders',route=>route.fulfill({status:503,json:{}}),{times:1});
    await page.locator('.wc-btn-order-submit').click();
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
    assert.equal((await downloaded).suggestedFilename(),'job.pdf');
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
