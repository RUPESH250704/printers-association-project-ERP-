import { Router } from 'express';
import { z } from 'zod';
import { authController } from '../controllers/auth.controller.js';
import { authMiddleware, requireRole } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validation.middleware.js';
import { clientOrigins } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { normalizeEmail } from '../services/account-email.js';
import { staffService } from '../services/staff.service.js';

import { presentation, pinSchema } from '../services/display.service.js';

const router = Router();
const email = z.string().trim().email().transform(normalizeEmail);
const password = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72, 'Password exceeds 72 UTF-8 bytes.');
const credentials = z.object({ email, password: z.string().min(1).max(1024) });
const change = z.object({ currentPassword: z.string().min(1).max(1024), newPassword: password });
const newUser = z.object({ email, password, name: z.string().trim().min(1), role: z.enum(['ADMIN', 'USER']).optional() });
const handle = fn => (req, res, next) => fn(req, res).catch(next);

router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('origin');
    if (req.method !== 'GET' && origin && !clientOrigins.includes(origin))
        return next(new AppError('Request origin is not allowed.', 403, 'FORBIDDEN'));
    next();
});
router.post('/register', (req, res, next) => next(new AppError('Contact an administrator to create an account.', 403, 'REGISTRATION_DISABLED')));
router.post('/login', validate(credentials), handle(authController.login));
router.post('/display', authMiddleware, validate(presentation), handle(authController.display));
router.get('/counter', handle(authController.counter));
router.post('/unlock', validate(z.object({ pin: pinSchema }).strict()), handle(authController.unlock));
router.put('/display-pin', authMiddleware, requireRole('ADMIN'), validate(z.object({ currentPassword: credentials.shape.password, pin: pinSchema }).strict()), handle(authController.setPin));
router.post('/refresh', handle(authController.refresh));
router.post('/logout', handle(authController.logout));
router.get('/me', authMiddleware, (req, res) => res.json({ user: req.user }));
router.put('/change-password', authMiddleware, validate(change), handle(authController.changePassword));
router.post('/users', authMiddleware, requireRole('ADMIN'), validate(newUser), handle(authController.createUser));
router.get('/users', authMiddleware, requireRole('ADMIN'), handle(async (req, res) => res.json({ users: await staffService.list() })));
router.use('/users/:id', authMiddleware, requireRole('ADMIN'), (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return next(new AppError('Invalid account.', 400, 'VALIDATION_ERROR'));
    req.staffId = id;
    next();
});
router.patch('/users/:id', validate(z.object({ isActive: z.boolean().optional(), role: z.enum(['ADMIN', 'USER']).optional() }).strict()
    .refine(value => Object.keys(value).length > 0)), handle(async (req, res) =>
    res.json({ user: await staffService.update(req.user.id, req.staffId, req.body) })));
router.put('/users/:id/password', validate(z.object({ password }).strict()), handle(async (req, res) => {
    await staffService.update(req.user.id, req.staffId, req.body);
    res.sendStatus(204);
}));
router.put('/users/:id/display-pin', validate(z.object({ currentPassword: credentials.shape.password, pin: pinSchema }).strict()), handle(authController.setPin));
export default router;
