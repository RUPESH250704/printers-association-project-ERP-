import { Router } from 'express';
import { customerController } from '../controllers/customer.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

router.post('/', customerController.create);
router.get('/:id', customerController.getById);
router.get('/', customerController.getAll);
router.put('/:id', customerController.update);
router.delete('/:id', customerController.delete);

export default router;
