# 🖨️ Print Hub ERP — Backend Master Plan

> **Stack:** Node.js + Express + Prisma ORM + PostgreSQL (Neon) + Cloudflare R2 (images) + JWT Auth  
> **Deploy:** Backend → Render (free tier) · Frontend → Vercel (free tier)  
> **Last updated:** 2026-09-10

---

## 1. What Exists Right Now

### ✅ Skeleton in Place (but mostly stubs / incomplete)

| Layer | Files | Status |
|---|---|---|
| **Entry** | `src/server.js`, `src/app.js` | ✅ Working structure |
| **Config** | `config/env.js`, `config/cloudflare.js`, `config/supabase.js` | ⚠️ Cloudflare config exists (will become R2 image storage); Supabase config is unused placeholder |
| **Auth** | route → controller → service (bcrypt + JWT) | ✅ Correct pattern, but missing refresh token & role guard |
| **Middleware** | `auth.middleware.js`, `error.middleware.js`, `logger.middleware.js`, `validation.middleware.js` | ⚠️ Error & validation middleware are near-empty stubs |
| **Prisma** | `schema.prisma` with 5 thin models (User, Customer, Product, Supplier, Order) | ⚠️ No relations, no enums, missing many fields needed by the frontend |
| **Repositories** | customer, order, product, supplier, inventory | ⚠️ Single-line thin wrappers, no filtering/pagination/search |
| **Services** | auth, customer, order, product, supplier, inventory, report, upload | ⚠️ Mostly pass-throughs, report & upload are basically empty |
| **Controllers** | auth, customer, order, product, supplier, inventory, report, upload | ⚠️ Bare CRUD, no input sanitisation, no pagination |
| **Routes** | auth, customer, order, product, supplier, inventory, report, upload | ✅ Registered in `app.js`, authMiddleware applied on most |
| **Utils / Validators** | `.gitkeep` | ❌ Completely empty |
| **Frontend services** | `src/services/api.js`, `auth.service.js`, `upload.service.js` | ⚠️ Axios base client exists, but no feature-specific API calls wired |

### 🚫 Completely Missing (needed by frontend)

- `settings` API (Settings.jsx exists in frontend)
- `wedding-cards` API or at least a catalogue/inquiry endpoint
- `dashboard` aggregate stats endpoint
- `stock-history` / `services` endpoint (Services.jsx has `stockHistoryStore.js`)
- Cloudflare R2 integration (upload service is a stub returning a fake URL)
- Refresh token / logout endpoint
- Role-based access control (`ADMIN` vs `USER`)
- Input validation (Zod or express-validator)
- Proper error classes (AppError, NotFoundError, ValidationError)
- Rate limiting (express-rate-limit)
- CORS locked to production domain
- Prisma migrations (no migration files committed)

---

## 2. Frontend Pages → API Mapping

| Frontend Page | Route | APIs it needs |
|---|---|---|
| **Login** | `/login` | `POST /api/auth/login` |
| **Dashboard** | `/dashboard` | `GET /api/dashboard/stats` (new), `GET /api/orders?limit=5` |
| **Orders** | `/orders` | Full CRUD: `GET/POST/PUT/DELETE /api/orders` |
| **Services** | `/services` | `GET/POST/PUT/DELETE /api/services`, `GET /api/stock-history` |
| **Wedding Cards** | `/wedding-cards` | `GET /api/wedding-cards` (catalogue) or inquiry `POST /api/inquiries` |
| **Settings** | `/settings` | `GET/PUT /api/settings/profile`, `PUT /api/auth/change-password` |

---

## 3. Database — Best Choice for Free Tier + Production

### ❌ Why NOT the current `localhost` PostgreSQL

The `.env` currently points to `localhost:5432`. That will **never work on Render** — you need a hosted DB.

### ✅ Recommended: **Neon** (PostgreSQL, fully free tier)

| | Neon | Supabase | PlanetScale (MySQL) |
|---|---|---|---|
| Type | PostgreSQL | PostgreSQL | MySQL |
| Free tier | ✅ 512 MB, unlimited projects | ✅ 500 MB | ✅ 5 GB (row limits) |
| Prisma support | ✅ Native | ✅ Native | ✅ but different SQL dialect |
| Cold-start | ✅ Auto-suspend scales to zero | ✅ | N/A |
| Vercel integration | ✅ One-click | ✅ | ✅ |
| Render env vars | Paste `DATABASE_URL` directly | Same | Same |
| **Winner** | ⭐ **Best for this project** | 2nd | Skip — MySQL ≠ Postgres |

