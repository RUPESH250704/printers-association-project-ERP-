# Print Hub ERP Database Specifications

We use PostgreSQL managed through Prisma ORM.

## Models

### User
- `id` (Int, PK)
- `email` (String, Unique)
- `password` (String)
- `name` (String, Optional)
- `role` (String, Default: "USER")

### Customer
- `id` (Int, PK)
- `name` (String)
- `email` (String)
- `phone` (String)
- `address` (String)

### Product, Supplier, Order
Represented by standard transactional schemas mapped inside `schema.prisma`.
