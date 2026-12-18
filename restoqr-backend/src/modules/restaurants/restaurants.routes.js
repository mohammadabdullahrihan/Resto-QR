import { Router } from 'express';
import * as service from './restaurants.service.js';
import { updateRestaurantSchema } from './restaurants.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { toTenantRestaurant } from '../../models/dto.js';

const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Superadmin has no restaurant of their own: they use /super/restaurants.
router.use(authenticate, requireRole('owner', 'manager', 'cashier', 'waiter', 'kitchen'));

router.get('/', wrap(async (req, res) => res.json({ restaurant: toTenantRestaurant(await service.getOwn(req.user.restaurantId)) })));

router.patch(
  '/',
  requireRole('owner'),
  validateBody(updateRestaurantSchema),
  wrap(async (req, res) => res.json({ restaurant: toTenantRestaurant(await service.updateOwn(req, req.body)) })),
);

export default router;
