import { Router } from 'express';
import { z } from 'zod';
import * as service from './sessions.service.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { toSessionSummary, toSessionBill } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();
const listQuery = z.object({ status: z.enum(['open', 'billing']).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) });

router.use(authenticate);

// Waiters may look (05 §3.1: tableSessions R); only cashier+ opens a bill.
router.get(
  '/',
  requireRole('owner', 'manager', 'cashier', 'waiter'),
  validateQuery(listQuery),
  wrap(async (req, res) => {
    const rows = await service.listSessions(req.validatedQuery);
    res.json({ items: rows.map(toSessionSummary) });
  }),
);

router.get(
  '/:id',
  requireRole('owner', 'manager', 'cashier', 'waiter'),
  validateParams(idParams),
  wrap(async (req, res) => res.json(toSessionBill(await service.getSession(req.validatedParams.id)))),
);

router.post(
  '/:id/bill',
  requireRole('owner', 'manager', 'cashier'),
  validateParams(idParams),
  wrap(async (req, res) => res.json(toSessionBill(await service.startBill(req.validatedParams.id)))),
);

const closeBody = z.object({ note: z.string().trim().max(200).optional() }).strict();

// Writes money off, so not the cashier: the owner or a manager (docs/01_PRD.md role matrix).
router.post(
  '/:id/close',
  requireRole('owner', 'manager'),
  validateParams(idParams),
  validateBody(closeBody),
  wrap(async (req, res) => res.json(await service.closeWithoutPayment(req, req.validatedParams.id, req.body))),
);

export default router;
