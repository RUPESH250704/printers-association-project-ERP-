import { authService } from '../services/auth.service.js';
import { bearer } from '../middleware/auth.middleware.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

import { startDisplay, endDisplay } from '../services/display.service.js';
import { displayCookie } from '../routes/display.routes.js';

const cookie = { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/auth' };
const legacyCookie = { ...cookie, path: '/' };
const counterCookie = { ...cookie, sameSite: 'strict' };

function sendSession(res, result) {
    const { refreshToken, expiresAt, ...body } = result;
    res.clearCookie('refreshToken', legacyCookie);
    res.cookie('erpRefresh', refreshToken, { ...cookie, expires: expiresAt });
    res.json(body);
}

function clearCookies(res) {
    res.clearCookie('erpRefresh', cookie);
    res.clearCookie('refreshToken', legacyCookie);
}

export const authController = {
    async login(req, res) {
        const result = await authService.login(req.body.email, req.body.password, req.cookies.erpRefresh, req.cookies.erpCounter);
        await endDisplay(req.cookies.erpDisplay);
        res.clearCookie('erpDisplay', displayCookie);
        res.clearCookie('erpCounter', counterCookie);
        sendSession(res, result);
    },
    async display(req, res) {
        const { pin, cards, gallery } = req.body;
        const result = await startDisplay(bearer(req), req.cookies.erpRefresh, pin, cards, gallery);
        clearCookies(res);
        res.cookie('erpCounter', result.counter, { ...counterCookie, expires: result.sessionExpiresAt });
        res.cookie('erpDisplay', result.token, { ...displayCookie, expires: new Date(result.expiresAt) });
        res.status(201).json({ expiresAt: result.expiresAt });
    },
    async counter(req, res) { res.json(await authService.counterStatus(req.cookies.erpCounter)); },
    async unlock(req, res) {
        const result = await authService.unlock(req.cookies.erpCounter, req.body.pin);
        await endDisplay(req.cookies.erpDisplay);
        res.clearCookie('erpDisplay', displayCookie);
        res.clearCookie('erpCounter', counterCookie);
        sendSession(res, result);
    },
    async setPin(req, res) {
        await authService.setPin(bearer(req), req.body.currentPassword, req.body.pin, req.staffId);
        res.sendStatus(204);
    },
    async refresh(req, res) {
        if (!req.cookies.erpRefresh && req.cookies.erpCounter) {
            await authService.counterStatus(req.cookies.erpCounter);
            throw new AppError('Staff session is locked.', 423, 'SESSION_LOCKED');
        }
        sendSession(res, await authService.refresh(req.cookies.erpRefresh));
    },
    async logout(req, res) {
        await authService.logout(req.cookies.erpRefresh, bearer(req), req.cookies.erpCounter);
        await endDisplay(req.cookies.erpDisplay);
        res.clearCookie('erpDisplay', displayCookie);
        res.clearCookie('erpCounter', counterCookie);
        clearCookies(res);
        res.sendStatus(204);
    },
    async changePassword(req, res) {
        await authService.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword);
        clearCookies(res);
        res.sendStatus(204);
    },
    async createUser(req, res) { res.status(201).json({ user: await authService.createUser(req.body) }); },
};