**Why Neon wins:** It's pure PostgreSQL, has a generous free tier, an official Prisma + Neon guide, serverless driver for edge functions, and it auto-suspends so you never hit DB quota from idle connections.

> [!IMPORTANT]
> **Action:** Sign up at https://neon.tech → create project "print-hub-erp" → copy the `DATABASE_URL` connection string and paste it in backend `.env` and Render environment variables.

---

## 4. Image Storage — Cloudflare R2 (Free Tier)

### ❌ Why MongoDB GridFS / local disk fails in production

- Render free-tier file system is **ephemeral** — files disappear on every redeploy.
- MongoDB Atlas free (512 MB) counts binary blobs against storage — you'll hit limits fast.
- Images served from a Node.js process add memory pressure and latency.

### ✅ Using: **Cloudflare R2** (free tier — best value)

| | Cloudflare R2 | Cloudinary | AWS S3 | Supabase Storage |
|---|---|---|---|---|
| Free storage | **10 GB** | 25 GB (incl. transforms) | 5 GB (12 months only) | 1 GB |
| Free bandwidth (egress) | ⭐ **Unlimited — \$0 forever** | 25 GB/month then charges | 15 GB/month | 2 GB |
| Free operations | 1M writes + 10M reads/mo | Limited by credits | Limited | Limited |
| Image CDN | ✅ Cloudflare's own global CDN | ✅ Their CDN | ❌ Extra cost | ❌ Basic only |
| Image transforms | ❌ Not built-in (you don't need them for an ERP) | ✅ Resize/crop on the fly | ❌ | ❌ |
| API type | ✅ S3-compatible (`@aws-sdk/client-s3`) | Proprietary SDK | S3 native | Proprietary |
| Prisma-friendly | Store URL string in DB | Same | Same | Same |
| **Existing config in your backend** | ✅ `config/cloudflare.js` already there | ❌ Nothing | ❌ Nothing | ❌ Nothing |

**Why R2 wins for this project:**
1. **Zero egress fees** — your images can be loaded millions of times and Cloudflare will never charge you. Cloudinary starts charging after 25 GB/month.
2. **S3-compatible API** — uses the standard `@aws-sdk/client-s3`, meaning tons of tutorials and easy to migrate if needed.
3. **You already have the Cloudflare config stub** in your backend (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`).
4. **10 GB free storage** is plenty for an ERP's product images, wedding card catalogue photos, and service thumbnails.

### How It Works (upload flow)

```
Frontend                      Backend                         Cloudflare R2
   │                             │                                │
   │─── POST /api/upload ───────►│                                │
   │    (multipart/form-data)    │                                │
   │                             │─── PutObjectCommand ──────────►│
   │                             │    (via @aws-sdk/client-s3)    │
   │                             │                                │
   │                             │◄── Success ────────────────────│
   │                             │                                │
   │◄── { url, key } ───────────│                                │
   │                             │                                │
   │    Store `url` in Prisma    │                                │
   │    (just a String field)    │                                │
   │                             │                                │
   │─── <img src={url} /> ──────────────────────────────────────►│
   │    (loads directly from R2 public URL / custom domain)      │
```

1. Frontend sends `multipart/form-data` to `POST /api/upload`
2. Backend uses `multer` to buffer the file in memory
3. Backend uploads to R2 using `@aws-sdk/client-s3` `PutObjectCommand`
4. R2 returns success; backend constructs the public URL
5. You store that URL string in your Prisma model (just a `String` field)
6. Frontend loads the image directly from R2's CDN URL — **no backend involved at all**

### Setup Steps

1. Go to **Cloudflare Dashboard** → **R2 Object Storage**
2. Create a bucket: `print-hub-erp-uploads`
3. Enable **Public Access** on the bucket (or set up a custom domain)
4. Go to **R2 API Tokens** → Create a token with read/write permissions
5. Note down: `Account ID`, `Access Key ID`, `Secret Access Key`, and the public bucket URL

> [!NOTE]
> This is exactly how you fix the "images not visible in production" problem from your last project — the URL is a permanent external CDN link, not a reference to a file on your Node server. R2's zero egress fee means it stays free no matter how many times the images are loaded.

---

## 5. Deployment — Render (Backend) + Vercel (Frontend)

### Backend → Render Web Service (free tier)

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Build command | `npm install && npx prisma generate` |
| Start command | `npm start` (i.e. `node src/server.js`) |
| Environment | `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, `R2_*`, `CLOUDFLARE_*` |
| Free tier note | Spins down after 15 min idle — first request takes ~30s cold start |

> [!WARNING]
> **Free Render limitation:** The service sleeps after 15 minutes of inactivity. Your frontend should show a loading indicator on first load. To avoid this frustration later, you can ping the `/health` endpoint with an uptime monitor (UptimeRobot — also free).

### Frontend → Vercel

| Setting | Value |
|---|---|
| Root directory | `frontend` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment | `VITE_API_BASE_URL=https://your-render-app.onrender.com` |

> [!IMPORTANT]
> **CORS:** In production, lock CORS in `app.js` to only allow your Vercel domain, not `*`.

---

## 6. What Needs to Be Built — Priority Order

### Phase 1 — Foundation (do first, everything else depends on this)

- [ ] **Fix Prisma schema** — Add proper relations, enums, and all fields
  - `Order` → link to `Customer`, add `items` (OrderItem), `serviceType`, `printType`
  - `Service` model (new) — maps to Services.jsx
  - `StockHistory` model (new) — maps to `stockHistoryStore.js`
  - `WeddingCard` model (new) — catalogue/inquiry
  - `Settings` model (new) — per-user profile settings
  - Add `ADMIN | STAFF | VIEWER` role enum
- [ ] **Switch DATABASE_URL** to Neon connection string
- [ ] **Run first migration** (`npx prisma migrate dev --name init`)
- [ ] **Seed an admin user** in `prisma/seed.js`

### Phase 2 — Infrastructure

- [ ] **Proper error classes** in `src/utils/errors.js` (AppError, NotFoundError, ValidationError)
- [ ] **Error middleware** fully implemented in `src/middleware/error.middleware.js`
- [ ] **Validation middleware** using **Zod** schemas in `src/validators/`
- [ ] **Cloudflare R2 config** — replace stub `upload.service.js` with real R2 upload using `@aws-sdk/client-s3`
- [ ] **Rate limiting** — `express-rate-limit` on auth routes
- [ ] **CORS** — tighten to frontend domain

### Phase 3 — Feature APIs (match frontend pages)

- [ ] **Auth** (`/api/auth`)
  - `POST /login` ✅ exists (enhance with proper error messages)
  - `POST /logout` (blacklist token or just clear client-side)
  - `PUT /change-password` (auth-guarded)
  - `GET /me` (return current user profile)
- [ ] **Dashboard** (`/api/dashboard`)
  - `GET /stats` — total orders, revenue, pending orders, top services
- [ ] **Orders** (`/api/orders`) — enhance existing
  - Add filtering by `status`, `date range`, `customerId`
  - Add pagination (`?page=1&limit=20`)
  - Order items (add/remove items within an order)
- [ ] **Services** (`/api/services`)
  - `GET /` — list all print services
  - `POST /` — create service
  - `PUT /:id` — update
  - `DELETE /:id` — delete
- [ ] **Stock History** (`/api/stock-history`)
  - `GET /` — list stock entries
  - `POST /` — add stock entry
- [ ] **Wedding Cards** (`/api/wedding-cards`)
  - `GET /` — list wedding card designs/catalogue
  - `POST /inquiries` — submit an order/inquiry
- [ ] **Settings** (`/api/settings`)
  - `GET /profile` — get user settings
  - `PUT /profile` — update name, email, preferences
- [ ] **Upload** (`/api/upload`)
  - `POST /image` — upload to Cloudflare R2, return `{ url, key }`
  - `DELETE /image/:key` — delete from R2

### Phase 4 — Auth & Security (wire up last after features work)

- [ ] Refresh token endpoint (`POST /api/auth/refresh`)
- [ ] Role-based guard middleware (`requireRole('ADMIN')`)
- [ ] Protect admin-only routes (delete order, change settings)
- [ ] Secure JWT: use `HS256`, short `accessToken` (15 min) + long `refreshToken` (7 days) stored in httpOnly cookie

---

## 7. New Packages to Install

```bash
# In /backend
npm install @aws-sdk/client-s3 multer zod express-rate-limit cookie-parser

# @aws-sdk/client-s3 — S3-compatible client for Cloudflare R2 uploads
# multer — multipart form data parsing (file uploads)
# zod — schema validation (safer than express-validator)
# express-rate-limit — protect auth endpoints from brute force
# cookie-parser — for httpOnly refresh token cookie
```

---

## 8. Prisma Schema — What It Should Look Like

```prisma
// Only showing the additions/changes from current state

enum Role {
  ADMIN
  STAFF
  VIEWER
}

enum OrderStatus {
  PENDING
  IN_PROGRESS
  COMPLETED
  CANCELLED
}

model User {
  id        Int      @id @default(autoincrement())
  email     String   @unique
  password  String
  name      String?
  role      Role     @default(STAFF)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model Customer {
  id        Int      @id @default(autoincrement())
  name      String
  email     String?
  phone     String?
  address   String?
  company   String?
  orders    Order[]                     // ← relation
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model Order {
  id          Int         @id @default(autoincrement())
  orderNo     String      @unique
  status      OrderStatus @default(PENDING)
  total       Float
  customerId  Int?
  customer    Customer?   @relation(fields: [customerId], references: [id])
  items       OrderItem[]
  notes       String?
  dueDate     DateTime?
  createdAt   DateTime    @default(now())
  updatedAt   DateTime    @updatedAt
}

model OrderItem {
  id          Int     @id @default(autoincrement())
  orderId     Int
  order       Order   @relation(fields: [orderId], references: [id], onDelete: Cascade)
  description String
  quantity    Int
  unitPrice   Float
  total       Float
}

model Service {
  id          Int      @id @default(autoincrement())
  name        String
  category    String?
  description String?
  basePrice   Float?
  imageUrl    String?
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

model StockHistory {
  id          Int      @id @default(autoincrement())
  itemName    String
  quantity    Int
  type        String   // "IN" | "OUT"
  notes       String?
  createdAt   DateTime @default(now())
}

model WeddingCard {
  id          Int      @id @default(autoincrement())
  title       String
  description String?
  imageUrl    String?
  priceFrom   Float?
  category    String?
  isActive    Boolean  @default(true)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}
```

---

## 9. File / Folder Structure After Full Build

```
backend/
├── prisma/
│   ├── schema.prisma           ← REWRITE with enums + relations
│   ├── migrations/             ← auto-generated by prisma migrate
│   └── seed.js                 ← seed admin user + sample data
├── src/
│   ├── server.js               ← ✅ keep as-is
│   ├── app.js                  ← add rate limiting, lock CORS
│   ├── config/
│   │   ├── env.js              ← add R2_* vars
│   │   ├── cloudflare.js       ← REWRITE with R2 S3Client init
│   │   └── supabase.js         ← DELETE (not using Supabase)
│   ├── lib/
│   │   └── prisma.js           ← ✅ keep as-is
│   ├── middleware/
│   │   ├── auth.middleware.js  ← ✅ keep, add requireRole()
│   │   ├── error.middleware.js ← REWRITE fully
│   │   ├── logger.middleware.js← ✅ keep
│   │   └── validation.middleware.js ← REWRITE with Zod
│   ├── utils/
│   │   └── errors.js           ← NEW: AppError, NotFoundError, etc.
│   ├── validators/
│   │   ├── auth.validator.js   ← NEW: Zod schemas for login/register
│   │   ├── order.validator.js  ← NEW
│   │   └── ...
│   ├── repositories/           ← add filtering + pagination to each
│   │   ├── order.repository.js
│   │   ├── customer.repository.js
│   │   ├── service.repository.js   ← NEW
│   │   ├── stockHistory.repository.js ← NEW
│   │   └── weddingCard.repository.js  ← NEW
│   ├── services/
│   │   ├── auth.service.js         ← add change-password, /me
│   │   ├── order.service.js        ← add business logic, filtering
│   │   ├── service.service.js      ← NEW (print services)
│   │   ├── stockHistory.service.js ← NEW
│   │   ├── weddingCard.service.js  ← NEW
│   │   ├── dashboard.service.js    ← NEW (aggregate stats)
│   │   ├── settings.service.js     ← NEW
│   │   ├── upload.service.js       ← REWRITE with Cloudflare R2
│   │   └── report.service.js       ← enhance
│   ├── controllers/
│   │   ├── auth.controller.js      ← add /me, /change-password
│   │   ├── service.controller.js   ← NEW
│   │   ├── stockHistory.controller.js ← NEW
│   │   ├── weddingCard.controller.js  ← NEW
│   │   ├── dashboard.controller.js    ← NEW
│   │   └── settings.controller.js     ← NEW
│   └── routes/
│       ├── auth.routes.js       ← add /me, /change-password
│       ├── service.routes.js    ← NEW
│       ├── stockHistory.routes.js ← NEW
│       ├── weddingCard.routes.js  ← NEW
│       ├── dashboard.routes.js    ← NEW
│       └── settings.routes.js     ← NEW
```

---

## 10. Environment Variables Reference

```env
# backend/.env  (development)
PORT=5000
NODE_ENV=development

# Neon PostgreSQL (replace localhost!)
DATABASE_URL="postgresql://user:password@ep-xxx.neon.tech/print_hub_erp?sslmode=require"

# JWT
JWT_SECRET=a_very_long_random_secret_at_least_32_chars
JWT_EXPIRES_IN=15m
JWT_REFRESH_SECRET=another_very_long_random_secret
JWT_REFRESH_EXPIRES_IN=7d

# Cloudflare R2 (get from Cloudflare Dashboard → R2 → API Tokens)
CLOUDFLARE_ACCOUNT_ID=your_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=print-hub-erp-uploads
R2_PUBLIC_URL=https://pub-xxxx.r2.dev   # or your custom domain

# Frontend URL (for CORS)
CLIENT_URL=http://localhost:5173
# In production: CLIENT_URL=https://your-app.vercel.app
```

---

## 11. Build Order (Step-by-Step, Do in This Order)

```
Step 1  → Sign up Neon → get DATABASE_URL → update .env
Step 2  → Rewrite prisma/schema.prisma (enums + relations + new models)
Step 3  → Run: npx prisma migrate dev --name init
Step 4  → Update prisma/seed.js → run: npm run db:seed
Step 5  → Install new packages (@aws-sdk/client-s3, multer, zod, rate-limit, cookie-parser)
Step 6  → Build src/utils/errors.js (error classes)
Step 7  → Rewrite src/middleware/error.middleware.js
Step 8  → Rewrite src/middleware/validation.middleware.js (Zod)
Step 9  → Rewrite src/config/cloudflare.js (R2 S3Client) + src/services/upload.service.js
Step 10 → Build validators/ (auth, order, service schemas)
Step 11 → Build dashboard, service, stockHistory, weddingCard, settings layers
         (repository → service → controller → route for each)
Step 12 → Update existing order/customer/auth layers with filtering + pagination
Step 13 → Tighten auth: add /me, /change-password, requireRole middleware
Step 14 → Lock CORS to CLIENT_URL in app.js
Step 15 → Add rate-limit on /api/auth routes in app.js
Step 16 → Deploy to Render → set env vars → verify /health endpoint
Step 17 → Update frontend VITE_API_BASE_URL → deploy to Vercel
Step 18 → Wire all frontend pages to real API (api.js service calls)
Step 19 → Test login flow end-to-end → lock down all routes
```

---

## 12. Free Tier Summary

| Service | What for | Free limits | Signup |
|---|---|---|---|
| **Neon** | PostgreSQL database | 512 MB, 1 project | neon.tech |
| **Cloudinary** | Image CDN + storage | 25 GB storage, 25 GB bandwidth/mo | cloudinary.com |
| **Render** | Host Node.js backend | 750 hrs/mo, sleeps at idle | render.com |
| **Vercel** | Host React frontend | Unlimited (hobby tier) | vercel.com |
| **UptimeRobot** | Ping Render to prevent sleep | 50 monitors free | uptimerobot.com |

> [!TIP]
> **Total cost: \$0/month** — all services above have permanent free tiers (not just 12-month trials). The only caveat is Render's idle sleep, which UptimeRobot pinging `/health` every 14 minutes will prevent.

---

## 13. Frontend API Wiring (after backend is ready)

The frontend already has `src/services/api.js` with an Axios instance. For each page you need to add a service file:

```
frontend/src/services/
├── api.js               ← ✅ base Axios client (exists)
├── auth.service.js      ← ✅ exists (enhance)
├── dashboard.service.js ← NEW
├── orders.service.js    ← NEW
├── services.service.js  ← NEW
├── weddingCards.service.js ← NEW
├── settings.service.js  ← NEW
└── upload.service.js    ← ✅ exists (wire to real endpoint)
```

Each service file will call the backend via the Axios instance, passing the JWT token from localStorage automatically via an Axios request interceptor.

---

*This document will be updated as implementation progresses.*
