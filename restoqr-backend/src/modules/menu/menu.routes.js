import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import categoriesRoutes from './categories.routes.js';

const router = Router();
router.use(authenticate);
router.use('/categories', categoriesRoutes);

export default router;
