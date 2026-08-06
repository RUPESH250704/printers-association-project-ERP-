# Print Hub ERP Architecture

This document describes the architectural layout of the Print Hub ERP application.

## System Topology
```mermaid
graph TD
    Client[React SPA] -->|HTTP/REST| API[Express API Server]
    API -->|Prisma Client| DB[(PostgreSQL Database)]
```

## Structure
- **frontend/**: Client-side single page react application configured using Vite.
- **backend/**: Core REST server built with Node/Express, managing data storage using Prisma ORM.
- **docs/**: Technical database layouts, architectures, API rules, and deployment instructions.
