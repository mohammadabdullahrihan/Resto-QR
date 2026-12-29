import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { initSentry } from './config/sentry.js';
import { logger } from './utils/logger.js';
import { mount } from './utils/routeTable.js';
import { sanitize } from './middleware/sanitize.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import healthRoutes from './modules/health/health.routes.js';
import statusPageRoutes from './modules/health/statusPage.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import superRoutes from './modules/super/super.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import restaurantRoutes from './modules/restaurants/restaurants.routes.js';
import menuRoutes from './modules/menu/menu.routes.js';
import uploadsRoutes from './modules/uploads/uploads.routes.js';
import tablesRoutes from './modules/tables/tables.routes.js';
import publicRoutes from './modules/public/public.routes.js';
import ordersRoutes from './modules/orders/orders.routes.js';
import kitchenRoutes from './modules/kitchen/kitchen.routes.js';
import callsRoutes from './modules/calls/calls.routes.js';
import feedbackRoutes from './modules/feedback/feedback.routes.js';
import pushRoutes from './modules/push/push.routes.js';
import sessionsRoutes from './modules/sessions/sessions.routes.js';
import paymentsRoutes from './modules/payments/payments.routes.js';
import refundsRoutes from './modules/refunds/refunds.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';
import subscriptionRoutes from './modules/subscription/subscription.routes.js';
import outletsRoutes from './modules/outlets/outlets.routes.js';

export function createApp() {
  const app = express();

  // Behind Nginx / a PaaS proxy in staging and production: needed for correct client IPs.
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);

  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url.endsWith('/health') } }));
  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        // No Origin header = same-origin / curl / server-to-server: allow. Otherwise whitelist.
        if (!origin || env.CLIENT_ORIGINS.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitize);
  app.use('/api/v1', apiLimiter);

  mount(app, '/', statusPageRoutes);
  mount(app, '/api/v1/health', healthRoutes);
  mount(app, '/api/v1/auth', authRoutes);
  mount(app, '/api/v1/super', superRoutes);
  mount(app, '/api/v1/users', usersRoutes);
  mount(app, '/api/v1/restaurant', restaurantRoutes);
  mount(app, '/api/v1/menu', menuRoutes);
  mount(app, '/api/v1/uploads', uploadsRoutes);
  mount(app, '/api/v1/tables', tablesRoutes);
  mount(app, '/api/v1/public', publicRoutes);
  mount(app, '/api/v1/orders', ordersRoutes);
  mount(app, '/api/v1/kitchen', kitchenRoutes);
  mount(app, '/api/v1/calls', callsRoutes);
  mount(app, '/api/v1/feedback', feedbackRoutes);
  mount(app, '/api/v1/push', pushRoutes);
  mount(app, '/api/v1/sessions', sessionsRoutes);
  mount(app, '/api/v1/payments', paymentsRoutes);
  mount(app, '/api/v1/refunds', refundsRoutes);
  mount(app, '/api/v1/reports', reportsRoutes);
  mount(app, '/api/v1/audit', auditRoutes);
  mount(app, '/api/v1/subscription', subscriptionRoutes);
  mount(app, '/api/v1/outlets', outletsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

// Serverless hosts (Vercel) look for this file, load it and call its DEFAULT export for every request. It builds the app and
// connects to MongoDB once per function instance, then hands each request to Express. The normal long-running server
// (Render / Railway / VPS / `npm start`) is src/server.js and never uses this; it also starts Socket.IO and the background
// jobs, which a serverless function cannot hold, so on Vercel they are simply absent.
let ready;
export default function handler(req, res) {
  ready ??= (async () => {
    initSentry(); // no-op unless SENTRY_DSN is set
    await connectDb();
    return createApp();
  })().catch((err) => {
    ready = undefined; // the next request tries again
    throw err;
  });
  ready.then(
    (app) => app(req, res),
    (err) => {
      logger.error({ err: err.message }, 'serverless start failed');
      res.statusCode = 503;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' } }));
    },
  );
}
