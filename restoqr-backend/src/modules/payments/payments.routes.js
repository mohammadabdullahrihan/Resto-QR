import { Router } from 'express';
import { createPayment } from './createPayment.js';
import { createPaymentSchema } from './payments.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { toPayment } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();

// Cash handling is cashier work; waiters and kitchen never take money (05 §3.1).
router.use(authenticate, requireRole('owner', 'manager', 'cashier'));

router.post(
  '/',
  validateBody(createPaymentSchema),
  wrap(async (req, res) => {
    const { payment, orders, session, replayed } = await createPayment(req.body, { id: req.user.id, ip: req.ip });
    res.status(replayed ? 200 : 201).json({ payment: toPayment(payment), orders: orders.map((o) => ({ id: String(o._id), status: o.status, paidAt: o.paidAt ?? null })), session });
  }),
);

export default router;
