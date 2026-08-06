import { uploadService } from '../services/upload.service.js';

export const uploadController = {
    uploadFile: async (req, res, next) => {
        try {
            if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
            const result = await uploadService.handleUpload(req.file);
            res.json(result);
        } catch (error) {
            next(error);
        }
    },
};
