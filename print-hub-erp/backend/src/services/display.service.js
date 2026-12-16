import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authService } from './auth.service.js';
import { AppError, UnauthorizedError } from '../utils/errors.js';

const lifetime = 5 * 60 * 1000;
const maxBytes = 32 * 1024 * 1024;
const presentations = new Map();
let reservedBytes = 0;
const digest = value => createHash('sha256').update('counter-display:' + value).digest('hex');
const denied = () => new UnauthorizedError('Staff authorization is required for the display.');
// The counter generates small JPEG previews. Never dereference a supplied URL or storage key.
const image = z.string().max(512 * 1024).regex(/^(?:data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2})?$/);
export const pinSchema = z.string().regex(/^\d{4}$/);
export const presentation = z.object({ pin: pinSchema, cards: z.array(z.object({
    id: z.union([z.number().int(), z.string().max(100)]), title: z.string().min(1).max(250),
    category: z.string().max(120), description: z.string().max(4000), image,
 }).strict()).max(250), gallery: z.array(image.min(1)).max(7).optional() }).strict()
    .refine(value => value.cards.length > 0 || value.gallery?.length > 0, 'Select at least one preview.');

function discard(hash) {
    const entry = presentations.get(hash);
    if (entry) {
        clearTimeout(entry.timer);
        reservedBytes -= entry.bytes;
        presentations.delete(hash);
    }
}

export async function startDisplay(access, refresh, pin, cards, gallery = []) {
    const bytes = Buffer.byteLength(JSON.stringify({ cards, gallery }));
    if (bytes > 8 * 1024 * 1024) throw new AppError('Presentation is too large.', 413, 'TOO_LARGE');
    if (reservedBytes + bytes > maxBytes || presentations.size >= 128)
        throw new AppError('Display capacity reached.', 503, 'DISPLAY_UNAVAILABLE');
    reservedBytes += bytes;
    const token = randomBytes(32).toString('hex');
    const hash = digest(token);
    try {
        const locked = await authService.lock(access, refresh, pin, hash);
        const expiresAt = Math.min(locked.expiresAt.getTime(), Date.now() + lifetime);
        const timer = setTimeout(() => discard(hash), Math.max(0, expiresAt - Date.now()));
        timer.unref();
        presentations.set(hash, { id: randomUUID(), cards, gallery, bytes, expiresAt, timer });
        return { token, expiresAt, counter: locked.counter, sessionExpiresAt: locked.expiresAt };
    } catch (err) { reservedBytes -= bytes; throw err; }
}

export async function readDisplay(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw denied();
    const hash = digest(token);
    const entry = presentations.get(hash);
    if (!entry || entry.expiresAt <= Date.now()) throw denied();
    const row = await prisma.authSession.findFirst({ where: {
        locked: true, displayHash: hash, expiresAt: { gt: new Date() }, user: { isActive: true },
    }, select: { expiresAt: true } });
    const expiresAt = row && Math.min(entry.expiresAt, row.expiresAt.getTime());
    if (!expiresAt || expiresAt <= Date.now() || presentations.get(hash) !== entry) {
        discard(hash);
        throw denied();
    }
    return { ...entry, expiresAt };
}

export async function endDisplay(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return;
    const hash = digest(token);
    await prisma.authSession.updateMany({ where: { locked: true, displayHash: hash }, data: { displayHash: null } });
    discard(hash);
}
