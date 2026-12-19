import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { isProd } from '../config/env.js';
import { captureServerError } from '../config/sentry.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(404, 'NOT_FOUND', `Route not found: ${req.method} ${req.path}`));
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Malformed JSON body' } });
  }
  if (err.code === 11000) {
    return res.status(409).json({ error: { code: 'DUPLICATE', message: 'Duplicate value' } });
  }
  (req.log ?? logger).error({ err }, 'Unhandled error');
  captureServerError(err, req); // scrubbed, no-op without SENTRY_DSN
  return res.status(500).json({
    error: { code: 'INTERNAL', message: isProd ? 'Internal server error' : err.message },
  });
}
