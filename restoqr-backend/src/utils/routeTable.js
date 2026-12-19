import { z } from 'zod';

// Introspection of the Express route table, so docs/api.md and the "every route is documented and
// has an access rule" test are generated from the code itself and cannot drift from it.
// Middleware cooperates by carrying a small `meta` object (see middleware/auth.js, tableAuth.js,
// validate.js) and routers by being mounted through `mount()`, which remembers their path prefix.

/** Mount `child` at `prefix` on `parent` and remember the prefix (Express does not keep it). */
export function mount(parent, prefix, child) {
  child.mountPrefix = prefix;
  return parent.use(prefix, child);
}

const join = (a, b) => `${a}/${b}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
const isRouter = (handle) => Array.isArray(handle?.stack);

/** Merge what a middleware says about a route into the running state of its router. */
function absorb(state, meta) {
  if (!meta) return state;
  const next = { ...state };
  if (meta.auth) next.auth = meta.auth;
  if (meta.roles) next.roles = next.roles ? next.roles.filter((r) => meta.roles.includes(r)) : [...meta.roles]; // all checks must pass: intersect
  if (meta.limiter) next.limiters = [...(state.limiters ?? []), meta.limiter];
  if (meta.params) next.params = meta.params;
  if (meta.query) next.query = meta.query;
  if (meta.body) next.body = meta.body;
  return next;
}

/** Every route of an Express app: `{ method, path, auth, roles, params, query, body }`, sorted. */
export function listRoutes(app) {
  const out = [];
  const walk = (stack, prefix, inherited) => {
    let state = { ...inherited };
    for (const layer of stack) {
      if (layer.route) {
        let routeState = state;
        for (const l of layer.route.stack) routeState = absorb(routeState, l.handle.meta);
        for (const method of Object.keys(layer.route.methods)) {
          if (method === '_all') continue;
          out.push({
            method: method.toUpperCase(),
            path: join(prefix, layer.route.path),
            auth: routeState.auth ?? 'none',
            roles: routeState.roles ?? null,
            limiters: routeState.limiters ?? [],
            params: routeState.params ?? null,
            query: routeState.query ?? null,
            body: routeState.body ?? null,
          });
        }
      } else if (isRouter(layer.handle)) {
        // Request-shape middleware only describes the routes it sits in front of, not a whole sub-router.
        walk(layer.handle.stack, join(prefix, layer.handle.mountPrefix ?? ''), { auth: state.auth, roles: state.roles, limiters: state.limiters });
      } else {
        state = absorb(state, layer.handle?.meta);
      }
    }
  };
  walk((app.router ?? app._router).stack, '/', {});
  return out.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

const AUTH_LABEL = { none: 'public', staff: 'staff token', 'staff-limited': 'staff token (also limited sessions)', table: 'table token' };
export const authLabel = (auth) => AUTH_LABEL[auth] ?? auth;

/** A one-line description of a Zod schema's fields, e.g. `sessionId, method: cash|bkash, tendered?`. */
export function describeSchema(schema) {
  if (!schema) return '';
  let json;
  try {
    json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any', target: 'draft-7' });
  } catch {
    return '(see source)';
  }
  const props = json.properties ?? json.allOf?.find((p) => p.properties)?.properties ?? {};
  const required = new Set(json.required ?? []);
  const fields = Object.entries(props).map(([name, p]) => {
    const type = p.enum ? (p.enum.length > 6 ? `enum(${p.enum.length} values)` : p.enum.join('\\|')) : p.type === 'array' ? `${p.items?.type ?? 'any'}[]` : p.format === 'uuid' ? 'uuid' : (p.type ?? '');
    return `${name}${required.has(name) ? '' : '?'}${type ? `: ${type}` : ''}`;
  });
  return fields.join(', ');
}

/** The Markdown of docs/api.md for an app. Deterministic: same code, same text. */
export function buildApiDocs(app) {
  const routes = listRoutes(app);
  const groups = new Map();
  for (const r of routes) {
    const key = r.path.split('/')[3] ?? r.path; // /api/v1/<group>/…
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const lines = [
    '# RestoQR API reference',
    '',
    '> **Generated** from the Express route table by `npm run docs:api` (backend). Do not edit by hand: `tests/apiDocs.test.js` fails when this file and the code disagree.',
    '> Behaviour, status codes and response shapes are specified in `02_AppFlow.md` (§2.5 error codes, §3 state machines, §5 endpoints); this file is the complete list of routes and who may call them.',
    '',
    `${routes.length} routes. Base path \`/api/v1\`. Errors are always \`{ "error": { "code", "message", "details"? } }\`. "Who" lists the roles that pass the route's role check; tenant isolation applies to everything except the platform (\`superadmin\`) and public routes.`,
    '',
  ];
  for (const [group, rs] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    lines.push(`## ${group}`, '', '| Method | Path | Who | Request | Limits |', '|---|---|---|---|---|');
    for (const r of rs) {
      const who = r.roles ? r.roles.join(', ') : authLabel(r.auth);
      const req = [r.params && `params: ${describeSchema(r.params)}`, r.query && `query: ${describeSchema(r.query)}`, r.body && `body: ${describeSchema(r.body)}`].filter(Boolean).join('<br>');
      lines.push(`| ${r.method} | \`${r.path}\` | ${r.roles ? `${who} (${authLabel(r.auth)})` : who} | ${req || '—'} | ${r.limiters.join(', ') || '—'} |`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
