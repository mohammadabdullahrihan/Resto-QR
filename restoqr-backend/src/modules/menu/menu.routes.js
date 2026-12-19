import { Router } from 'express';
import { mount } from '../../utils/routeTable.js';
import { authenticate } from '../../middleware/auth.js';
import categoriesRoutes from './categories.routes.js';
import itemsRoutes from './items.routes.js';

const router = Router();
router.use(authenticate);
mount(router, '/categories', categoriesRoutes);
mount(router, '/items', itemsRoutes);

export default router;
