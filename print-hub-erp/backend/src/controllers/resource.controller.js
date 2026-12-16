import { resourceService } from '../services/resource.service.js';
import { catalogImagePath } from '../services/upload.service.js';

function record(row) {
    return 'imageUrl' in row ? { ...row, imageUrl: catalogImagePath(row.imageUrl) } : row;
}
const handle = fn => (req, res, next) => fn(req, res).catch(next);

export const resourceController = kind => ({
    list: handle(async (req, res) => {
        const page = await resourceService.list(kind, req.query);
        res.json({ ...page, data: page.data.map(record) });
    }),
    get: handle(async (req, res) => res.json(record(await resourceService.get(kind, Number(req.params.id))))),
    create: handle(async (req, res) => res.status(201).json(record(await resourceService.create(kind, req.body,req.user.id)))),
    update: handle(async (req, res) => res.json(record(await resourceService.update(kind, Number(req.params.id), req.body,req.user.id)))),
    remove: handle(async (req, res) => {
        await resourceService.remove(kind, Number(req.params.id), req.query.version,req.user.id);
        res.sendStatus(204);
    }),
});
