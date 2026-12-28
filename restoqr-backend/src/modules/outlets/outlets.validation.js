import { z } from 'zod';
import { objectId } from '../../utils/zod.js';
import { rangeQuery } from '../reports/reports.validation.js';

// The ids in these bodies are only a SELECTION: the service checks them against the caller's own group and answers 404 for anything else.
export const switchSchema = z.object({ restaurantId: objectId });
export const copyMenuSchema = z.object({ fromRestaurantId: objectId });

// The combined report takes exactly the same range as /reports/sales (Dhaka days, default today, at most 366 days).
export { rangeQuery };
