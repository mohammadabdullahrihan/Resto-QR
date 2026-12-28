import { Router } from 'express';
import { chatStartLimiter, chatIpLimiter, chatTokenLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import { wrap } from '../../utils/http.js';
import { chatStartSchema, chatMessageSchema } from './chat.validation.js';
import { startChat, answerQuestion } from './chat.service.js';
import { verifyChatToken } from './chatToken.js';

const router = Router();

// Public, no account (the website's chat, D79). Neither route echoes the visitor's input and no body is ever logged.
router.post(
  '/start',
  chatStartLimiter,
  validateBody(chatStartSchema),
  wrap(async (req, res) => {
    const { chatToken } = await startChat(req.body);
    res.status(201).json({ chatToken });
  }),
);

// The token is checked before the per-chat limiter so it can key on the lead; the per-address limiter runs first so forged tokens are bounded too.
const requireChatToken = (req, _res, next) => {
  try {
    req.chat = verifyChatToken(req.body.chatToken);
    next();
  } catch (e) {
    next(e);
  }
};

router.post(
  '/message',
  chatIpLimiter,
  validateBody(chatMessageSchema),
  requireChatToken,
  chatTokenLimiter,
  wrap(async (req, res) => {
    const { message, history, lang } = req.body;
    res.json(await answerQuestion({ message, history, lang }));
  }),
);

export default router;
