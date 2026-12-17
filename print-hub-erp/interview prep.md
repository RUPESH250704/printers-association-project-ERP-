# Print Hub ERP — Interview Prep

Use this guide to explain the project in your own words. The notes below describe the code as it currently exists, including areas that are still partly prototype/local-storage based.

## 30-second introduction

> Print Hub ERP is a web application for managing day-to-day work at a printing business. It has a React frontend with pages for login, a dashboard, services, orders, settings, and a wedding-card catalogue. The backend is a Node.js and Express REST API, with Prisma connecting it to PostgreSQL. Authentication and several business APIs are implemented on the backend, while some frontend workflows—especially orders and stock history—currently save to browser local storage rather than the database.

## What problem does it address?

A print shop handles customers, print services, custom orders, inventory, and product catalogues. The project brings these workflows into one interface instead of relying on separate records or manual tracking. The current codebase is a foundation for that system: it includes the main screens, backend routes and data models, authentication, and image uploads, with some parts still needing end-to-end integration.

## Tech stack and why

| Technology | Where it is used | Interview explanation |
|---|---|---|
| React 18 | `frontend/src` | Builds the interface from reusable components and feature pages. |
| Vite | `frontend` | Provides the frontend development server and production build. |
| React Router | `frontend/src/App.jsx` | Maps URLs to pages; pages are lazy-loaded to avoid loading every screen up front. |
| Axios | `frontend/src/services/api.js` | Provides a shared API client, base URL configuration, and an auth-token request interceptor. |
| Node.js + Express | `backend/src` | Runs the REST API and separates route handling, business logic, and persistence. |
| PostgreSQL + Prisma | `backend/prisma` and `backend/src/lib` | PostgreSQL stores relational business data; Prisma provides the schema, migrations, and typed database client. |
| JWT + bcryptjs | Backend authentication | JWTs represent authenticated sessions; bcrypt hashes passwords rather than storing them as plain text. |
| Zod | Backend routes | Validates request payloads at the API boundary. |
| Supabase Storage | `backend/src/services/upload.service.js` | Stores uploaded images outside the application server and returns a public URL. |
| Framer Motion, Three.js, OGL | Selected frontend visual components | Used for motion and visual effects in the carousel, wedding-card experience, and text effect. They are presentation tools, not the ERP data layer. |

### Why a client/server architecture?

The browser handles rendering and user interaction, while the API owns authentication, validation, business rules, and database access. This gives the frontend a clear HTTP boundary and lets the backend be used by other clients later. The current frontend is only partly connected to that boundary, so describe this as the intended architecture with a hybrid implementation today.

## Architecture and request flow

```text
Browser (React + Vite)
  ├─ React Router selects a page
  ├─ Axios calls /api endpoints (where wired)
  └─ Some features read/write browser localStorage
          │
          ▼
Express REST API
  ├─ middleware: security, CORS, parsing, logging, auth, validation
  ├─ routes → controllers → services → repositories
  ├─ Prisma Client
  └─ PostgreSQL

Image upload path: frontend → Express upload endpoint → Supabase Storage
```

In the backend, routes define endpoints and guards, controllers handle HTTP requests, services contain business rules, and repositories wrap database operations. For example, order services calculate item totals and use a repository to persist and query orders.

## Main features

- **Authentication and user management:** login, registration, token refresh/logout, current-user lookup, password changes, and admin user creation are represented by backend endpoints. Passwords are hashed with bcrypt; protected routes verify a JWT.
- **Orders:** backend order APIs support listing, reading, creating, updating, and deleting orders. The backend calculates line totals and order totals. The current frontend order store instead saves its order records in localStorage.
- **Customers:** customer CRUD routes and persistence are present on the backend.
- **Services and stock history:** backend resource routes and Prisma models exist. The current frontend stock-history store uses localStorage.
- **Wedding cards:** the frontend has a public catalogue experience, and the backend has a WeddingCard model and public read routes.
- **Dashboard, settings, and uploads:** the backend has dashboard, settings, and upload routes; the frontend has corresponding pages or upload service code. Verify each page’s current API wiring before claiming it is fully integrated.

## Where to find things

### Frontend — `frontend/src`

- `App.jsx` — routes, lazy-loaded pages, loading fallback, and error boundary.
- `main.jsx` — React entry point and global stylesheet import.
- `features/auth/` — login page.
- `features/dashboard/` — dashboard page.
- `features/orders/` — order UI and `ordersStore.js` localStorage persistence.
- `features/services/` — services UI and `stockHistoryStore.js` localStorage persistence.
- `features/settings/` — settings UI and its store.
- `features/wedding-cards/` — public-facing wedding-card catalogue and visual experience.
- `services/api.js` — shared Axios client and bearer-token interceptor.
- `services/auth.service.js` — frontend login and account-related API calls.
- `styles/` — global styles; feature-specific styles live alongside the feature.
- `components/` — shared UI components and error boundary.

