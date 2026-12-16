import { Prisma } from '@prisma/client';
import { AppError } from '../utils/errors.js';

export function errorMiddleware(err, req, res, next) {
    if (res.headersSent) return next(err);
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (['P2034','P2003'].includes(err.code)) return res.status(409).json({error:{message:'Record changed or unavailable. Refresh and try again.'}});
        if (['P2000','P2020','P2033'].includes(err.code)) return res.status(400).json({error:{message:'Value is out of range.'}});
        if (err.code === 'P2002') return res.status(409).json({ error: { code: 'CONFLICT', message: 'A record with this value already exists.' } });
        if (err.code === 'P2025') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Resource not found.' } });
    }
    if (err instanceof AppError && err.statusCode < 500) {
        return res.status(err.statusCode).json({ error: { code: err.code, message: err.message, ...(err.details && { details: err.details }) } });
    }
    const status = Number(err.statusCode || err.status);
    if (status >= 400 && status < 500) return res.status(status).json({ error: { code: 'BAD_REQUEST', message: 'Invalid request.' } });
    res.status(status >= 500 && status <= 599 ? status : 500).json({ error: { code: 'INTERNAL_ERROR', message: 'Service unavailable.' } });
}
