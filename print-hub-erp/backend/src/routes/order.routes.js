import { Router } from 'express';
import { orderController } from '../controllers/order.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

router.post('/', orderController.create);
router.get('/:id', orderController.getById);
router.get('/', orderController.getAll);
router.put('/:id', orderController.update);
router.delete('/:id', orderController.delete);

export default router;
