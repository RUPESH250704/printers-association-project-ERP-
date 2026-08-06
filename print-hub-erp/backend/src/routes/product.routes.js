import { Router } from 'express';
import { productController } from '../controllers/product.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

router.post('/', productController.create);
router.get('/:id', productController.getById);
router.get('/', productController.getAll);
router.put('/:id', productController.update);
router.delete('/:id', productController.delete);

export default router;
