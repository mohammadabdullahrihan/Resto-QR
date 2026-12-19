import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';
import { mount } from './utils/routeTable.js';
import { sanitize } from './middleware/sanitize.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import healthRoutes from './modules/health/health.routes.js';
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
import sessionsRoutes from './modules/sessions/sessions.routes.js';
import paymentsRoutes from './modules/payments/payments.routes.js';
import refundsRoutes from './modules/refunds/refunds.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import auditRoutes from './modules/audit/audit.routes.js';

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
  mount(app, '/api/v1/sessions', sessionsRoutes);
  mount(app, '/api/v1/payments', paymentsRoutes);
  mount(app, '/api/v1/refunds', refundsRoutes);
  mount(app, '/api/v1/reports', reportsRoutes);
  mount(app, '/api/v1/audit', auditRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
