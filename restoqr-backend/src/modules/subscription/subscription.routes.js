import { Router } from 'express';
import * as service from './subscription.service.js';
import { submitPaymentSchema } from './subscription.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { toTenantSubscriptionPayment, toSubscriptionOutlet, toSubscriptionPackage } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

// The restaurant owner's side of the monthly fee (D67). Owner only: the tenant comes from the token. Rate limit: the global API limiter,
// plus the one-pending-payment rule and the unique TrxID, which bound what a single account can do.
const router = Router();

router.use(authenticate, requireRole('owner'));

// The payments with the locations they cover (one restaurant lookup for the whole list).
const present = async (payments) => {
  const covers = await service.coversOf(payments);
  return payments.map((p) => toTenantSubscriptionPayment(p, covers.get(String(p._id))));
};

router.get(
  '/',
  wrap(async (req, res) => {
    const s = await service.getOwnSubscription({ id: req.user.id });
    res.json({
      ...s,
      outlets: s.outlets.map((o) => toSubscriptionOutlet(o, req.user.restaurantId)),
      package: toSubscriptionPackage(s.package),
      payments: await present(s.payments),
    });
  }),
);

router.post(
  '/payments',
  validateBody(submitPaymentSchema),
  wrap(async (req, res) => {
    const payment = await service.submitPayment({ id: req.user.id, ip: req.ip }, req.body);
    res.status(201).json({ payment: (await present([payment]))[0] });
  }),
);

export default router;
