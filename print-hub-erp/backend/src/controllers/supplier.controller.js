import { supplierService } from '../services/supplier.service.js';

export const supplierController = {
    create: async (req, res, next) => {
        try {
            const supplier = await supplierService.createSupplier(req.body);
            res.status(201).json(supplier);
        } catch (error) {
            next(error);
        }
    },

    getById: async (req, res, next) => {
        try {
            const supplier = await supplierService.getSupplierById(parseInt(req.params.id));
            if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
            res.json(supplier);
        } catch (error) {
            next(error);
        }
    },

    getAll: async (req, res, next) => {
        try {
            const suppliers = await supplierService.getAllSuppliers();
            res.json(suppliers);
        } catch (error) {
            next(error);
        }
    },

    update: async (req, res, next) => {
        try {
            const supplier = await supplierService.updateSupplier(parseInt(req.params.id), req.body);
            res.json(supplier);
        } catch (error) {
            next(error);
        }
    },

    delete: async (req, res, next) => {
        try {
            await supplierService.deleteSupplier(parseInt(req.params.id));
            res.json({ message: 'Supplier deleted successfully' });
        } catch (error) {
            next(error);
        }
    },
};
