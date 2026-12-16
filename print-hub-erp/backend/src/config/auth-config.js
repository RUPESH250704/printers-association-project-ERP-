import { createHash } from 'node:crypto';

// SHA-256 fingerprints of both historical .env.example keys and both server fallbacks.
const retiredSigningKeys = new Set([
    '4085352f79290c4e8dcd3b2d4b53a2649b48d8b7999fc44e57c3333f69a2da43',
    '2e6bafbda88f6e8903df41aa86c6f58bde4a929b4fe857073a674c29448a072b',
    '55ad5b14aa13141c19e6e07e71140099e3b81be3ea30390682ed6d31690ca609',
    'cbb2ac878a7ba80e36c09258bb55f21cada292abdd24db80d818b40011623804',
]);
const fingerprint = value => createHash('sha256').update(value).digest('hex');

export function isLegacySeedPassword(value) {
    if (!value) return false;
    // Fingerprint of the retired seed example. Never embed the credential itself.
    return fingerprint(value) ===
        '02828351652acc49175f94ff82d4140fc2614132f53f727ed38f525d98f480f2';
}

function signingKey(value, name) {
    const valid = typeof value === 'string' && /^[A-Za-z0-9_+/=-]{43,}$/.test(value)
        && new Set(value).size >= 12 && !/^(.{1,32})\1+$/.test(value)
        && !/example|change.?me|replace.?me|placeholder/i.test(value)
        && !retiredSigningKeys.has(fingerprint(value));
    if (!valid) throw new Error(`Configure a strong ${name} using npm run auth:keys.`);
    return value;
}

function lifetime(value, name) {
    const match = /^(\d+)(s|m|h|d)?$/.exec(value);
    const seconds = match && Number(match[1]) * ({ s: 1, m: 60, h: 3600, d: 86400 }[match[2]] || 1);
    if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 31536000)
        throw new Error(`Invalid ${name} lifetime.`);
    return seconds;
}

export function readAuthConfig(source) {
    const accessKey = signingKey(source.JWT_SECRET, 'JWT_SECRET');
    const refreshKey = signingKey(source.JWT_REFRESH_SECRET, 'JWT_REFRESH_SECRET');
    if (accessKey === refreshKey) throw new Error('Configure independent access and refresh signing keys.');
    if (source.NODE_ENV === 'production' && source.SEED_ADMIN_PASSWORD)
        throw new Error('Remove bootstrap credentials from the production application environment.');
    const hops = Number(source.TRUST_PROXY_HOPS || 0);
    if (!Number.isInteger(hops) || hops < 0 || hops > 2) throw new Error('Invalid TRUST_PROXY_HOPS.');
    if (source.NODE_ENV === 'production') {
        let origin;
        try { origin = new URL(source.CLIENT_URL); } catch { throw new Error('Configure an HTTPS CLIENT_URL origin.'); }
        if (origin.protocol !== 'https:' || origin.origin !== source.CLIENT_URL || origin.username || origin.password)
            throw new Error('Configure an HTTPS CLIENT_URL origin.');
        if (lifetime(source.JWT_EXPIRES_IN || '15m', 'access token') > 900)
            throw new Error('Access tokens must expire within 15 minutes in production.');
    }
    return {
        TRUST_PROXY_HOPS: hops,
        JWT_SECRET: accessKey, JWT_REFRESH_SECRET: refreshKey,
        JWT_EXPIRES_IN: lifetime(source.JWT_EXPIRES_IN || '15m', 'access token'),
        JWT_REFRESH_EXPIRES_IN: lifetime(source.JWT_REFRESH_EXPIRES_IN || '7d', 'refresh token'),
    };
}
