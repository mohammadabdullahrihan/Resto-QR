import { z } from 'zod';
import { clean, phone } from '../inquiries/inquiries.validation.js';

// Site chat (D79). Same name and phone rules as the contact form (one definition each, imported).
export const chatStartSchema = z
  .object({
    name: z.preprocess(clean, z.string().trim().min(2).max(80)),
    phone,
    lang: z.enum(['bn', 'en']).default('bn'),
    website: z.string().max(200).optional(), // honeypot: real visitors never see or fill it
  })
  .strict();

// A turn older than the last six is dropped by the service, and a long turn is cut to 600 characters (a model answer of ~120 Bangla words can pass
// 600), so a client that sends a little too much still gets an answer instead of a 400. The array itself is bounded.
const turn = z
  .object({
    role: z.enum(['user', 'assistant']),
    text: z.preprocess((v) => (typeof v === 'string' ? clean(v).slice(0, 600) : v), z.string()),
  })
  .strict();

export const chatMessageSchema = z
  .object({
    chatToken: z.string().min(10).max(400),
    message: z.preprocess(clean, z.string().trim().min(2).max(500)),
    history: z.array(turn).max(20).optional(),
    lang: z.enum(['bn', 'en']).default('bn'),
  })
  .strict();
