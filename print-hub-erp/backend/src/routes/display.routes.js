import { Router } from 'express';
import { fileURLToPath } from 'node:url';
import { readDisplay, endDisplay } from '../services/display.service.js';
import { env, clientOrigins } from '../config/env.js';
import { AppError, NotFoundError } from '../utils/errors.js';

export const displayCookie = { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'strict', path: '/api' };
const previewRoot = fileURLToPath(new URL('../../private/catalog/', import.meta.url));
export function servePreview(req, res, next) {
    if (!/^[1-7]$/.test(req.params.number)) return next(new NotFoundError('Preview'));
    res.set('Cache-Control', 'private, no-store');
    res.sendFile('carousal image ' + req.params.number + '.jpeg', { root: previewRoot, cacheControl: false });
}

const router = Router();
router.use(async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.method === 'DELETE' && req.get('origin') && !clientOrigins.includes(req.get('origin')))
        return next(new AppError('Request origin is not allowed.', 403, 'FORBIDDEN'));
    try {
        req.presentation = await readDisplay(req.cookies.erpDisplay);
        next();
    } catch (err) { next(err); }
});
router.get('/', (req, res) => {
    const { cards, gallery, id, expiresAt } = req.presentation;
    const previewPath = index => '/display/previews/' + id + '/' + index;
    res.json({ expiresAt, serverTime: Date.now(), gallery: gallery.map((_, i) => previewPath(cards.length + i)),
        cards: cards.map(({ image, ...fields }, index) => ({
        ...fields, image: image ? previewPath(index) : '',
    })) });
});
router.get('/previews/:id/:index', (req, res, next) => {
    const { id, index } = req.params;
    const preview = id === req.presentation.id && /^(0|[1-9]\d{0,2})$/.test(index)
        && (Number(index) < req.presentation.cards.length ? req.presentation.cards[Number(index)].image
            : req.presentation.gallery[Number(index) - req.presentation.cards.length]);
    if (!preview) return next(new NotFoundError('Preview'));
    res.type('image/jpeg').send(Buffer.from(preview.slice('data:image/jpeg;base64,'.length), 'base64'));
});
router.delete('/', async (req, res, next) => {
    try {
        await endDisplay(req.cookies.erpDisplay);
        res.clearCookie('erpDisplay', displayCookie).sendStatus(204);
    } catch (err) { next(err); }
});
router.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
export default router;
