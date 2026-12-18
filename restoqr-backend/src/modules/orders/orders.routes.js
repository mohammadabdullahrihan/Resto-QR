import { Router } from 'express';
import * as service from './orders.service.js';
import { createOrder } from './createOrder.js';
import { staffOrderSchema, confirmOrderSchema, rejectOrderSchema, advanceStatusSchema, cancelOrderSchema, listOrdersQuery } from './orders.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { toStaffOrder, toKitchenOrder } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();
const floor = requireRole('owner', 'manager', 'waiter'); // people who verify and place orders
const anyStaff = requireRole('owner', 'manager', 'cashier', 'waiter', 'kitchen');
const view = (req, o) => (req.user.role === 'kitchen' ? toKitchenOrder(o) : toStaffOrder(o));

router.use(authenticate);

router.get(
  '/',
  anyStaff,
  validateQuery(listOrdersQuery),
  wrap(async (req, res) => {
    const q = req.validatedQuery;
    const rows = await service.listOrders(req.user, q);
    const items = rows.slice(0, q.limit);
    res.json({ items: items.map((o) => view(req, o)), nextCursor: rows.length > q.limit ? String(items[items.length - 1]._id) : null });
  }),
);

router.get(
  '/:id',
  anyStaff,
  validateParams(idParams),
  wrap(async (req, res) => {
    const order = await service.getOrder(req.validatedParams.id);
    // The kitchen only sees orders that have been confirmed for cooking.
    if (req.user.role === 'kitchen' && !['confirmed', 'preparing', 'ready'].includes(order.status)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
    return res.json({ order: view(req, order) });
  }),
);

// A waiter (or manager/owner) takes an order on behalf of a table: it is confirmed straight away.
router.post(
  '/',
  floor,
  validateBody(staffOrderSchema),
  wrap(async (req, res) => {
    const { order, replayed } = await createOrder({ source: 'waiter', actorId: req.user.id, ...req.body });
    res.status(replayed ? 200 : 201).json({ order: toStaffOrder(order) });
  }),
);

router.patch('/:id/confirm', floor, validateParams(idParams), validateBody(confirmOrderSchema), wrap(async (req, res) => res.json({ order: toStaffOrder(await service.confirmOrder(req, req.validatedParams.id, req.body)) })));
router.patch('/:id/reject', floor, validateParams(idParams), validateBody(rejectOrderSchema), wrap(async (req, res) => res.json({ order: toStaffOrder(await service.rejectOrder(req, req.validatedParams.id, req.body)) })));

// Kitchen steps and "served". Role per target status is enforced in the service.
router.patch(
  '/:id/status',
  anyStaff,
  validateParams(idParams),
  validateBody(advanceStatusSchema),
  wrap(async (req, res) => res.json({ order: view(req, await service.advanceStatus(req, req.validatedParams.id, req.body.status)) })),
);

router.patch('/:id/cancel', floor, validateParams(idParams), validateBody(cancelOrderSchema), wrap(async (req, res) => res.json({ order: toStaffOrder(await service.cancelOrder(req, req.validatedParams.id, req.body)) })));

export default router;
