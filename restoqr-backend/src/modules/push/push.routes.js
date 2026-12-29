import { Router } from 'express';
import * as service from './push.service.js';
import { subscribeSchema, unsubscribeSchema } from './push.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { wrap } from '../../utils/http.js';

// Staff phones that want alerts (D96). Every restaurant role; the platform admin has no restaurant to alert.
const router = Router();
router.use(authenticate, requireRole('owner', 'manager', 'cashier', 'waiter', 'kitchen'));

// The public half of the VAPID key (it is public by design), or null when alerts are switched off on this server.
router.get('/config', wrap(async (_req, res) => res.json({ publicKey: service.publicKey() })));

router.post(
  '/subscribe',
  validateBody(subscribeSchema),
  wrap(async (req, res) => {
    await service.subscribe(req.user, req.body);
    res.status(201).json({ ok: true });
  }),
);

router.delete(
  '/subscribe',
  validateBody(unsubscribeSchema),
  wrap(async (req, res) => {
    await service.unsubscribe(req.user, req.body.endpoint);
    res.json({ ok: true });
  }),
);

export default router;
