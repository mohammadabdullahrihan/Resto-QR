import { dhakaDate } from './time.js';

// D85: a restaurant on the free plan takes at most this many orders in a Dhaka calendar month. Menu items, tables and staff are not limited,
// and a paid plan has no limit. Rejected and cancelled orders do not count: they never became a sale. The same number is written in the
// pricing page and the terms, so change them together.
export const FREE_PLAN_MONTHLY_ORDERS = 300;

/** First day of the Dhaka month that contains `date`, as 'YYYY-MM-DD' (orders carry their Dhaka day in `orderDate`). */
export const monthStartOf = (date = new Date()) => `${dhakaDate(date).slice(0, 7)}-01`;