### Backend — `backend/src`

- `server.js` — starts the HTTP server.
- `app.js` — configures Express middleware and mounts API routes.
- `routes/` — endpoint definitions, role guards, and request validation.
- `controllers/` — translates HTTP requests into service calls and responses.
- `services/` — business logic for auth, orders, customers, uploads, reports, and other resources.
- `repositories/` — database query helpers used by services.
- `middleware/` — authentication/role checks, validation, logging, and error handling.
- `config/` — environment, Supabase, and other service configuration.
- `lib/prisma.js` — Prisma Client setup.
- `utils/` — application errors and pagination helpers.

### Database and project docs

- `backend/prisma/schema.prisma` — current Prisma models and enums.
- `backend/prisma/migrations/` — committed SQL migration history.
- `backend/prisma/seed.js` — creates or updates a development admin account from environment variables.
- `docs/` — architecture, API, database, and deployment notes. Some documents are older than the code; check source routes and the current Prisma schema when they disagree.

## A few implementation details worth knowing

- The API base URL is `VITE_API_URL` when set, otherwise `/api`.
- The Axios client attaches a bearer token from localStorage. The frontend auth service stores the login token and user there.
- Express applies Helmet, CORS, JSON parsing, cookies, and request logging. Authentication routes also have rate limiting.
- Zod schemas validate selected API inputs; auth and order routes are examples.
- PostgreSQL models include users/settings, customers/orders/order items, services, stock history, and wedding cards.
- Order item totals are calculated as `quantity × unitPrice` in the backend order service.
- Image uploads use Supabase Storage in the implemented upload service. Do not describe the AWS S3 or Cloudflare packages/configuration as the active upload path without verifying a change.

## Be transparent about current limitations

These are useful to mention if asked what you would improve next:

1. **Frontend/backend integration is incomplete.** Login uses the API, but the orders and stock-history stores explicitly use localStorage. That data is browser-specific and is not durable shared ERP data.
2. **The API and frontend are not uniformly connected.** Having a backend endpoint and a matching screen does not by itself mean the screen is using that endpoint.
3. **Role naming needs reconciliation.** The current Prisma schema declares `ADMIN` and `USER`, while some route guards mention `STAFF`; the migration history also declares a different set of roles. Align schema, migrations, seed data, and guards before relying on role-based behavior.
4. **Some docs are stale.** For example, older API notes list resources that are not mounted in the current `app.js`. Treat the application source as authoritative.
5. **Production configuration needs deliberate setup.** Supply real database, JWT, client-origin, and storage settings through deployment secrets; never commit populated `.env` files.

## Sample interview answers

### “Walk me through the project.”

> It’s a printing-business ERP prototype with a React single-page frontend and an Express REST backend. The frontend has pages for login, orders, services, a dashboard, settings, and a wedding-card catalogue. The backend is organized into routes, controllers, services, and repositories, and Prisma maps business entities to PostgreSQL. Authentication and image upload support are included. One important current limitation is that some frontend data, including orders and stock history, is stored in localStorage, so completing the API integration would be a key next step.

### “Why did you choose this stack?”

> React and Vite make it quick to build and iterate on the interface. Express gives the application a lightweight REST API, and Prisma makes the relational schema and database access explicit. PostgreSQL fits related entities such as customers, orders, and order items. JWT and bcrypt support token-based authentication and password hashing, while Zod validates incoming data. Supabase Storage keeps uploaded images outside the API server.

### “What would you improve next?”

> First, I’d connect the order and stock-history screens to the backend so data is shared and persisted centrally. Then I’d reconcile the role enum across Prisma, migrations, and route guards, add integration tests around the main workflows, and review production environment configuration. I’d also update the technical docs to match the live routes and schema.

## Local development commands

Install dependencies separately in `backend` and `frontend`. Configure the backend environment and a PostgreSQL database before running database commands.

```powershell
# Backend
cd backend
npm install
npm run db:generate
npm run db:migrate
npm run dev
```

```powershell
# Frontend (in a second terminal)
cd frontend
npm install
npm run dev
```

The backend package also defines `npm start`, `npm run db:seed`, and `npm run db:studio`. The frontend package defines `npm run build`, `npm run lint`, and `npm run preview`.

## Quick terminology

- **ERP:** Enterprise Resource Planning; software that brings operational workflows and records into one system.
- **REST API:** HTTP endpoints that let a client read or change resources.
- **ORM:** A library that maps application code to database tables; Prisma is the ORM here.
- **JWT:** A signed token the API can verify to identify an authenticated request.
- **Migration:** A versioned database change that evolves the schema.
- **localStorage:** Browser storage scoped to a browser profile and device; it is not a shared database.
