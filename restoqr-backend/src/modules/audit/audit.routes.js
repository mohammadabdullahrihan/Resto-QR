import { Router } from 'express';
import * as service from './audit.service.js';
import { listAuditQuery } from './audit.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateQuery } from '../../middleware/validate.js';
import { toAuditEntry } from '../../models/dto.js';
import { wrap } from '../../utils/http.js';

const router = Router();

// The trail of who changed what is for manager and owner only (05 §3.1).
router.use(authenticate, requireRole('owner', 'manager'));

router.get(
  '/',
  validateQuery(listAuditQuery),
  wrap(async (req, res) => {
    const { rows, actors, context, nextCursor } = await service.listAudit(req.validatedQuery);
    res.json({ items: rows.map((r) => toAuditEntry(r, actors.get(String(r.actorId)), context.get(String(r._id)))), nextCursor });
  }),
);

export default router;
