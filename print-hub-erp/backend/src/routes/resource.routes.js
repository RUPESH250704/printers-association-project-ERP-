import { Router } from 'express';
import { z } from 'zod';
import { resourceController } from '../controllers/resource.controller.js';
import { requireRole } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validation.middleware.js';
import { catalogImagePath } from '../services/upload.service.js';

const imageUrl = z.string().transform((value, ctx) => {
    const path = catalogImagePath(value);
    if (!path) ctx.addIssue({ code: 'custom', message: 'Use a private image upload.' });
    return path;
}).nullable().optional();
const catalogFields = {
    category: z.string().optional(), description: z.string().optional(), imageUrl, isActive: z.boolean().optional(),
};
const schemas = {
    services: z.object({ ...catalogFields, name: z.string().min(1), basePrice: z.number().nonnegative().optional() }),
    weddingCards: z.object({ ...catalogFields, title: z.string().min(1), priceFrom: z.number().nonnegative().optional() }),
    stockHistory: z.object({ itemName: z.string().min(1), quantity: z.number().int(), type: z.enum(['IN','OUT']), notes: z.string().optional() }),
};
export function resourceRoutes(kind, { writeRoles = ['ADMIN', 'USER'], allowUpdate = true, allowDelete = true } = {}) {
    const router = Router(), controller = resourceController(kind), schema = schemas[kind];
    router.get('/', controller.list);
    router.get('/:id', controller.get);
    router.post('/', requireRole(...writeRoles), validate(schema), controller.create);
    if (allowUpdate) router.put('/:id', requireRole(...writeRoles), validate(schema.partial()), controller.update);
    if (allowDelete) router.delete('/:id', requireRole('ADMIN'), controller.remove);
    return router;
}
