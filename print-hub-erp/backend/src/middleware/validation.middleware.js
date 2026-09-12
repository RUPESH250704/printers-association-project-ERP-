import { ValidationError } from '../utils/errors.js';
export const validate = (schema, source = 'body') => (req, res, next) => { const result = schema.safeParse(req[source]); if (!result.success) return next(new ValidationError('Validation failed', result.error.flatten())); req[source] = result.data; next(); };
export const validationMiddleware = validate;
