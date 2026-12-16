import bcrypt from 'bcryptjs';
import prisma from '../lib/prisma.js';
import { AppError } from '../utils/errors.js';

const fields = { id: true, email: true, name: true, role: true, isActive: true,
    createdAt: true, updatedAt: true, deactivatedAt: true, passwordChangedAt: true };

export const staffService = {
    list: () => prisma.user.findMany({ select: fields, orderBy: { id: 'asc' } }),
    async update(actorId, id, changes) {
        const password = changes.password && await bcrypt.hash(changes.password, 12);
        return prisma.$transaction(async tx => {
            // Serialize administrator changes so two concurrent requests cannot
            // both remove the last active administrator.
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(731015)::text`;
            const actor = await tx.user.findUnique({ where: { id: actorId } });
            if (!actor?.isActive || actor.role !== 'ADMIN') throw new AppError('Insufficient permissions', 403, 'FORBIDDEN');
            await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;
            const target = await tx.user.findUniqueOrThrow({ where: { id } });
            if (target.isActive && target.role === 'ADMIN' && (changes.isActive === false || changes.role === 'USER')
                && await tx.user.count({ where: { isActive: true, role: 'ADMIN' } }) === 1)
                throw new AppError('Keep at least one active administrator.', 409, 'LAST_ADMIN');
            const data = { ...changes };
            if (password) Object.assign(data, { password, passwordChangedAt: new Date() });
            if (changes.isActive !== undefined) data.deactivatedAt = changes.isActive ? null : new Date();
            const user = await tx.user.update({ where: { id }, data, select: fields });
            if (password || changes.role !== undefined || changes.isActive === false)
                await tx.authSession.deleteMany({ where: { userId: id } });
            return user;
        });
    },
};
