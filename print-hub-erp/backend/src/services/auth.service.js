import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';
import { env } from '../config/env.js';
import { AppError, UnauthorizedError } from '../utils/errors.js';
import { hashPin, verifyDisplayPin } from './display-pin.js';
import { findAccount, normalizeEmail } from './account-email.js';

const publicUser = { id: true, email: true, name: true, role: true };
const issuer = 'print-hub-erp';
const digest = value => createHash('sha256').update(value).digest('hex');
const denied = () => new UnauthorizedError('Session expired. Sign in again.');

function sign(kind, userId, sessionId, expiresAt, version = 0) {
    return jwt.sign({ sid: sessionId, v: version, exp: Math.floor(expiresAt / 1000) }, kind === 'access' ? env.JWT_SECRET : env.JWT_REFRESH_SECRET, {
        algorithm: 'HS256', audience: kind, issuer, subject: String(userId), jwtid: randomUUID(),
    });
}

function verify(kind, token) {
    try {
        const key = kind === 'access' ? env.JWT_SECRET : env.JWT_REFRESH_SECRET;
        const claims = jwt.verify(token, key, { algorithms: ['HS256'], issuer, audience: kind });
        if (!Number.isSafeInteger(claims.exp)) throw denied();
        if (!/^[1-9]\d*$/.test(claims.sub) || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(claims.sid)) throw denied();
        claims.v ??= 0; // Sessions issued before the lock migration.
        if (!Number.isSafeInteger(claims.v) || claims.v < 0) throw denied();
        return claims;
    } catch {
        throw denied();
    }
}

function issue(user, id, expiresAt, version = 0) {
    const ends = expiresAt.getTime();
    const accessEnds = Math.min(ends, Date.now() + env.JWT_EXPIRES_IN * 1000);
    return { user, token: sign('access', user.id, id, accessEnds, version), accessExpiresAt: Math.floor(accessEnds / 1000) * 1000,
        refreshToken: sign('refresh', user.id, id, ends, version), expiresAt };
}

const sessionWhere = claims => ({ id: claims.sid, userId: Number(claims.sub), version: claims.v, expiresAt: { gt: new Date() }, user: { isActive: true } });
const lockAccount = (tx, id) => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;

async function switchMode(kind, credential, pin, displayHash) {
    const claims = verify(kind, credential);
    const locking = kind === 'refresh';
    const result = await prisma.$transaction(async tx => {
        const userId = Number(claims.sub);
        await lockAccount(tx, userId);
        const where = { ...sessionWhere(claims), locked: !locking, refreshHash: digest(credential) };
        const row = await tx.authSession.findFirst({ where, include: { user: true } });
        if (!row) throw denied();
        const error = await verifyDisplayPin(tx, row.user, pin);
        if (error) return { error };
        const version = row.version + 1;
        const { id, email, name, role } = row.user;
        const next = locking
            ? { counter: sign('counter', id, row.id, row.expiresAt.getTime(), version), expiresAt: row.expiresAt }
            : issue({ id, email, name, role }, row.id, row.expiresAt, version);
        const changed = await tx.authSession.updateMany({ where: { ...where, expiresAt: { gt: new Date() } }, data: {
            locked: locking, version, displayHash: locking ? displayHash : null, refreshHash: digest(next.counter || next.refreshToken),
        } });
        if (!changed.count) throw denied();
        return { value: next };
    });
    if (result.error) throw result.error;
    return result.value;
}

async function retirePresented(db, credentials) {
    const sessions = [];
    for (const [kind, token] of credentials) {
        if (!token) continue;
        try { sessions.push(sessionWhere(verify(kind, token))); } catch { /* Already expired or retired. */ }
    }
    if (sessions.length) await db.authSession.deleteMany({ where: { OR: sessions } });
}

