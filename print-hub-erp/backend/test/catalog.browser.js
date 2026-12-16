import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import express from 'express';
import { fixture } from './fixture.js';

const capture = process.env.ERP_UI_CAPTURE;
if (capture && !['original', 'phase1', 'restored'].includes(capture)) throw new Error('Unknown capture variant');
const original = capture === 'original';
const reference = fileURLToPath(new URL('../../frontend/node_modules/.cache/erp-ui-ca4a6b4/', import.meta.url));
const dist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
const evidence = fileURLToPath(new URL('../../../docs/ui-comparison/', import.meta.url));
let browser, server, origin, account, prisma;

before(async () => {
    const { chromium } = createRequire(import.meta.url)(process.env.ERP_PLAYWRIGHT_PATH || 'playwright-core');
    process.env.JWT_EXPIRES_IN = '5m';
    const site = express();
    server = await new Promise(resolve => {
        const listener = site.listen(0, '127.0.0.1', () => resolve(listener));
    });
    origin = 'http://127.0.0.1:' + server.address().port;
    process.env.CLIENT_URL = origin;
    const data = await fixture('-visual');
    prisma = data.prisma;
    account = data.accounts.ADMIN;
    const { default: api } = await import('../src/app.js');
    site.use((req, res, next) => req.path.startsWith('/api/') ? api(req, res, next) : next());
    site.use(express.static(dist));
    site.get('*', (req, res) => res.sendFile('index.html', { root: dist }));
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
});
after(async () => {
    await browser?.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await prisma?.$disconnect();
});

