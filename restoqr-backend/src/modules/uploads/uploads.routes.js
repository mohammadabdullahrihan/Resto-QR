import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { isCloudinaryConfigured, signUpload, uploadFolder } from '../../config/cloudinary.js';
import { unavailable } from '../../utils/errors.js';
import { uploadSignLimiter } from '../../middleware/rateLimit.js';

const router = Router();

// Only `kind` is accepted from the client. The folder always comes from the verified token.
const signSchema = z.object({ kind: z.enum(['menu', 'logo']) }).strict();

router.post('/sign', authenticate, requireRole('owner', 'manager'), uploadSignLimiter, validateBody(signSchema), (req, res, next) => {
  if (!isCloudinaryConfigured()) return next(unavailable('Image uploads are not configured', 'UPLOADS_NOT_CONFIGURED'));
  // Logos are owner-only (the settings API enforces the same rule on save).
  if (req.body.kind === 'logo' && req.user.role !== 'owner') {
    return res.status(403).json({ error: { code: 'ROLE_FORBIDDEN', message: 'Insufficient role' } });
  }
  return res.json(signUpload(uploadFolder(req.user.restaurantId, req.body.kind)));
});

export default router;
