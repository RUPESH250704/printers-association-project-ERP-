import { createHmac } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

// A database copy alone is insufficient to enumerate a four-digit PIN.
const pinInput = (id, pin) => createHmac('sha256', env.JWT_REFRESH_SECRET)
    .update('erp/display-pin/v1:' + id + ':' + pin).digest('hex');
export const hashPin = (id, pin) => bcrypt.hash(pinInput(id, pin), 12);
const limited = () => new AppError('Too many attempts. Try again in 15 minutes.', 429, 'PIN_LIMIT');

// The caller holds the account row lock. Return failures so the transaction
// commits the attempt counter before the HTTP layer reports the error.
export async function verifyDisplayPin(tx, account, pin) {
    if (!account.displayPinHash) return new AppError('An administrator must configure your display PIN in Settings.', 409, 'PIN_REQUIRED');
    if (account.pinBlockedUntil > new Date()) return limited();
    if (!await bcrypt.compare(pinInput(account.id, pin), account.displayPinHash)) {
        const failures = (account.pinBlockedUntil ? 0 : account.pinFailures) + 1;
        const blocked = failures >= 5;
        await tx.user.update({ where: { id: account.id }, data: { pinFailures: failures,
            pinBlockedUntil: blocked ? new Date(Date.now() + 15 * 60 * 1000) : null } });
        return blocked ? limited() : new AppError('Incorrect display PIN.', 403, 'PIN_INCORRECT');
    }
    if (account.pinFailures) await tx.user.update({ where: { id: account.id }, data: { pinFailures: 0, pinBlockedUntil: null } });
    return null;
}
