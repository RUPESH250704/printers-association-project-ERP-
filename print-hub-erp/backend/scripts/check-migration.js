import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

// Called only after the isolated runner creates its uniquely named test database.
export async function checkMigration(env) {
    const url = new URL(env.DATABASE_URL);
    if (!/^printers_erp_auth_test_[a-f0-9]{32}$/.test(env.ERP_TEST_DB) || url.pathname !== '/' + env.ERP_TEST_DB || url.hostname !== '127.0.0.1')
        throw new Error('Migration verification requires the disposable database.');
    const directory = mkdtempSync(join(tmpdir(), 'erp-migration-'));
    const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
    const deploy = args => {
        const run = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', ...args], { env, encoding: 'utf8' });
        if (run.status !== 0) throw new Error('Disposable migration verification failed.');
    };
    try {
        writeFileSync(join(directory, 'schema.prisma'), readFileSync('prisma/schema.prisma'));
        for (const name of readdirSync('prisma/migrations')) {
            if (name !== '20261215000000_staff_management') cpSync(join('prisma/migrations', name), join(directory, 'migrations', name), { recursive: true });
        }
        deploy(['--schema', join(directory, 'schema.prisma')]);
        await db.$executeRaw`INSERT INTO "User" (email,password,role,"updatedAt") VALUES ('Legacy@Example.invalid','migration-fixture-hash','USER',CURRENT_TIMESTAMP)`;
        await db.$executeRaw`INSERT INTO "Customer" (name,"updatedAt") VALUES ('Migration fixture',CURRENT_TIMESTAMP)`;
        await db.$executeRaw`INSERT INTO "Order" ("orderNo", "customerId", total, "updatedAt") SELECT 'MIGRATION-FIXTURE',id,125,CURRENT_TIMESTAMP FROM "Customer" LIMIT 1`;
        const snapshot = () => db.$queryRaw`SELECT (SELECT json_agg(row_to_json(c)) FROM "Customer" c) AS customers, (SELECT json_agg(row_to_json(o)) FROM "Order" o) AS orders, (SELECT json_agg(json_build_object('id',id,'email',email,'password',password,'role',role,'createdAt',"createdAt",'updatedAt',"updatedAt")) FROM "User") AS users`;
        const before = await snapshot();
        deploy([]);
        assert.deepEqual(await snapshot(), before);
        const [row] = await db.$queryRaw`SELECT "isActive", "deactivatedAt", "passwordChangedAt" FROM "User" LIMIT 1`;
        assert.deepEqual(row, { isActive: true, deactivatedAt: null, passwordChangedAt: null });
        console.log('Migration preservation check passed: existing user credentials, customer and order records unchanged.');
    } finally {
        await db.$disconnect();
        // directory is the exact fresh mkdtemp result, never a user or database path.
        rmSync(directory, { recursive: true, force: true });
    }
}
