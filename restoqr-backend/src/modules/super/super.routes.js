import { Router } from 'express';
import { mount } from '../../utils/routeTable.js';
import restaurantView from './restaurantView.routes.js';
import * as service from './super.service.js';
import { createRestaurantSchema } from './super.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams, pageQuery } from '../../utils/zod.js';
import { toSuperRestaurant, toPublicUser, toInquiry } from '../../models/dto.js';
import * as inquiries from '../inquiries/inquiries.service.js';
import { inquiriesQuery, inquiryStatusSchema } from '../inquiries/inquiries.validation.js';

const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Platform operator only (cross-tenant). authenticate() runs these unscoped for superadmin.
router.use(authenticate, requireRole('superadmin'));

router.post(
  '/restaurants',
  validateBody(createRestaurantSchema),
  wrap(async (req, res) => {
    const { restaurant, owner, temporaryPassword } = await service.createRestaurant(req.user, req.body, req.ip);
    // The temporary password is only ever returned here, once.
    res.status(201).json({ restaurant: toSuperRestaurant(restaurant), owner: toPublicUser(owner), temporaryPassword });
  }),
);

router.get(
  '/restaurants',
  validateQuery(pageQuery),
  wrap(async (req, res) => {
    const { items, nextCursor } = await service.listRestaurants(req.validatedQuery);
    res.json({ items: items.map(toSuperRestaurant), nextCursor });
  }),
);

router.get(
  '/restaurants/:id',
  validateParams(idParams),
  wrap(async (req, res) => {
    const { restaurant, counts } = await service.getRestaurantWithCounts(req.validatedParams.id);
    res.json({ restaurant: toSuperRestaurant(restaurant), counts });
  }),
);

for (const [path, suspended] of [['suspend', true], ['unsuspend', false]]) {
  router.patch(
    `/restaurants/:id/${path}`,
    validateParams(idParams),
    wrap(async (req, res) => {
      const restaurant = await service.setSuspended(req.user, req.validatedParams.id, suspended, req.ip);
      res.json({ restaurant: toSuperRestaurant(restaurant) });
    }),
  );
}

// Look inside one restaurant, read only (D59): overview, menu, tables, staff, refunds, reports, audit log.
mount(router, '/restaurants/:id/view', restaurantView);

// The contact-form inbox (D43): platform data, superadmin only (the router-level requireRole above covers every route here).
router.get(
  '/inquiries',
  validateQuery(inquiriesQuery),
  wrap(async (req, res) => {
    const { items, nextCursor, counts } = await inquiries.listInquiries(req.validatedQuery);
    res.json({ items: items.map(toInquiry), nextCursor, counts });
  }),
);

router.patch(
  '/inquiries/:id',
  validateParams(idParams),
  validateBody(inquiryStatusSchema),
  wrap(async (req, res) => {
    const inquiry = await inquiries.setInquiryStatus(req.validatedParams.id, req.body.status);
    res.json({ inquiry: toInquiry(inquiry) });
  }),
);

export default router;
