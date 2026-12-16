export const normalizeEmail = email => email.trim().toLowerCase();

// Match existing mixed-case accounts without rewriting their identities.
export async function findAccount(db, email) {
    const rows = await db.$queryRaw`SELECT id FROM "User" WHERE lower(btrim("email")) = ${normalizeEmail(email)}`;
    return rows.length === 1 ? db.user.findUnique({ where: { id: rows[0].id } }) : null;
}
