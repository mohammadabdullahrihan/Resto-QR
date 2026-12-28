import { Router } from 'express';
import { Restaurant } from '../../models/Restaurant.js';
import { User } from '../../models/User.js';
import { Table } from '../../models/Table.js';
import { MenuItem } from '../../models/MenuItem.js';
import { Category } from '../../models/Category.js';
import { TableSession } from '../../models/TableSession.js';
import { Refund } from '../../models/Refund.js';
import { toAuditEntry, toCategory, toMenuItem, toRefund, toStaffUser, toSuperRestaurant, toTable } from '../../models/dto.js';
import { validateParams, validateQuery } from '../../middleware/validate.js';
import { runWithTenant } from '../../utils/tenantContext.js';
import { notFound } from '../../utils/errors.js';
import { idParams } from '../../utils/zod.js';
import { dhakaDate } from '../../utils/time.js';
import { wrap } from '../../utils/http.js';
import { listCategories } from '../menu/categories.service.js';
import { listItems } from '../menu/items.service.js';
import { listItemsQuery } from '../menu/items.validation.js';
import { listTables } from '../tables/tables.service.js';
import { listTablesQuery } from '../tables/tables.validation.js';
import { listUsers } from '../users/users.service.js';
import { listUsersQuery } from '../users/users.validation.js';
import { listRefunds } from '../refunds/refunds.service.js';
import { listRefundsQuery } from '../refunds/refunds.validation.js';
import { salesReport, topItems } from '../reports/reports.service.js';
import { rangeQuery, topItemsQuery } from '../reports/reports.validation.js';
import { listAudit } from '../audit/audit.service.js';
import { listAuditQuery } from '../audit/audit.validation.js';

// "Look inside one restaurant" for the platform operator (D59). Mounted under /super, so the superadmin check of that router
// already covers every route here. Read only by construction: GET handlers and nothing else. Each request runs inside the
// chosen restaurant's own tenant context (the id comes from the URL, but only a verified superadmin gets here, and the
// restaurant must exist), so the same services the owner's screens use answer with that restaurant's rows and no one else's.
// Never returned: QR tokens, PIN or password hashes, any secret. Tables go out without their QR (the owner prints those).

const router = Router({ mergeParams: true });

router.use(
  validateParams(idParams),
  wrap(async (req, _res, next) => {
    const restaurant = await Restaurant.findById(req.validatedParams.id);
    if (!restaurant) throw notFound();
    req.viewedRestaurant = restaurant;
    runWithTenant(restaurant._id, () => next());
  }),
);

/** The restaurant and the headline numbers of today: what the owner sees first. */
router.get(
  '/overview',
  wrap(async (req, res) => {
    const today = dhakaDate();
    const [sales, staff, tables, items, categories, openTables, pendingRefunds] = await Promise.all([
      salesReport({ from: today, to: today }),
      User.countDocuments({ role: { $ne: 'superadmin' }, isActive: true }),
      Table.countDocuments({ isActive: true }),
      MenuItem.countDocuments({ isActive: true }),
      Category.countDocuments({ isActive: true }),
      TableSession.countDocuments({ isOpen: true }),
      Refund.countDocuments({ status: 'requested' }),
    ]);
    res.json({
      restaurant: toSuperRestaurant(req.viewedRestaurant),
      counts: { staff, tables, items, categories, openTables, pendingRefunds },
      today: { date: today, orders: sales.orders, payments: sales.payments, gross: sales.gross, refunds: sales.refunds, net: sales.net },
    });
  }),
);

router.get(
  '/menu',
  validateQuery(listItemsQuery),
  wrap(async (req, res) => {
    const [categories, items] = await Promise.all([listCategories(), listItems(req.validatedQuery)]);
    res.json({ categories: categories.map(toCategory), items: items.map(toMenuItem) });
  }),
);

router.get(
  '/tables',
  validateQuery(listTablesQuery),
  wrap(async (req, res) => res.json({ items: (await listTables(req.validatedQuery)).map((t) => toTable(t)) })),
);

router.get(
  '/staff',
  validateQuery(listUsersQuery),
  wrap(async (req, res) => {
    const { items, nextCursor } = await listUsers(req.validatedQuery);
    res.json({ items: items.map(toStaffUser), nextCursor });
  }),
);

router.get(
  '/refunds',
  validateQuery(listRefundsQuery),
  wrap(async (req, res) => {
    const q = req.validatedQuery;
    const rows = await listRefunds(q);
    const items = rows.slice(0, q.limit);
    res.json({ items: items.map(toRefund), nextCursor: rows.length > q.limit ? String(items[items.length - 1]._id) : null });
  }),
);

router.get('/reports/sales', validateQuery(rangeQuery), wrap(async (req, res) => res.json(await salesReport(req.validatedQuery))));
router.get('/reports/top-items', validateQuery(topItemsQuery), wrap(async (req, res) => res.json(await topItems(req.validatedQuery))));

router.get(
  '/audit',
  validateQuery(listAuditQuery),
  wrap(async (req, res) => {
    const { rows, actors, context, nextCursor } = await listAudit(req.validatedQuery);
    res.json({ items: rows.map((r) => toAuditEntry(r, actors.get(String(r.actorId)), context.get(String(r._id)))), nextCursor });
  }),
);

export default router;
