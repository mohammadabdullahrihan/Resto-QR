import { Router } from 'express';
import { authenticateTable, requireFreshTable } from '../../middleware/tableAuth.js';
import { publicOrderLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { publicOrderSchema } from '../orders/orders.validation.js';
import { createOrder } from '../orders/createOrder.js';
import { cancelByCustomer } from '../orders/orders.service.js';
import { Order } from '../../models/Order.js';
import { toCustomerOrder } from '../../models/dto.js';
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
    const { order, replayed } = await createOrder({ source: 'qr', tableId: req.table.id, ...req.body });
    res.status(replayed ? 200 : 201).json({ order: toCustomerOrder(order) });
  }),
);

router.get(
  '/:id',
  validateParams(idParams),
  wrap(async (req, res) => {
    // An order of another table (even of the same restaurant) is a 404, like any foreign record.
    const order = await Order.findOne({ _id: req.validatedParams.id, tableId: req.table.id });
    if (!order) throw notFound();
    res.json({ order: toCustomerOrder(order) });
  }),
);

router.post(
  '/:id/cancel',
  requireFreshTable,
  validateParams(idParams),
  wrap(async (req, res) => res.json({ order: toCustomerOrder(await cancelByCustomer(req.validatedParams.id, req.table.id)) })),
);

export default router;
