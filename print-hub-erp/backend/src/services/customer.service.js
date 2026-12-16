import { customerRepository } from '../repositories/customer.repository.js';

export const customerService = {
    createCustomer: (data) => customerRepository.create(data),
    getCustomerById: (id) => customerRepository.findById(id),
    getAllCustomers: query => customerRepository.findAll(query),
    updateCustomer: (id, data) => customerRepository.update(id, data),
    deleteCustomer: (id, version) => customerRepository.delete(id, version),
};
