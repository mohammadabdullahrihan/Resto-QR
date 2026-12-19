import { badRequest, notFound } from '../utils/errors.js';

const issues = (error) => error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));

/** Validate req.body against a Zod schema and replace it with the parsed (stripped) value. */
export const validateBody = (schema) =>
  Object.assign(
    (req, _res, next) => {
      const result = schema.safeParse(req.body);
      if (!result.success) return next(badRequest('Validation failed', 'VALIDATION_ERROR', issues(result.error)));
      req.body = result.data;
      return next();
    },
    { meta: { body: schema } }, // read by utils/routeTable.js (docs/api.md)
  );

/** Validate req.query. Express 5 makes req.query read-only, so the parsed copy goes on req.validatedQuery. */
export const validateQuery = (schema) =>
  Object.assign(
    (req, _res, next) => {
      const result = schema.safeParse(req.query);
      if (!result.success) return next(badRequest('Validation failed', 'VALIDATION_ERROR', issues(result.error)));
      req.validatedQuery = result.data;
      return next();
    },
    { meta: { query: schema } },
  );

/**
 * Validate route params. A malformed id cannot exist in the database, so it is a 404 (not a 400):
 * we never reveal anything about id formats or other tenants' records.
 */
export const validateParams = (schema) =>
  Object.assign(
    (req, _res, next) => {
      const result = schema.safeParse(req.params);
      if (!result.success) return next(notFound());
      req.validatedParams = result.data;
      return next();
    },
    { meta: { params: schema } },
  );
