import { orderRepository } from '../repositories/order.repository.js';

export const orderService = {
    createOrder: (data) => orderRepository.create(data),
    getOrderById: (id) => orderRepository.findById(id),
    getAllOrders: () => orderRepository.findAll(),
    updateOrder: (id, data) => orderRepository.update(id, data),
    deleteOrder: (id) => orderRepository.delete(id),
};
