import { AppError } from '../utils/errors.js';

// NoSQL-injection guard. Strips Mongo operator keys ("$gt", "$where") and dotted keys from
// body, params and query IN PLACE. (express-mongo-sanitize reassigns req.query, which is
// read-only in Express 5, so it cannot be used.)
//
// Iterative, with a depth cap: a recursive walk over a body nested 30 000 levels deep (60 kB, well under the body
// limit) overflowed the stack and answered 500. No endpoint takes anything nested more than a few levels.
const MAX_DEPTH = 32;

function clean(root) {
  const stack = [[root, 1]];
  while (stack.length) {
    const [value, depth] = stack.pop();
    if (!value || typeof value !== 'object') continue;
    if (depth > MAX_DEPTH) return false;
    if (Array.isArray(value)) {
      for (const v of value) stack.push([v, depth + 1]);
    } else {
      for (const key of Object.keys(value)) {
        if (key.startsWith('$') || key.includes('.')) delete value[key];
        else stack.push([value[key], depth + 1]);
      }
    }
  }
  return true;
}

export function sanitize(req, _res, next) {
  if (!clean(req.body) || !clean(req.params) || !clean(req.query)) {
    return next(new AppError(400, 'VALIDATION_ERROR', 'Request is nested too deeply'));
  }
  next();
}
