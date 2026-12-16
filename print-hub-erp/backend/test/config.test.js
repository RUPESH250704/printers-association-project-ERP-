import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { parse } from 'dotenv';
import { readAuthConfig } from '../src/config/auth-config.js';

const keys = () => ({ JWT_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex') });
test('separate random keys and configured lifetimes are accepted', () => {
    assert.equal(readAuthConfig({ ...keys(), JWT_EXPIRES_IN: '2m' }).JWT_EXPIRES_IN, 120);
});
test('all four retired signing keys are rejected in either signing slot', t => {
    // Read the public historical fixtures without reintroducing their values into source or logs.
    const baseline = 'ca4a6b4:print-hub-erp/backend/';
    const read = path => spawnSync('git', ['show', baseline + path], { encoding: 'utf8' });
    const examples = read('.env.example'), defaults = read('src/config/env.js');
    if (examples.status !== 0 || defaults.status !== 0) {
        return t.skip('Historical fixtures require the baseline Git object ca4a6b4.');
    }
    const example = parse(examples.stdout);
    const slots = ['JWT_SECRET', 'JWT_REFRESH_SECRET'];
    for (const name of slots) {
        const expression = new RegExp('process\\.env\\.' + name + "\\s*\\|\\|\\s*['\"]([^'\"]+)");
        const fallback = defaults.stdout.match(expression)?.[1];
        assert.ok(example[name] && fallback, 'Expected both historical fixtures');
        for (const value of [example[name], fallback]) {
            for (const slot of slots) {
                assert.throws(() => readAuthConfig({ ...keys(), NODE_ENV: 'production', [slot]: value }), /Configure a strong/);
            }
        }
    }
});
for (const [label, override] of [
    ['missing key', () => ({ JWT_SECRET: '' })], ['weak key', () => ({ JWT_REFRESH_SECRET: 'short' })],
    ['repeated characters', () => ({ JWT_SECRET: 'a'.repeat(64) })],
    ['example signing key', () => ({ JWT_SECRET: 'example-' + randomBytes(32).toString('hex') })],
    ['same signing key', keys => ({ JWT_REFRESH_SECRET: keys.JWT_SECRET })],
    ['invalid lifetime', () => ({ JWT_EXPIRES_IN: 'forever' })],
    ['bootstrap credentials in production', () => ({ SEED_ADMIN_PASSWORD: randomBytes(12).toString('hex') })],
]) {
    test('rejects ' + label, () => {
    const input = { ...keys(), NODE_ENV: 'production', CLIENT_URL: 'https://erp.example.test' };
        assert.throws(() => readAuthConfig({ ...input, ...override(input) }));
    });
}
test('production server exits before binding with insecure signing configuration', () => {
    const invalid = 'invalid-' + randomBytes(4).toString('hex');
    const r = spawnSync(process.execPath, ['src/server.js'], { env: { ...process.env, ...keys(),
        NODE_ENV: 'production', JWT_SECRET: invalid, SEED_ADMIN_PASSWORD: '', PORT: '0' }, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 1);
    assert.equal(r.stderr.includes(invalid), false);
    assert.match(r.stderr, /Configure a strong JWT_SECRET/);
});

test('production requires an exact HTTPS origin, bounded proxy trust and short access lifetime', () => {
    const valid = { ...keys(), NODE_ENV: 'production', CLIENT_URL: 'https://erp.example.test', TRUST_PROXY_HOPS: '1' };
    assert.equal(readAuthConfig(valid).TRUST_PROXY_HOPS, 1);
    for (const changes of [{ CLIENT_URL: '' }, { CLIENT_URL: '*' }, { CLIENT_URL: 'http://erp.example.test' },
        { CLIENT_URL: 'https://erp.example.test/path' }, { TRUST_PROXY_HOPS: 'true' }, { TRUST_PROXY_HOPS: '3' }, { JWT_EXPIRES_IN: '1d' }])
        assert.throws(() => readAuthConfig({ ...valid, ...changes }));
});

test('production requires private storage, server credentials and a database',async()=>{
    const {readStorageConfig}=await import('../src/config/storage-config.js');
    const source={NODE_ENV:'production',SUPABASE_URL:'https://test-project.supabase.co',
        SUPABASE_BUCKET:'test-bucket',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+randomBytes(32).toString('hex'),
        DATABASE_URL:'postgresql://operator:'+randomBytes(24).toString('hex')+'@localhost/test'};
    for(const patch of [{STORAGE_DRIVER:'local'},{SUPABASE_URL:'https://your-project-ref.supabase.co'},
        {SUPABASE_SERVICE_ROLE_KEY:'anonymous'},{SUPABASE_BUCKET:''},{DATABASE_URL:''}])
        assert.throws(()=>readStorageConfig({...source,...patch}));
    assert.equal(readStorageConfig(source).STORAGE_DRIVER,'supabase');
    assert.equal(readStorageConfig({NODE_ENV:'development'}).STORAGE_DRIVER,'local');
});
