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
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' } });
  }
  if (err.type === 'encoding.unsupported' || err.type === 'charset.unsupported') {
    return res.status(415).json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported content encoding' } });
  }
  if (err.type === 'request.aborted' || err.type === 'request.size.invalid' || err.type === 'stream.encoding.set') {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'The request body could not be read' } });
  }
  // Anything else the HTTP stack itself rejected (e.g. Express refusing an undecodable %-sequence in a URL) already
  // carries a 4xx status; that is the client's mistake, not a server fault.
  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500 && err.expose !== false) {
    return res.status(err.status).json({ error: { code: 'BAD_REQUEST', message: 'The request could not be understood' } });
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
