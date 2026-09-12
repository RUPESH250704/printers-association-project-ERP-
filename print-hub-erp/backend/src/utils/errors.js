export class AppError extends Error { constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') { super(message); this.statusCode = statusCode; this.code = code; } }
export class NotFoundError extends AppError { constructor(resource = 'Resource') { super(`${resource} not found`, 404, 'NOT_FOUND'); } }
export class ValidationError extends AppError { constructor(message = 'Validation failed', details) { super(message, 400, 'VALIDATION_ERROR'); this.details = details; } }
export class UnauthorizedError extends AppError { constructor(message = 'Authentication required') { super(message, 401, 'UNAUTHORIZED'); } }
