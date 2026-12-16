import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { clientOrigins, env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import customerRoutes from './routes/customer.routes.js';
import orderRoutes from './routes/order.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import { resourceRoutes } from './routes/resource.routes.js';
import { errorMiddleware } from './middleware/error.middleware.js';
import { authMiddleware } from './middleware/auth.middleware.js';
import displayRoutes, { servePreview } from './routes/display.routes.js';
import { INITIAL_CARDS, INITIAL_STOCK_HISTORY, OFFSET_INKS, PAPER_STOCKS, TIMEFRAME_DATA } from './services/staff-reference.js';

const app = express();
if (env.TRUST_PROXY_HOPS) app.set('trust proxy', env.TRUST_PROXY_HOPS);
app.use(helmet());
app.use(cors({ origin: clientOrigins, credentials: true }));
app.post('/api/auth/display', authMiddleware, express.json({ limit: '8mb' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
// Log route templates only. Paths, query strings and headers can contain credentials.
app.use(morgan((tokens, req, res) => [
    tokens.method(req, res), req.route ? req.baseUrl + req.route.path : '[unmatched]',
    tokens.status(req, res), tokens['response-time'](req, res) + ' ms',
].join(' ')));

app.post('/api/auth/login', rateLimit({
    windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: { code: 'LOGIN_LIMIT', message: 'Too many login attempts. Try again later.' } },
    skipSuccessfulRequests: true,
    keyGenerator: req => ipKeyGenerator(req.ip) + ':' + createHash('sha256')
        .update(typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '').digest('hex'),
}));
app.use('/api/auth', rateLimit({
    windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false,
    message: { error: { code: 'AUTH_LIMIT', message: 'Too many requests. Try again later.' } },
    // Normal navigation validates the session, and sign-out must always be available.
    skip: req => req.method === 'GET' || (req.method === 'POST' && ['/login', '/refresh', '/logout'].includes(req.path)),
}), authRoutes);
app.use('/api/display', displayRoutes);
// All existing and future operational routes pass through this gate.
app.use('/api', authMiddleware);
app.get('/api/reference/wedding-cards', (req, res) => res.json({ initialCards: INITIAL_CARDS, stockHistorySeed: INITIAL_STOCK_HISTORY }));
app.get('/api/reference/services', (req, res) => res.json({ inks: OFFSET_INKS, papers: PAPER_STOCKS, stockHistorySeed: INITIAL_STOCK_HISTORY }));
app.get('/api/reference/dashboard', (req, res) => res.json({ timeframes: TIMEFRAME_DATA }));
app.get('/api/catalog/previews/:number', servePreview);
app.use('/api/customers', customerRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/services', resourceRoutes('services'));
app.use('/api/stock-history', resourceRoutes('stockHistory', { allowUpdate: false, allowDelete: false }));
app.use('/api/wedding-cards', resourceRoutes('weddingCards'));
app.use('/api/settings', settingsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/upload', uploadRoutes);
app.get('/health', (req, res) => res.json({ status: 'ok' }));
app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));
app.use(errorMiddleware);
export default app;
