import { uploadService } from '../services/upload.service.js';

export const uploadController = {
    async uploadFile(req, res, next) {
        try { res.status(201).json(await uploadService.upload(req.file, req.params.kind)); }
        catch (err) { next(err); }
    },
    async read(req, res, next) {
        try {
            const file = await uploadService.read(req.params.key, req.params.kind);
            if (req.params.kind === 'document') res.attachment('document.pdf');
            res.set('Cache-Control', 'private, no-store').type(file.type).send(file.bytes);
        } catch (err) { next(err); }
    },
    async remove(req, res, next) {
        try { await uploadService.remove(req.params.key, req.params.kind); res.sendStatus(204); }
        catch (err) { next(err); }
    },
};
