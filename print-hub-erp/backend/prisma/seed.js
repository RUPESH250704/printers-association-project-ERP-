import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';
const prisma = new PrismaClient();
const email = process.env.SEED_ADMIN_EMAIL || 'admin@example.test';
const password = process.env.SEED_ADMIN_PASSWORD || 'change-me-before-production';
async function main() { const hash = await bcrypt.hash(password, 12); await prisma.user.upsert({ where: { email }, update: { password: hash, role: Role.ADMIN }, create: { email, password: hash, name: 'Development Admin', role: Role.ADMIN } }); console.log(`Seeded admin account: ${email}`); }
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
