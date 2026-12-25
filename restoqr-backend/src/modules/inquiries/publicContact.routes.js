import { Router } from 'express';
import { contactLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { wrap } from '../../utils/http.js';
import { contactSchema } from './inquiries.validation.js';
import { submitInquiry } from './inquiries.service.js';

const router = Router();

// Public, no token (the contact form on the website). It never echoes the input back and the body is never logged.
router.post(
  '/',
  contactLimiter,
  validateBody(contactSchema),
  wrap(async (req, res) => {
    await submitInquiry(req.body);
    res.status(201).json({ received: true });
  }),
);

export default router;
