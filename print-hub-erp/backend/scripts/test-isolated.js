// Only this command creates a database. The default test script needs no database.
import { randomBytes, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parse } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { checkMigration } from './check-migration.js';

const local = new URL(parse(readFileSync(new URL('../.env', import.meta.url))).DATABASE_URL);
if (!['postgresql:', 'postgres:'].includes(local.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(local.hostname) ||
    !['', '5432'].includes(local.port) || local.pathname !== '/printers_erp_sunnyth' ||
    [...local.searchParams].some(([k, v]) => k !== 'schema' || v !== 'public')) {
    throw new Error('The test runner requires the documented local PostgreSQL database.');
}
local.hostname = '127.0.0.1';
const admin = new PrismaClient({ datasources: { db: { url: local.href } } });
const name = 'printers_erp_auth_test_' + randomUUID().replaceAll('-', '');
const testUrl = new URL(local);
testUrl.pathname = '/' + name;
const env = { ...process.env, DATABASE_URL: testUrl.href, ERP_TEST_DB: name,
    JWT_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
    JWT_EXPIRES_IN: '2s', JWT_REFRESH_EXPIRES_IN: '15m', NODE_ENV: 'test',
    SEED_ADMIN_EMAIL: '', SEED_ADMIN_PASSWORD: '',
    SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SERVICE_ROLE_KEY: randomUUID(),
    CLIENT_URL: 'http://localhost:3000', CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1' };
let created = false, uploadRoot;
try {
    const [target] = await admin.$queryRaw`SELECT current_database() AS db, inet_server_addr()::text AS ip, inet_server_port() AS port`;
    if (target.db !== 'printers_erp_sunnyth' || !target.ip.startsWith('127.0.0.1/') && target.ip !== '127.0.0.1' || target.port !== 5432)
        throw new Error('Local database identity check failed.');
    await admin.$executeRawUnsafe('CREATE DATABASE "' + name + '"');
    created = true;
    const browser = process.argv.includes('--browser');
    if (!browser && !process.argv.includes('--recovery')) await checkMigration(env);
    else {
        const migrate = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { env, encoding: 'utf8' });
        if (migrate.status !== 0) throw new Error('Disposable database migration failed.');
    }
    let suites = browser ? ['test/browser-check.js', 'test/catalog.browser.js'] : ['test/auth.integration.js', 'test/counter.integration.js', 'test/staff.integration.js'];
    if (process.argv.includes('--visual')) suites = ['test/catalog.browser.js'];
    if(process.argv.includes('--recovery'))suites=['test/recovery.integration.js'];
    if (browser) {
        env.JWT_EXPIRES_IN = '6s';
        uploadRoot=mkdtempSync(join(tmpdir(),'erp-browser-'));
        env.ERP_TEST_UPLOAD_ROOT=uploadRoot;
    }
    if(browser && process.argv.includes('--live-storage')){
        env.ERP_LIVE_STORAGE_DB=name;
        env.JWT_EXPIRES_IN='5m';
        process.argv.push('--storage');
    }
    const focus = browser && process.argv.includes('--acceptance') ? ['--test-name-pattern=Phase 4 acceptance|empty catalogue'] : [];
    if(browser && process.argv.includes('--storage'))focus.push('--test-name-pattern=private storage|failed order stays');
    if(browser && process.argv.includes('--performance')){
        env.ERP_PERF_DB=name;
        env.JWT_EXPIRES_IN='5m';
        focus.push('--test-name-pattern=bounded shop');
    }
    if(browser && process.argv.includes('--tablet'))focus.push('--test-name-pattern=tablet staff');
    if(browser && process.argv.includes('--shop'))focus.push('--test-name-pattern=shop acceptance');
    if(browser && process.argv.includes('--production-smoke')){
        if(focus.length||process.argv.includes('--live-storage'))throw new Error('Run production smoke separately.');
        env.ERP_PRODUCTION_SMOKE=name;
        env.JWT_EXPIRES_IN='5m';
        focus.push('--test-name-pattern=tablet staff');
    }
    if(browser && process.argv.includes('--counter-check'))focus.push('--test-name-pattern=counter acceptance');
    if(browser && process.argv.includes('--edges'))focus.push('--test-name-pattern=shop edges');
    if(focus.length) suites=['test/browser-check.js'];
    const run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...focus, ...suites], { env, stdio: 'inherit' });
    process.exitCode = run.status ?? 1;
} catch (error) {
    console.error('Isolated database setup/check failed.', error.code || error.name);
    process.exitCode = 1;
} finally {
    try {
        if (created) {
            await admin.$executeRawUnsafe('DROP DATABASE "' + name + '"');
            console.log('Removed the disposable local authentication database.');
        }
    } finally {
        await admin.$disconnect();
        if(uploadRoot)rmSync(uploadRoot,{recursive:true});
    }
}
