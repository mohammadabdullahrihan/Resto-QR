import { badRequest } from '../utils/errors.js';

/** Validate req.body against a Zod schema and replace it with the parsed (stripped) value. */
export const validateBody = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return next(badRequest('Validation failed', 'VALIDATION_ERROR', details));
  }
  req.body = result.data;
  return next();
};
