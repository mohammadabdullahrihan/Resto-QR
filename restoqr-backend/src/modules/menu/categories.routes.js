import { Router } from 'express';
import * as service from './categories.service.js';
import { createCategorySchema, updateCategorySchema, reorderCategoriesSchema } from './categories.validation.js';
import { requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { toCategory } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

// Mounted under /menu/categories; the parent router has already authenticated the request.
const router = Router();
const editors = requireRole('owner', 'manager');
const readers = requireRole('owner', 'manager', 'cashier', 'waiter', 'kitchen');

router.get('/', readers, wrap(async (_req, res) => res.json({ items: (await service.listCategories()).map(toCategory) })));

// Declared before '/:id' so "order" is never read as an id.
router.put(
  '/order',
  editors,
  validateBody(reorderCategoriesSchema),
  wrap(async (req, res) => res.json({ items: (await service.reorderCategories(req, req.body.ids)).map(toCategory) })),
);

router.post('/', editors, validateBody(createCategorySchema), wrap(async (req, res) => res.status(201).json({ category: toCategory(await service.createCategory(req, req.body)) })));

router.patch(
  '/:id',
  editors,
  validateParams(idParams),
  validateBody(updateCategorySchema),
  wrap(async (req, res) => res.json({ category: toCategory(await service.updateCategory(req, req.validatedParams.id, req.body)) })),
);

router.delete(
  '/:id',
  editors,
  validateParams(idParams),
  wrap(async (req, res) => {
    await service.deleteCategory(req, req.validatedParams.id);
    res.status(204).end();
  }),
);

export default router;
