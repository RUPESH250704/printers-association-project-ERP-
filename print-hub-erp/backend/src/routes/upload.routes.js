import { Router } from 'express';
import { uploadController } from '../controllers/upload.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

router.post('/', uploadController.uploadFile);

export default router;
