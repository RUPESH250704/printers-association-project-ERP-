import { Router } from 'express';
import { reportController } from '../controllers/report.controller.js';
import { authMiddleware } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authMiddleware);

router.get('/summary', reportController.getSummary);

export default router;
