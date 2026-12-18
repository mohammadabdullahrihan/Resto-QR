import { Router } from 'express';
import { z } from 'zod';
import * as service from './calls.service.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { CALL_STATUSES } from '../../models/enums.js';
import { toCall } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();
const floor = requireRole('owner', 'manager', 'waiter', 'cashier'); // cashier sees "bill please"
const listQuery = z.object({ status: z.enum(CALL_STATUSES).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) });

router.use(authenticate, floor);

router.get(
  '/',
  validateQuery(listQuery),
  wrap(async (req, res) => {
    const { calls, labels } = await service.listCalls(req.validatedQuery);
    res.json({ items: calls.map((c) => toCall(c, labels.get(String(c.tableId)))) });
  }),
);

router.patch(
  '/:id/handle',
  validateParams(idParams),
  wrap(async (req, res) => {
    const { call, label } = await service.handleCall(req, req.validatedParams.id);
    res.json({ call: toCall(call, label) });
  }),
);

export default router;