export const authService = {
    async createUser({ email, password, name, role = 'USER' }) {
        return prisma.user.create({ data: { email: normalizeEmail(email), password: await bcrypt.hash(password, 12), name, role }, select: publicUser });
    },

    async login(email, password, previousRefresh, previousCounter) {
        const account = await findAccount(prisma, email);
        const invalid = () => new UnauthorizedError('Invalid email or password.');
        if (!account?.isActive || !await bcrypt.compare(password, account.password)) throw invalid();
        return prisma.$transaction(async tx => {
            // Serialize session creation against password changes without holding a lock during bcrypt.
            await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${account.id} FOR UPDATE`;
            const current = await tx.user.findFirst({ where: { id: account.id, password: account.password, isActive: true }, select: publicUser });
            if (!current) throw invalid();
            const id = randomUUID();
            const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_IN * 1000);
            const result = issue(current, id, expiresAt);
            await retirePresented(tx, [['refresh', previousRefresh], ['counter', previousCounter]]);
            await tx.authSession.deleteMany({ where: { userId: current.id, expiresAt: { lte: new Date() } } });
            await tx.authSession.create({ data: { id, userId: current.id, expiresAt, refreshHash: digest(result.refreshToken) } });
            return result;
        });
    },

    async authenticate(token) {
        const claims = verify('access', token);
        const session = await prisma.authSession.findFirst({
            where: { ...sessionWhere(claims), locked: false },
            select: { user: { select: publicUser } },
        });
        if (!session) throw denied();
        return session.user;
    },

    async lock(access, refresh, pin, displayHash) {
        const staff = verify('access', access);
        const cookie = verify('refresh', refresh);
        if (staff.sid !== cookie.sid || staff.sub !== cookie.sub || staff.v !== cookie.v) throw denied();
        return switchMode('refresh', refresh, pin, displayHash);
    },

    unlock(counter, pin) { return switchMode('counter', counter, pin); },

    async counterStatus(token) {
        const claims = verify('counter', token);
        const row = await prisma.authSession.findFirst({ where: { ...sessionWhere(claims), locked: true, refreshHash: digest(token) },
            select: { expiresAt: true } });
        if (!row) throw denied();
        return { locked: true, expiresAt: row.expiresAt.getTime(), serverTime: Date.now() };
    },

    async setPin(access, currentPassword, pin, targetId) {
        const claims = verify('access', access);
        const id = Number(claims.sub);
        await prisma.$transaction(async tx => {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(731015)::text`;
            await lockAccount(tx, id);
            const row = await tx.authSession.findFirst({ where: { ...sessionWhere(claims), locked: false }, select: { user: { select: { password: true, role: true } } } });
            if (!row) throw denied();
            if (row.user.role !== 'ADMIN') throw new AppError('Insufficient permissions', 403, 'FORBIDDEN');
            if (!await bcrypt.compare(currentPassword, row.user.password))
                throw new AppError('Current password is incorrect.', 400, 'CURRENT_PASSWORD');
            const target = targetId ?? id;
            await lockAccount(tx, target);
            await tx.user.update({ where: { id: target }, data: { displayPinHash: await hashPin(target, pin), pinFailures: 0, pinBlockedUntil: null } });
            await tx.authSession.deleteMany({ where: { userId: target, locked: true } });
        });
    },

    async refresh(token) {
        const claims = verify('refresh', token);
        const where = { ...sessionWhere(claims), locked: false };
        const session = await prisma.authSession.findFirst({ where, select: { expiresAt: true, user: { select: publicUser } } });
        if (!session) throw denied();
        const result = issue(session.user, claims.sid, session.expiresAt, claims.v);
        const swapped = await prisma.authSession.updateMany({
            where: { ...where, refreshHash: digest(token) }, data: { refreshHash: digest(result.refreshToken) },
        });
        if (swapped.count !== 1) {
            // Reuse of a signed, spent refresh token retires this device's session.
            await prisma.authSession.deleteMany({ where });
            throw denied();
        }
        return result;
    },

    async logout(refreshToken, accessToken, counter) {
        await retirePresented(prisma, [['refresh', refreshToken], ['access', accessToken], ['counter', counter]]);
    },

    async changePassword(id, currentPassword, newPassword) {
        const account = await prisma.user.findUnique({ where: { id } });
        const invalid = () => new AppError('Current password is incorrect.', 400, 'CURRENT_PASSWORD');
        if (!account || !await bcrypt.compare(currentPassword, account.password)) throw invalid();
        const password = await bcrypt.hash(newPassword, 12);
        await prisma.$transaction(async tx => {
            const updated = await tx.user.updateMany({ where: { id, password: account.password, isActive: true }, data: { password, passwordChangedAt: new Date() } });
            if (!updated.count) throw invalid();
            await tx.authSession.deleteMany({ where: { userId: id } });
        });
    },
};
