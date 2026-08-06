import { Router } from 'express';
import { inventoryController } from '../controllers/inventory.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

router.get('/', inventoryController.getAll);

export default router;
