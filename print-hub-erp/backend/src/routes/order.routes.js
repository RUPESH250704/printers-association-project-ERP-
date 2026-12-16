import { price } from '../services/money.js';
import { Router } from 'express'; import { z } from 'zod'; import { orderController } from '../controllers/order.controller.js'; import { authMiddleware,requireRole } from '../middleware/auth.middleware.js'; import { validate } from '../middleware/validation.middleware.js';const router=Router(),item=z.object({description:z.string().trim().min(1).max(250),quantity:z.int().positive().max(10000000),unitPrice:price}),schema=z.object({orderNo:z.string().trim().min(1).max(250),status:z.enum(['PENDING','IN_PROGRESS','COMPLETED','CANCELLED']).optional(),customerId:z.int().positive().max(2147483647).nullable().optional(),notes:z.string().optional(),dueDate:z.union([z.iso.date(),z.iso.datetime()]).transform(v=>new Date(v)).optional(),items:z.array(item).optional()});router.use(authMiddleware);router.get('/',(req,res,next)=>{
    const filters=z.object({status:z.enum(['PENDING','IN_PROGRESS','COMPLETED','CANCELLED']).optional(),
        customerId:z.string().regex(/^[1-9]\d*$/).refine(v=>Number(v)<=2147483647).optional(),
        from:z.union([z.iso.date(),z.iso.datetime()]).optional(),to:z.union([z.iso.date(),z.iso.datetime()]).optional(),
        search:z.string().optional()});
    if(!filters.safeParse(req.query).success)return res.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid filters.'}});
    next();
},orderController.getAll);router.get('/:id',orderController.getById);router.post('/',requireRole('ADMIN','USER'),validate(schema),orderController.create);router.put('/:id',requireRole('ADMIN','USER'),validate(schema.partial().extend({version:z.iso.datetime().optional()})),orderController.update);router.delete('/:id',requireRole('ADMIN'),orderController.delete);export default router;
