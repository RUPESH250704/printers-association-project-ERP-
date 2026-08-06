import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import prisma from '../lib/prisma.js';

export const authService = {
    register: async (email, password, name) => {
        const hashedPassword = await bcrypt.hash(password, 10);
        return prisma.user.create({
            data: { email, password: hashedPassword, name },
        });
    },

    login: async (email, password) => {
        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) throw new Error('Invalid email or password');

        const isValid = await bcrypt.compare(password, user.password);
        if (!isValid) throw new Error('Invalid email or password');

        const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, env.JWT_SECRET, {
            expiresIn: env.JWT_EXPIRES_IN,
        });

        return { token, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
    },
};
