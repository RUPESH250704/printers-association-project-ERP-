import { customerRepository } from '../repositories/customer.repository.js';

export const customerService = {
    createCustomer: (data) => customerRepository.create(data),
    getCustomerById: (id) => customerRepository.findById(id),
    getAllCustomers: () => customerRepository.findAll(),
    updateCustomer: (id, data) => customerRepository.update(id, data),
    deleteCustomer: (id, version) => customerRepository.delete(id, version),
};
