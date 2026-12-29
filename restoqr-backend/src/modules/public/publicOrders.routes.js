import { Router } from 'express';
import { authenticateTable, requireFreshTable } from '../../middleware/tableAuth.js';
import { publicOrderLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { publicOrderSchema } from '../orders/orders.validation.js';
import { createOrder } from '../orders/createOrder.js';
import { cancelByCustomer } from '../orders/orders.service.js';
import { giveFeedback } from '../feedback/feedback.service.js';
import { giveFeedbackSchema } from '../feedback/feedback.validation.js';
import { Order } from '../../models/Order.js';
import { toCustomerOrder, toGuestFeedback } from '../../models/dto.js';
import { idParams } from '../../utils/zod.js';
import { notFound } from '../../utils/errors.js';
import { wrap } from '../../utils/http.js';

// Everything here is the customer's own table only: the table comes from the verified table token.
const router = Router();
router.use(authenticateTable);

router.post(
  '/',
  requireFreshTable,
  publicOrderLimiter,
  validateBody(publicOrderSchema),
  wrap(async (req, res) => {
    const { order, replayed } = await createOrder({ source: 'qr', tableId: req.table.id, guestEpoch: req.table.ge, guestParty: req.table.pid, ...req.body });
    res.status(replayed ? 200 : 201).json({ order: toCustomerOrder(order) });
  }),
);

// An order of another table (even of the same restaurant) is a 404, like any foreign record. Within the table,
// only the caller's own party: orders placed since the token was issued (`ge`) and, for a token whose party has
// since paid, only up to that close (`epoch`). The next party never sees the previous one's order, nor the reverse.
// A takeaway guest is a party of one: their own orders (`guestParty`), whatever the time (D98).
const ownOrders = (table) => (table.takeaway ? { guestParty: table.pid } : { placedAt: partyWindow(table) });

const partyWindow = (table) => {
  const placedAt = { $gte: new Date(table.ge) };
  if (table.stale) placedAt.$lte = new Date(table.epoch);
  return placedAt;
};

router.get(
  '/:id',
  validateParams(idParams),
  wrap(async (req, res) => {
    const order = await Order.findOne({ _id: req.validatedParams.id, tableId: req.table.id, ...ownOrders(req.table) });
    if (!order) throw notFound();
    res.json({ order: toCustomerOrder(order) });
  }),
);

// A rating is allowed after the party has paid (a stale token still reaches its own orders), so no requireFreshTable here.
router.post(
  '/:id/feedback',
  publicOrderLimiter,
  validateParams(idParams),
  validateBody(giveFeedbackSchema),
  wrap(async (req, res) => {
    const { feedback, replayed } = await giveFeedback({ orderId: req.validatedParams.id, tableId: req.table.id, ...ownOrders(req.table) }, req.body);
    res.status(replayed ? 200 : 201).json({ feedback: toGuestFeedback(feedback) });
  }),
);

router.post(
  '/:id/cancel',
  requireFreshTable,
  validateParams(idParams),
  wrap(async (req, res) => res.json({ order: toCustomerOrder(await cancelByCustomer(req.validatedParams.id, req.table.id, req.table.takeaway ? { guestParty: req.table.pid } : {})) })),
);

export default router;
