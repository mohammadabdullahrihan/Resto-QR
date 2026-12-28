import { Router } from 'express';
import { mount } from '../../utils/routeTable.js';
import restaurantView from './restaurantView.routes.js';
import subscriptionAdmin from '../subscription/subscriptionAdmin.routes.js';
import * as service from './super.service.js';
import { createRestaurantSchema, createOutletSchema, deleteRestaurantSchema, idleQuery } from './super.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams, pageQuery } from '../../utils/zod.js';
import { toSuperRestaurant, toSuperRestaurantDetail, toIdleRestaurant, toPublicUser, toInquiry, toSuperOffer } from '../../models/dto.js';
import * as offers from '../offers/offers.service.js';
import { offerSchema } from '../offers/offers.validation.js';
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

// Free restaurants nobody has used for a while (D86), for the platform owner to look at and delete by hand. Declared before '/restaurants/:id'.
router.get(
  '/restaurants/idle',
  validateQuery(idleQuery),
  wrap(async (req, res) => {
    const rows = await service.listIdleRestaurants(req.validatedQuery);
    res.json({ days: req.validatedQuery.days, items: rows.map(toIdleRestaurant) });
  }),
);

router.get(
  '/restaurants/:id',
  validateParams(idParams),
  wrap(async (req, res) => {
    const { restaurant, counts } = await service.getRestaurantWithCounts(req.validatedParams.id);
    res.json({ restaurant: toSuperRestaurantDetail(restaurant, await service.getOutletSiblings(restaurant)), counts });
  }),
);

// Add an outlet to this restaurant's owner (D71): a new restaurant in the same group. The owner then switches into it.
router.post(
  '/restaurants/:id/outlets',
  validateParams(idParams),
  validateBody(createOutletSchema),
  wrap(async (req, res) => {
    const outlet = await service.createOutlet(req.user, req.validatedParams.id, req.body, req.ip);
    res.status(201).json({ restaurant: toSuperRestaurantDetail(outlet, await service.getOutletSiblings(outlet)) });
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

// Delete a restaurant that never paid, with all of its data (D82): the body must carry its code. A paid or grouped one is 409 NOT_DELETABLE.
router.delete(
  '/restaurants/:id',
  validateParams(idParams),
  validateBody(deleteRestaurantSchema),
  wrap(async (req, res) => {
    const deleted = await service.deleteRestaurant(req.user, req.validatedParams.id, req.body.confirmSlug, req.ip);
    res.json({ deleted: true, counts: deleted });
  }),
);

// Look inside one restaurant, read only (D59): overview, menu, tables, staff, refunds, reports, audit log.
mount(router, '/restaurants/:id/view', restaurantView);

// Manual subscription payments (D67): the queue of submitted TrxIDs, confirm and reject.
mount(router, '/subscription-payments', subscriptionAdmin);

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

// The website's time-limited offer (D63): superadmin switches it on with a regular price, an offer price and a fixed end, and off again.
router.get(
  '/offer',
  wrap(async (_req, res) => {
    const offer = await offers.getOffer();
    res.json({ offer: offer ? toSuperOffer(offer) : null });
  }),
);

router.put(
  '/offer',
  validateBody(offerSchema),
  wrap(async (req, res) => {
    res.json({ offer: toSuperOffer(await offers.setOffer(req.user, req.body, req.ip)) });
  }),
);

router.delete(
  '/offer',
  wrap(async (req, res) => {
    res.json({ offer: toSuperOffer(await offers.endOffer(req.user, req.ip)) });
  }),
);

export default router;
