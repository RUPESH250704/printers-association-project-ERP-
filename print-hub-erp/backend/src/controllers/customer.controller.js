import { customerService } from '../services/customer.service.js';

export const customerController = {
    create: async (req, res, next) => {
        try {
            const customer = await customerService.createCustomer(req.body);
            res.status(201).json(customer);
        } catch (error) {
            next(error);
        }
    },

    getById: async (req, res, next) => {
        try {
            const customer = await customerService.getCustomerById(parseInt(req.params.id));
            if (!customer) return res.status(404).json({ error: 'Customer not found' });
            res.json(customer);
        } catch (error) {
            next(error);
        }
    },

    getAll: async (req, res, next) => {
        try {
            const customers = await customerService.getAllCustomers(req.query);
            res.json(customers);
        } catch (error) {
            next(error);
        }
    },

    update: async (req, res, next) => {
        try {
            const customer = await customerService.updateCustomer(parseInt(req.params.id), req.body);
            res.json(customer);
        } catch (error) {
            next(error);
        }
    },

    delete: async (req, res, next) => {
        try {
            await customerService.deleteCustomer(parseInt(req.params.id),req.query.version);
            res.json({ message: 'Customer deleted successfully' });
        } catch (error) {
            next(error);
        }
    },
};
