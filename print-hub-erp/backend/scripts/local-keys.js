import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';

const file = new URL('../.env', import.meta.url);
const tmp = new URL('../.env.' + randomUUID(), import.meta.url);
const original = readFileSync(file, 'utf8');
let output = original;
for (const name of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
    const line = name + '=' + randomBytes(48).toString('hex');
    const pattern = new RegExp('^[ \\t]*(?:export[ \\t]+)?' + name + '[ \\t]*=[^\\r\\n]*', 'gm');
    output = pattern.test(output) ? output.replace(pattern, line) : output.trimEnd() + '\n' + line + '\n';
}
try {
    writeFileSync(tmp, output, { mode: 0o600, flag: 'wx' });
    renameSync(tmp, file);
} finally {
    rmSync(tmp, { force: true });
}
console.log('Local JWT keys rotated. Restart the backend.');
