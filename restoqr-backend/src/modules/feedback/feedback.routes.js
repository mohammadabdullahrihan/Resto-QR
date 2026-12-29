import { Router } from 'express';
import * as service from './feedback.service.js';
import { listFeedbackQuery } from './feedback.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateQuery } from '../../middleware/validate.js';
import { toFeedback } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

// Guests' ratings, for the owner and manager only (D94). Mounted under /feedback.
const router = Router();
router.use(authenticate, requireRole('owner', 'manager'));

// Declared before any `/:id` route so "summary" is never read as an id.
router.get('/summary', wrap(async (_req, res) => res.json({ summary: await service.summary() })));

router.get(
  '/',
  validateQuery(listFeedbackQuery),
  wrap(async (req, res) => {
    const q = req.validatedQuery;
    const rows = await service.listFeedback(q);
    const items = rows.slice(0, q.limit);
    res.json({ items: items.map(toFeedback), nextCursor: rows.length > q.limit ? String(items[items.length - 1]._id) : null });
  }),
);

export default router;
