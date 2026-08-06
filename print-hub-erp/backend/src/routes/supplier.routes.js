import { Router } from 'express';
import { supplierController } from '../controllers/supplier.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

router.post('/', supplierController.create);
router.get('/:id', supplierController.getById);
router.get('/', supplierController.getAll);
router.put('/:id', supplierController.update);
router.delete('/:id', supplierController.delete);

export default router;
