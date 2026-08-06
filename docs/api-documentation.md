# Print Hub ERP REST API Documentation

Base URL: `/api`

## Endpoints

### Authentication
- `POST /auth/register`: Create user logins.
- `POST /auth/login`: Authenticate and obtain JWT sessions.

### Customers
- `GET /customers`: Returns a list of all customers.
- `POST /customers`: Creates a customer profile.
- `GET /customers/:id`: Finds a customer.
- `PUT /customers/:id`: Updates customer data.
- `DELETE /customers/:id`: Removes a customer.

### Products, Suppliers, Orders, Inventory, Reports
Standard CRUD endpoints mapped similarly to `/products`, `/suppliers`, `/orders`, `/inventory`, `/reports`.
