import { authService } from '../services/auth.service.js';
import { AppError, UnauthorizedError } from '../utils/errors.js';

const checked = Symbol('validatedStaffSession');

export function bearer(req) {
    const header = req.get('authorization');
    return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
}

export async function authMiddleware(req, res, next) {
    res.set('Cache-Control', 'private, no-store');
    if (req[checked]) return next(); // Already checked by the application-level business API gate.
    try {
        const token = bearer(req);
        if (!token) throw new UnauthorizedError();
        req.user = await authService.authenticate(token);
        req[checked] = true;
        next();
    } catch (error) { next(error); }
}

export const requireRole = (...roles) => (req, res, next) => roles.includes(req.user?.role)
    ? next() : next(new AppError('Insufficient permissions', 403, 'FORBIDDEN'));