for (const [device, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
    test(device + ' staff screens, catalogue and PIN switching', async t => {
        const context = await browser.newContext({ viewport: { width, height }, isMobile: device === 'mobile',
            hasTouch: device === 'mobile', deviceScaleFactor: 1, reducedMotion: 'reduce' });
        t.after(() => context.close());
        await context.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
            if (url.origin !== origin) return route.abort();
            // Only this isolated browser can read the historical static bundle.
            if (original && !url.pathname.startsWith('/api/')) {
                const path = url.pathname.startsWith('/assets/') ? decodeURIComponent(url.pathname.slice(1)) : 'index.html';
                return route.fulfill({ path: join(reference, 'dist', path) });
            }
            return route.continue();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(20000);
        const measurements = {};
        const baselineFile=join(evidence,'original',device,'measurements.json');
        const comparison=process.env.ERP_ACCEPTANCE_DIR && !capture
            ? JSON.parse(await readFile(baselineFile,'utf8').catch(()=> '{}')):null;
        const output = join(evidence, capture || 'restored', device);
        if (capture) await mkdir(output, { recursive: true });
        async function snap(name, selector, scrollTo = 'top') {
            const element = page.locator(selector).first();
            await element.waitFor();
            if(comparison){
                const baseline=comparison[name];
                const current=await element.evaluate(el=>{
                    const style=getComputedStyle(el),box=el.getBoundingClientRect();
                    return {width:Math.round(box.width),font:style.fontFamily,size:style.fontSize,color:style.color,
                        background:style.backgroundColor,overflow:document.documentElement.scrollWidth-innerWidth};
                });
                if(baseline)console.log('CHECK appearance',device,name,Object.keys(current).filter(k=>k==='overflow'?current.overflow>0:current[k]!==baseline[k]).join(',')||'match');
            }
            if (!capture) {
                if(process.env.ERP_ACCEPTANCE_DIR && ['orders','enter-pin','customer-display','services','dashboard','settings','wedding-cards'].includes(name)){
                    await page.waitForTimeout(650);
                    await page.screenshot({path:join(process.env.ERP_ACCEPTANCE_DIR,device+'-'+name+'.png')});
                }
                return;
            }
            if (scrollTo === 'top') await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
            if (scrollTo === 'element') await element.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            await page.evaluate(() => document.fonts.ready);
            // Allow the original scroll-reveal transitions to finish before recording their end state.
            await page.waitForTimeout(850);
            measurements[name] = await element.evaluate(el => {
                const r = el.getBoundingClientRect(), s = getComputedStyle(el);
                return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height),
                    font: s.fontFamily, size: s.fontSize, color: s.color, background: s.backgroundColor };
            });
            await page.screenshot({ path: join(output, name + '.jpg'), quality: 88, caret: 'hide' });
        }
        const go = path => page.goto(origin + path);
        const button = name => page.getByRole('button', { name, exact: true });
        await go('/login');
        await snap('login', '.login-form');
        await page.locator('input[name=email]').fill(account.email);
        await page.locator('input[name=pass]').fill(account.password);
        await button('Login').click();
        await page.locator('.wc-btn-add').waitFor();
        await go('/dashboard');
        await snap('dashboard', '.ph-main-title');
        await page.locator('.ph-timeframe-btn').click();
        const timeframe = page.locator('.ph-timeframe-item').first();
        const timeframeLabel = await timeframe.textContent();
        await timeframe.click();
        assert.equal(await page.locator('.ph-timeframe-btn').innerText(), timeframeLabel.trim());
        await go('/orders');
        await snap('orders', '.ord-hero-title');
        await page.locator('.ord-tab-btn').last().click();
        assert.match(await page.locator('.ord-tab-btn.active').innerText(), /Completed/);
        await go('/services');
        await snap('services', '.svc-hero-title');
        await button('Ink Stock').click();
        await page.getByRole('heading', { name: 'Offset Printing Inks Direct Market Supply' }).waitFor();
        await go('/settings');
        await snap('settings', '.set-hero-title');
        await snap('pin-settings', '.set-card:has(#new-pin-0)', 'element');
        await page.locator('#new-pin-0').fill('0');
        assert.equal(await page.locator('#new-pin-0').inputValue(), '0');
        await go('/wedding-cards');
        await page.waitForFunction(() => [...document.querySelectorAll('.wc-hero-carousel-container img')].filter(i => i.naturalWidth).length === 7);
        await snap('wedding-cards', '.wc-hero-section');
        await snap('staff-grid', '.wc-card', 'element');
        await page.locator('.wc-btn-add').click();
        await snap('card-form', '.wc-modal', 'keep');
        await page.locator('.wc-modal-close').click();
        await page.locator('.wc-btn-display').click();
        await snap('enter-pin', '.wc-pin-modal-dark', 'keep');
        if(!original){
            const fits=await page.locator('.wc-pin-modal-dark').evaluate(el=>{
                const r=el.getBoundingClientRect();
                return r.left>=0 && r.right<=innerWidth && r.height<=innerHeight && el.scrollWidth<=el.clientWidth
                    && getComputedStyle(el.parentElement).borderTopWidth==='0px';
            });
            assert.ok(fits);
            await page.locator('.wc-gallery-choice').waitFor();
            assert.equal(await page.locator('.wc-otp-slot[type=password]').count(),0);
        }
        const pin = original ? (await readFile(join(reference, 'src/features/settings/settingsStore.js'), 'utf8')).match(/DEFAULT_PIN = '(\d{4})'/)[1] : account.pin;
        await page.locator('#pin-slot-0').fill(pin);
        await button('Verify & Display Cards').click();
        await snap('customer-display', '.wc-badge-customer');
        await snap('customer-grid', '.wc-card', 'element');
        if (!original) {
            assert.equal(await page.locator('.wc-card-price, .wc-card-stock, .wc-btn-add, .wc-order-modal, .wc-profile-container').count(), 0);
            assert.ok(await page.locator('.wc-btn-order').first().isVisible());
            assert.equal((await page.request.get(origin + '/api/orders')).status(), 401);
        }
        await page.locator('.wc-btn-admin-mode').first().click();
        await snap('exit-pin', '.wc-pin-modal-dark', 'keep');
        if (!original && capture !== 'phase1') {
            assert.equal(await page.locator('.wc-pin-modal-dark .wc-otp-slot').count(), 4);
            assert.equal(await page.locator('.wc-card-price, .wc-card-stock, .wc-btn-add, .wc-order-modal, .wc-profile-container').count(), 0);
            await page.locator('#unlock-pin').fill(pin);
            await page.locator('.wc-pin-modal-dark .wc-btn-submit').click();
            await page.locator('.wc-btn-add').waitFor();
        }
        if (capture) await writeFile(join(output, 'measurements.json'), JSON.stringify(measurements, null, 2) + '\n');
    });
}
