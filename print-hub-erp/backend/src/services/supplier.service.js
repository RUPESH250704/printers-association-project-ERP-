import { supplierRepository } from '../repositories/supplier.repository.js';

export const supplierService = {
    createSupplier: (data) => supplierRepository.create(data),
    getSupplierById: (id) => supplierRepository.findById(id),
    getAllSuppliers: () => supplierRepository.findAll(),
    updateSupplier: (id, data) => supplierRepository.update(id, data),
    deleteSupplier: (id) => supplierRepository.delete(id),
};
