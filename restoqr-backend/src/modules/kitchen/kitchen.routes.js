import { Router } from 'express';
import { z } from 'zod';
import * as service from './kitchen.service.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { objectId } from '../../utils/zod.js';
import { toKitchenOrder } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();
const kitchen = requireRole('kitchen', 'manager', 'owner');

const listQuery = z.object({
  status: z
    .string()
    .transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.enum(['confirmed', 'preparing', 'ready'])).min(1).max(3))
    .optional(),
  cursor: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
const itemParams = z.object({ id: objectId, itemId: objectId });
const itemBody = z.object({ status: z.enum(['preparing', 'ready']) }).strict();

router.use(authenticate, kitchen);

router.get(
  '/orders',
  validateQuery(listQuery),
  wrap(async (req, res) => {
    const { items, labels, nextCursor } = await service.listKitchenOrders(req.validatedQuery);
    res.json({ items: items.map((o) => toKitchenOrder(o, labels.get(String(o.tableId)) ?? null)), nextCursor });
  }),
);

router.patch(
  '/orders/:id/items/:itemId',
  validateParams(itemParams),
  validateBody(itemBody),
  wrap(async (req, res) => {
    const { id, itemId } = req.validatedParams;
    res.json({ order: toKitchenOrder(await service.setItemStatus(req, id, itemId, req.body.status)) });
  }),
);

export default router;
