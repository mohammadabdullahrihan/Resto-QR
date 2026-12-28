import { Router } from 'express';
import { publicEntryLimiter } from '../../middleware/rateLimit.js';
import { wrap } from '../../utils/http.js';
import { toPublicOffer } from '../../models/dto.js';
import { getRunningOffer } from './offers.service.js';

const router = Router();

// Public, no token (the website's offer bar and price card). `serverNow` lets the browser count down against the server's clock, not its own.
router.get(
  '/',
  publicEntryLimiter,
  wrap(async (_req, res) => {
    const now = new Date();
    const offer = await getRunningOffer(now);
    res.set('Cache-Control', 'public, max-age=30');
    res.json({ offer: offer ? toPublicOffer(offer) : null, serverNow: now.toISOString() });
  }),
);

export default router;
