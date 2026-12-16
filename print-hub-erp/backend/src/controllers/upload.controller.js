import { uploadOwned, readOwned, discard } from '../services/upload.service.js';

export const uploadController = {
    async uploadFile(req, res, next) {
        try { res.status(201).json(await uploadOwned(req.file,req.params.kind,req.user.id)); }
        catch (err) { next(err); }
    },
    async read(req, res, next) {
        try {
            const file = await readOwned(req.params.key,req.params.kind,req.user.id);
            if (req.params.kind === 'document') res.attachment('document.pdf');
            res.set('Cache-Control', 'private, no-store').type(file.type).send(file.bytes);
        } catch (err) { next(err); }
    },
    async remove(req, res, next) {
        try { await discard(req.params.key,req.params.kind,req.user.id); res.sendStatus(204); }
        catch (err) { next(err); }
    },
};
