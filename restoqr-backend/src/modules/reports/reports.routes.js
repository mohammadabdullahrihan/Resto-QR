import { Router } from 'express';
import * as service from './reports.service.js';
import { rangeQuery, topItemsQuery } from './reports.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateQuery } from '../../middleware/validate.js';
import { wrap } from '../../utils/http.js';

const router = Router();

// Reports are for manager and owner only (01 §roles matrix); cashiers see the open tables, not the books.
router.use(authenticate, requireRole('owner', 'manager'));

router.get('/sales', validateQuery(rangeQuery), wrap(async (req, res) => res.json(await service.salesReport(req.validatedQuery))));
router.get('/top-items', validateQuery(topItemsQuery), wrap(async (req, res) => res.json(await service.topItems(req.validatedQuery))));

export default router;
