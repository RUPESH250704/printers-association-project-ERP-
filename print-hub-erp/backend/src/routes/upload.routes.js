import { Router } from 'express';
import multer from 'multer';
import { uploadController } from '../controllers/upload.controller.js';
import { requireRole } from '../middleware/auth.middleware.js';
import { ValidationError } from '../utils/errors.js';

const router = Router();
const upload = multer({ preservePath:true, storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } });
router.post('/:kind(image|document)', requireRole('ADMIN', 'USER'),
    (req, res, next) => upload.single(req.params.kind)(req, res, next), uploadController.uploadFile);
router.get('/:kind(image|document)/:key(*)', uploadController.read);
router.delete('/:kind(image|document)/:key(*)', requireRole('ADMIN', 'USER'), uploadController.remove);
router.use((err, req, res, next) => next(err instanceof multer.MulterError ? new ValidationError('Invalid file upload.') : err));
export default router;
