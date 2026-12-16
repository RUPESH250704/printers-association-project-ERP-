# Print Hub ERP

Enterprise Resource Planning system tailored for the Printers Association. Built on unified client-server architectures.

## Layout
- `/frontend`: Client React + Vite applications.
- `/backend`: Node/Express + Prisma backend instances.
- `/docs`: Technical document vaults.

## Local authentication setup

Run backend commands from `print-hub-erp/backend`. Keep private configuration in the ignored `.env`. For a new checkout, copy `.env.example` to `.env` only if that file is missing. Set the real local PostgreSQL connection, storage settings and browser origin in your editor. The local ERP database is `printers_erp_sunnyth` on loopback port 5432. The default Vite origin is `http://localhost:3000`.

1. For a new installation, run `npm run auth:keys`. It writes two independent random signing keys directly to `.env` and prints a status message. Running it again rotates both keys. Restart the backend after rotation. The keys on the existing Sunnyth installation have already been rotated.
2. Check the database target before running Prisma. On a new, approved local database, use `npx prisma migrate deploy` followed by `npm run db:generate`. Use `npx prisma migrate status` to check an existing installation. The session table is supplied by `20261205000000_auth_sessions`.
3. To bootstrap the **first** administrator on a new database, set `SEED_ADMIN_EMAIL` and supply a unique password from a password manager to the seed process. Use 12 or more characters and at most 72 UTF-8 bytes. The PowerShell commands below prompt privately and remove the process variables afterwards. Running the seed for an existing email preserves its password and role.
4. Start the backend with `npm run dev`. Run `npm run dev` in a second terminal in `print-hub-erp/frontend`. Open `http://localhost:3000`. An administrator can create subsequent accounts in **Settings → Create Staff Account**.

```powershell
$env:SEED_ADMIN_EMAIL = Read-Host 'New administrator email'
$env:SEED_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'New bootstrap password' -AsSecureString)).Password
try { npm run db:seed } finally {
    Remove-Item Env:SEED_ADMIN_PASSWORD, Env:SEED_ADMIN_EMAIL -ErrorAction SilentlyContinue
}
```

The application accepts separate access and refresh lifetimes, defaulting to 15 minutes and 7 days. Refresh rotation keeps the original session deadline. Production requires HTTPS for the refresh cookie, the exact frontend origin as `CLIENT_URL`, and bootstrap passwords removed from the application environment. Change an existing administrator's password through **Settings → Change Password**. This signs out every device for that account.

## In-shop display

After signing in, open **Settings → Security PIN**, enter your account password and set a four-digit PIN. Each staff account configures its own PIN. The migration leaves it unset for existing staff.

In **Wedding Cards**, choose the category to show, select **Display Cards** and enter your PIN. The counter locks and shows the selected designs for up to five minutes. Choose **Return to staff** and enter your PIN again to resume the same session. A presentation that times out returns to the PIN screen while the staff session is valid. An expired or revoked staff session requires email and password. Saving a new PIN in Settings signs out your locked counters. [Deployment notes](../docs/deployment.md)

## Authentication tests

Use Node 22 or later for the test commands. `npm test` in each package runs its database-free suite. From the backend, `npm run test:auth:db` creates a uniquely named loopback PostgreSQL database, applies the migration chain, exercises the real API with synthetic accounts and removes that database. It requires local database creation privileges.

To run the browser suite, build the frontend with `npm run build` in the frontend folder first. The backend command `npm run test:auth:browser` uses the same database isolation, the production bundle, and a local Playwright Chromium installation. Supply `ERP_PLAYWRIGHT_PATH` as the absolute path to an installed `playwright-core` package if it is outside Node's module search path. External font stylesheets receive an empty local response in this suite.
