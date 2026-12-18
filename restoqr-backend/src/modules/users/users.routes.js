import { Router } from 'express';
import * as service from './users.service.js';
import { createUserSchema, updateUserSchema, resetPinSchema, listUsersQuery } from './users.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { toStaffUser } from '../../models/dto.js';

const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const owner = requireRole('owner');

router.use(authenticate);

// Owner and manager may look; only the owner changes anything.
router.get(
  '/',
  requireRole('owner', 'manager'),
  validateQuery(listUsersQuery),
  wrap(async (req, res) => {
    const { items, nextCursor } = await service.listUsers(req.validatedQuery);
    res.json({ items: items.map(toStaffUser), nextCursor });
  }),
);

router.get(
  '/:id',
  requireRole('owner', 'manager'),
  validateParams(idParams),
  wrap(async (req, res) => res.json({ user: toStaffUser(await service.getUser(req.validatedParams.id)) })),
);

router.post(
  '/',
  owner,
  validateBody(createUserSchema),
  wrap(async (req, res) => {
    const { user, temporaryPassword } = await service.createUser(req, req.body);
    // The temporary password (email roles only) is shown once, here.
    res.status(201).json({ user: toStaffUser(user), ...(temporaryPassword && { temporaryPassword }) });
  }),
);

router.patch(
  '/:id',
  owner,
  validateParams(idParams),
  validateBody(updateUserSchema),
  wrap(async (req, res) => res.json({ user: toStaffUser(await service.updateUser(req, req.validatedParams.id, req.body)) })),
);

router.post(
  '/:id/reset-pin',
  owner,
  validateParams(idParams),
  validateBody(resetPinSchema),
  wrap(async (req, res) => res.json({ user: toStaffUser(await service.resetPin(req, req.validatedParams.id, req.body.pin)) })),
);

for (const [path, active] of [['deactivate', false], ['reactivate', true]]) {
  router.post(
    `/:id/${path}`,
    owner,
    validateParams(idParams),
    wrap(async (req, res) => res.json({ user: toStaffUser(await service.setActive(req, req.validatedParams.id, active)) })),
  );
}

export default router;
