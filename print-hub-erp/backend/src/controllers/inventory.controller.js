import { inventoryService } from '../services/inventory.service.js';

export const inventoryController = {
    getAll: async (req, res, next) => {
        try {
            const inventory = await inventoryService.getInventory();
            res.json(inventory);
        } catch (error) {
            next(error);
        }
    },
};
