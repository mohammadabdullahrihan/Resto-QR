// NoSQL-injection guard. Strips Mongo operator keys ("$gt", "$where") and dotted keys from
// body, params and query IN PLACE. (express-mongo-sanitize reassigns req.query, which is
// read-only in Express 5, so it cannot be used.)
function clean(value) {
  if (Array.isArray(value)) {
    value.forEach(clean);
  } else if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (key.startsWith('$') || key.includes('.')) delete value[key];
      else clean(value[key]);
    }
  }
}

export function sanitize(req, _res, next) {
  clean(req.body);
  clean(req.params);
  clean(req.query);
  next();
}
