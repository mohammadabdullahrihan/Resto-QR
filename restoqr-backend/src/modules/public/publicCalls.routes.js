import { Router } from 'express';
import { z } from 'zod';
import { authenticateTable, requireFreshTable } from '../../middleware/tableAuth.js';
import { validateBody } from '../../middleware/validate.js';
import { placeCall } from '../calls/calls.service.js';
import { CALL_TYPES } from '../../models/enums.js';
import { wrap } from '../../utils/http.js';
import { notFound } from '../../utils/errors.js';

const router = Router();
router.use(authenticateTable);

const callSchema = z.object({ type: z.enum(CALL_TYPES) }).strict();

// The table comes from the token; the customer only chooses the kind of call.
router.post(
  '/',
  requireFreshTable,
  validateBody(callSchema),
  wrap(async (req, res) => {
    if (req.table.takeaway) throw notFound(); // nobody to call to the counter's link (D98)
    const { call } = await placeCall(req.table.id, req.body.type);
    res.status(201).json({ call: { id: String(call._id), type: call.type, at: call.createdAt } });
  }),
);

export default router;
