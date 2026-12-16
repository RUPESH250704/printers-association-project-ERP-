import { randomBytes, randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';

export async function fixture(namespace = '') {
    const u = new URL(process.env.DATABASE_URL);
    const db = process.env.ERP_TEST_DB;
    if (!/^printers_erp_auth_test_[0-9a-f]{32}$/.test(db) || u.hostname !== '127.0.0.1' ||
        !['','5432'].includes(u.port) || u.pathname !== '/' + db ||
        [...u.searchParams].some(([k,v]) => k !== 'schema' || v !== 'public')) throw new Error('Use the isolated test runner.');
    const { default: prisma } = await import('../src/lib/prisma.js');
    const [target] = await prisma.$queryRaw`SELECT current_database() AS db, inet_server_addr()::text AS ip, inet_server_port() AS port`;
    if (target.db !== db || target.port !== 5432 || target.ip.split('/')[0] !== '127.0.0.1') throw new Error('Wrong test database.');
    const password = randomBytes(20).toString('hex');
    const hash = await bcrypt.hash(password, 4);
    const accounts = {};
    const { hashPin } = await import('../src/services/display-pin.js');
    for (const role of ['ADMIN', 'USER']) {
        const email = role.toLowerCase() + namespace + '@example.invalid';
        const user = await prisma.user.create({ data: { email, role, password: hash } });
        const pin = String(randomInt(10000)).padStart(4, '0');
        await prisma.user.update({ where: { id: user.id }, data: { displayPinHash: await hashPin(user.id, pin) } });
        accounts[role] = { id: user.id, email, password, pin };
    }
    if (namespace === '' || namespace === '-visual') {
        const { INITIAL_CARDS, OFFSET_INKS, PAPER_STOCKS } = await import('./catalog-data.js');
        if (!await prisma.weddingCard.count()) {
            for (const { title, category, description, price, stock } of INITIAL_CARDS)
                await prisma.weddingCard.create({ data: { title, category, description, priceFrom: price, stock } });
            for (const item of [...OFFSET_INKS, ...PAPER_STOCKS])
                await prisma.service.create({ data: { name: item.name, category: item.unit ? 'Ink' : 'Paper',
                    stock: item.stockKg ?? item.currentReams, basePrice: item.basePrice ?? item.pricePerReam, details: item } });
        }
    }
    return { prisma, accounts };
}
