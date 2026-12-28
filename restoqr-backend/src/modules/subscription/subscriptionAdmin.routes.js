import { Router } from 'express';
import * as service from './subscription.service.js';
import { listPaymentsQuery, rejectPaymentSchema } from './subscription.validation.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { toSuperSubscriptionPayment } from '../../models/dto.js';
import { idParams } from '../../utils/zod.js';
import { wrap } from '../../utils/http.js';

// The platform operator's side (D67): the queue of submitted TrxIDs and the decision. Mounted under /super (super.routes.js), whose router-level
// authenticate + requireRole('superadmin') covers every route here and runs the request unscoped (cross-tenant by design).
const router = Router();

const view = ({ payment, restaurant, covers }) => toSuperSubscriptionPayment(payment, restaurant, covers);

router.get(
  '/',
  validateQuery(listPaymentsQuery),
  wrap(async (req, res) => {
    const { items, nextCursor, counts } = await service.listPayments(req.validatedQuery);
    res.json({ items: items.map(view), nextCursor, counts });
  }),
);

router.post(
  '/:id/confirm',
  validateParams(idParams),
  wrap(async (req, res) => {
    res.json({ payment: view(await service.confirmPayment({ id: req.user.id }, req.validatedParams.id, req.ip)) });
  }),
);

router.post(
  '/:id/reject',
  validateParams(idParams),
  validateBody(rejectPaymentSchema),
  wrap(async (req, res) => {
    res.json({ payment: view(await service.rejectPayment({ id: req.user.id }, req.validatedParams.id, req.body.reason, req.ip)) });
  }),
);

export default router;
