import { Router } from 'express';
import mongoose from '../../config/mongoose.js';

const router = Router();

router.get('/', (_req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({ status: dbUp ? 'ok' : 'degraded', db: dbUp ? 'up' : 'down' });
});

export default router;
