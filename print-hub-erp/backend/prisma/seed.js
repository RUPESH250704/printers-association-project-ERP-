import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';
import { isLegacySeedPassword } from '../src/config/auth-config.js';
import { findAccount, normalizeEmail } from '../src/services/account-email.js';
import { z } from 'zod';

const prisma = new PrismaClient();
async function main() {
    const email = normalizeEmail(z.string().trim().email().parse(process.env.SEED_ADMIN_EMAIL));
    if (await findAccount(prisma, email)) {
        console.log('Account already exists. Existing credentials and role were preserved.');
        return;
    }
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (!password || password.length < 12 || Buffer.byteLength(password) > 72 || isLegacySeedPassword(password))
        throw new Error('Invalid bootstrap password');
    // A unique collision between concurrent bootstrap calls must never reset an account.
    const hash = await bcrypt.hash(password, 12);
    await prisma.user.createMany({
        data: [{ email, password: hash, name: 'Administrator', role: Role.ADMIN }],
        skipDuplicates: true,
    });
    console.log('Administrator bootstrap complete.');
}
main().catch(() => {
    console.error('Bootstrap failed. Check database connectivity and the documented bootstrap requirements.');
    process.exitCode = 1;
}).finally(() => prisma.$disconnect());
