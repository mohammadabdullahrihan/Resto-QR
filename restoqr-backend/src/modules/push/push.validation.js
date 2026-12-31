import { z } from 'zod';
import { isPushEndpoint } from './push.service.js';

const endpoint = z.string().max(600).refine(isPushEndpoint, 'not a browser push address');
const b64url = (max) => z.string().min(8).max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/);

// A browser's `PushSubscription.toJSON()` also carries `expirationTime` (null in practice); it is accepted and never stored.
export const subscribeSchema = z.object({ endpoint, expirationTime: z.number().nullable().optional(), keys: z.object({ p256dh: b64url(200), auth: b64url(100) }).strict() }).strict();
export const unsubscribeSchema = z.object({ endpoint: z.string().max(600) }).strict();
