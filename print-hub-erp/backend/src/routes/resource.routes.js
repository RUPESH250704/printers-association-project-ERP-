import { price } from '../services/money.js';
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
    services: z.object({ ...catalogFields, previousStock:z.int().min(0).max(2147483647).optional(), stock:z.int().min(0).max(2147483647).optional(),
        details:z.object({unit:z.string(),type:z.string(),swatch:z.string(),gsm:z.string(),surface:z.string(),packSize:z.string(),spec:z.string(),finish:z.string()}).partial().optional(), name: z.string().trim().min(1).max(250), basePrice: price.optional() }),
    weddingCards: z.object({ ...catalogFields, thumbnailUrl:imageUrl, stock:z.int().min(0).max(2147483647).optional(), previousStock:z.int().min(0).max(2147483647).optional(), title: z.string().trim().min(1).max(250), priceFrom: price.optional() }),
    stockHistory: z.object({ category:z.string().optional(), unitPrice:price.optional(), itemName: z.string().trim().min(1).max(250), quantity: z.int().positive().max(10000000), type: z.enum(['IN','OUT','REQUEST']), notes: z.string().optional() }),
};
export function resourceRoutes(kind, { writeRoles = ['ADMIN', 'USER'], allowUpdate = true, allowDelete = true } = {}) {
    const router = Router(), controller = resourceController(kind), schema = schemas[kind];
    if (kind !== 'stockHistory') {
        const admin = requireRole('ADMIN');
        router.use((req, res, next) => req.body?.isActive !== undefined ? admin(req, res, next) : next());
    }
    router.get('/', (req,res,next)=>{
        if(!z.object({active:z.enum(['true','false']).optional(),category:z.string().optional(),
            type:z.string().optional(),search:z.string().optional()}).safeParse(req.query).success)
            return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid filters.'}});
        next();
    }, controller.list);
    router.get('/:id', controller.get);
    router.post('/', requireRole(...writeRoles), validate(schema.extend({submissionId:kind==='stockHistory'?z.uuid():z.uuid().optional()})),  controller.create);
    if (allowUpdate) router.put('/:id', requireRole(...writeRoles), validate(schema.partial().extend({version:z.iso.datetime().optional()}).refine(data=>data.stock===undefined || data.previousStock!==undefined || data.version!==undefined)), controller.update);
    if (allowDelete) router.delete('/:id', requireRole('ADMIN'), controller.remove);
    return router;
}
