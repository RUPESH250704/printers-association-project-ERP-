import { authService } from '../services/auth.service.js';

export const authController = {
    register: async (req, res, next) => {
        try {
            const { email, password, name } = req.body;
            const user = await authService.register(email, password, name);
            res.status(201).json({
                message: 'User registered successfully',
                user: { id: user.id, email: user.email, name: user.name },
            });
        } catch (error) {
            next(error);
        }
    },

    login: async (req, res, next) => {
        try {
            const { email, password } = req.body;
            const result = await authService.login(email, password);
            res.json(result);
        } catch (error) {
            next(error);
        }
    },
};
