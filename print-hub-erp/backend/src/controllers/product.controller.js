import { productService } from '../services/product.service.js';

export const productController = {
    create: async (req, res, next) => {
        try {
            const product = await productService.createProduct(req.body);
            res.status(201).json(product);
        } catch (error) {
            next(error);
        }
    },

    getById: async (req, res, next) => {
        try {
            const product = await productService.getProductById(parseInt(req.params.id));
            if (!product) return res.status(404).json({ error: 'Product not found' });
            res.json(product);
        } catch (error) {
            next(error);
        }
    },

    getAll: async (req, res, next) => {
        try {
            const products = await productService.getAllProducts();
            res.json(products);
        } catch (error) {
            next(error);
        }
    },

    update: async (req, res, next) => {
        try {
            const product = await productService.updateProduct(parseInt(req.params.id), req.body);
            res.json(product);
        } catch (error) {
            next(error);
        }
    },

    delete: async (req, res, next) => {
        try {
            await productService.deleteProduct(parseInt(req.params.id));
            res.json({ message: 'Product deleted successfully' });
        } catch (error) {
            next(error);
        }
    },
};
