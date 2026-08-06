import { inventoryRepository } from '../repositories/inventory.repository.js';

export const inventoryService = {
    getInventory: () => inventoryRepository.findAll(),
};
