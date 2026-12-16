import { Router } from 'express';
import { customerController } from '../controllers/customer.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';
import { z } from 'zod';
import { validate } from '../middleware/validation.middleware.js';

const router = Router();
const customer = z.object({
    name: z.string().trim().min(1),
    email: z.string().nullable().optional(), phone: z.string().nullable().optional(),
    address: z.string().nullable().optional(), company: z.string().nullable().optional(),
}).strict();

router.use(authMiddleware);

router.post('/', validate(customer.extend({submissionId:z.uuid().optional()})), customerController.create);
router.get('/:id', customerController.getById);
router.get('/', customerController.getAll);
router.put('/:id', validate(customer.partial().extend({version:z.iso.datetime().optional()})), customerController.update);
router.delete('/:id', customerController.delete);

export default router;
