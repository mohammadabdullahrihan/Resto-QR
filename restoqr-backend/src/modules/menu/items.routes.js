import { Router } from 'express';
import * as service from './items.service.js';
import { createItemSchema, updateItemSchema, availabilitySchema, listItemsQuery } from './items.validation.js';
import { requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { toMenuItem } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

// Mounted under /menu/items; the parent router has already authenticated the request.
const router = Router();
const editors = requireRole('owner', 'manager');
// The kitchen is the first to know a dish has run out, so it may flip the sold-out switch (and only that switch).
const availabilityEditors = requireRole('owner', 'manager', 'kitchen');
const readers = requireRole('owner', 'manager', 'cashier', 'waiter', 'kitchen');

router.get('/', readers, validateQuery(listItemsQuery), wrap(async (req, res) => res.json({ items: (await service.listItems(req.validatedQuery)).map(toMenuItem) })));
router.get('/:id', readers, validateParams(idParams), wrap(async (req, res) => res.json({ item: toMenuItem(await service.getItem(req.validatedParams.id)) })));
router.post('/', editors, validateBody(createItemSchema), wrap(async (req, res) => res.status(201).json({ item: toMenuItem(await service.createItem(req, req.body)) })));

router.patch(
  '/:id/availability',
  availabilityEditors,
  validateParams(idParams),
  validateBody(availabilitySchema),
  wrap(async (req, res) => res.json({ item: toMenuItem(await service.setAvailability(req, req.validatedParams.id, req.body.isAvailable)) })),
);

router.patch(
  '/:id',
  editors,
  validateParams(idParams),
  validateBody(updateItemSchema),
  wrap(async (req, res) => res.json({ item: toMenuItem(await service.updateItem(req, req.validatedParams.id, req.body)) })),
);

router.delete(
  '/:id',
  editors,
  validateParams(idParams),
  wrap(async (req, res) => {
    const { soft } = await service.deleteItem(req, req.validatedParams.id);
    // 200 {hidden:true} when the item is kept because orders reference it, 204 when it is gone.
    return soft ? res.json({ hidden: true }) : res.status(204).end();
  }),
);

export default router;
