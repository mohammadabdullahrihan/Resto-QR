import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import * as service from './public.service.js';
import { publicEntryLimiter } from '../../middleware/rateLimit.js';
import { validateParams } from '../../middleware/validate.js';
import { mount } from '../../utils/routeTable.js';
import { wrap } from '../../utils/http.js';
import publicOrdersRoutes from './publicOrders.routes.js';
import publicCallsRoutes from './publicCalls.routes.js';
import publicContactRoutes from '../inquiries/publicContact.routes.js';
import publicOfferRoutes from '../offers/publicOffer.routes.js';
import publicChatRoutes from './publicChat.routes.js';

const router = Router();

const entryParams = z.object({
  slug: z.string().trim().min(1).max(60),
  qrToken: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
});

/**
 * QR entry. Returns the public restaurant, the table, the active menu and a 4-hour table session
 * token. `ETag` covers the content only; a conditional request is answered 304 only when the caller
 * already holds a valid session for this table (otherwise it needs the fresh token in the body).
 */
router.get(
  '/r/:slug/t/:qrToken',
  publicEntryLimiter,
  validateParams(entryParams),
  wrap(async (req, res) => {
    const { slug, qrToken } = req.validatedParams;
    const { table, body } = await service.buildEntry(slug, qrToken);

    res.set('Cache-Control', 'private, max-age=0, must-revalidate');
    res.set('ETag', `W/"${crypto.createHash('sha1').update(JSON.stringify(body)).digest('base64url')}"`);

    if (service.hasValidSession(req.headers.authorization, table)) return res.json({ ...body, sessionToken: null });
    delete req.headers['if-none-match']; // a new session needs a body
    return res.json({ ...body, sessionToken: service.issueSession(table) });
  }),
);

mount(router, '/orders', publicOrdersRoutes);
mount(router, '/calls', publicCallsRoutes);
mount(router, '/contact', publicContactRoutes);
mount(router, '/offer', publicOfferRoutes);
mount(router, '/chat', publicChatRoutes);

export default router;
