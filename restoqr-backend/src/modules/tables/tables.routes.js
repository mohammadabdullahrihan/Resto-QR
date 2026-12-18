import { Router } from 'express';
import * as service from './tables.service.js';
import { createTableSchema, updateTableSchema, listTablesQuery } from './tables.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { idParams } from '../../utils/zod.js';
import { toTable } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();
const editors = requireRole('owner', 'manager');
const readers = requireRole('owner', 'manager', 'cashier', 'waiter', 'kitchen');
const view = (req, t) => toTable(t, { includeQr: ['owner', 'manager'].includes(req.user.role) });

router.use(authenticate);

router.get('/', readers, validateQuery(listTablesQuery), wrap(async (req, res) => res.json({ items: (await service.listTables(req.validatedQuery)).map((t) => view(req, t)) })));
router.get('/:id', readers, validateParams(idParams), wrap(async (req, res) => res.json({ table: view(req, await service.getTable(req.validatedParams.id)) })));
router.post('/', editors, validateBody(createTableSchema), wrap(async (req, res) => res.status(201).json({ table: view(req, await service.createTable(req, req.body)) })));

router.patch(
  '/:id',
  editors,
  validateParams(idParams),
  validateBody(updateTableSchema),
  wrap(async (req, res) => res.json({ table: view(req, await service.updateTable(req, req.validatedParams.id, req.body)) })),
);

router.post('/:id/rotate-qr', editors, validateParams(idParams), wrap(async (req, res) => res.json({ table: view(req, await service.rotateQr(req, req.validatedParams.id)) })));

router.delete(
  '/:id',
  editors,
  validateParams(idParams),
  wrap(async (req, res) => {
    const { kept } = await service.deleteTable(req, req.validatedParams.id);
    // Tables that have history are deactivated instead of removed.
    return kept ? res.json({ deactivated: true }) : res.status(204).end();
  }),
);

export default router;
