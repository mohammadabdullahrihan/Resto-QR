import { Router } from 'express';
import * as service from './refunds.service.js';
import { createRefundSchema, decideRefundSchema, listRefundsQuery } from './refunds.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { approvalLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { toRefund, toApprover } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();

// The cashier asks and submits the approver's PIN; the approver need not be logged in (05 §3.1).
router.use(authenticate, requireRole('owner', 'manager', 'cashier'));
const actorOf = (req) => ({ id: req.user.id, ip: req.ip });

// The dropdown behind "ম্যানেজার পিন": a cashier cannot list users (owner/manager only), so this is the one
// narrow view of who can approve: id, name, role. Declared before the :id routes.
router.get('/approvers', wrap(async (_req, res) => res.json({ items: (await service.listApprovers()).map(toApprover) })));

router.post('/', validateBody(createRefundSchema), wrap(async (req, res) => res.status(201).json({ refund: toRefund(await service.requestRefund(actorOf(req), req.body)) })));

router.get(
  '/',
  validateQuery(listRefundsQuery),
  wrap(async (req, res) => {
    const q = req.validatedQuery;
    const rows = await service.listRefunds(q);
    const items = rows.slice(0, q.limit);
    res.json({ items: items.map(toRefund), nextCursor: rows.length > q.limit ? String(items[items.length - 1]._id) : null });
  }),
);

for (const [path, decision] of [['approve', 'approved'], ['deny', 'denied']]) {
  router.patch(
    `/:id/${path}`,
    approvalLimiter,
    validateParams(idParams),
    validateBody(decideRefundSchema),
    wrap(async (req, res) => res.json({ refund: toRefund(await service.decideRefund(actorOf(req), req.validatedParams.id, decision, req.body)) })),
  );
}

export default router;
