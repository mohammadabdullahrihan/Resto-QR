import { Router } from 'express';
import { authenticate } from '../../middleware/auth.js';
import categoriesRoutes from './categories.routes.js';
import itemsRoutes from './items.routes.js';

const router = Router();
router.use(authenticate);
router.use('/categories', categoriesRoutes);
router.use('/items', itemsRoutes);

export default router;
