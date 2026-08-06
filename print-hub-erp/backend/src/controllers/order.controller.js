import { orderService } from '../services/order.service.js';

export const orderController = {
    create: async (req, res, next) => {
        try {
            const order = await orderService.createOrder(req.body);
            res.status(201).json(order);
        } catch (error) {
            next(error);
        }
    },

    getById: async (req, res, next) => {
        try {
            const order = await orderService.getOrderById(parseInt(req.params.id));
            if (!order) return res.status(404).json({ error: 'Order not found' });
            res.json(order);
        } catch (error) {
            next(error);
        }
    },

    getAll: async (req, res, next) => {
        try {
            const orders = await orderService.getAllOrders();
            res.json(orders);
        } catch (error) {
            next(error);
        }
    },

    update: async (req, res, next) => {
        try {
            const order = await orderService.updateOrder(parseInt(req.params.id), req.body);
            res.json(order);
        } catch (error) {
            next(error);
        }
    },

    delete: async (req, res, next) => {
        try {
            await orderService.deleteOrder(parseInt(req.params.id));
            res.json({ message: 'Order deleted successfully' });
        } catch (error) {
            next(error);
        }
    },
};
