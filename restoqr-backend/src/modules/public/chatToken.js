import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { unauthorized } from '../../utils/errors.js';

// The site chat's token (D79): `<payload>.<signature>`, payload = base64url JSON { inquiryId, exp } (exp in seconds), signature = HMAC-SHA256.
// It binds a browser tab to the lead that tab created and nothing else: it grants no account and reads no data. It is not stored.
// The signing key is derived from the access-token secret with a fixed label, so it needs no new setting and an access/refresh/table token
// (different secrets) can never be taken for a chat token, nor the other way round.

export const CHAT_TOKEN_TTL_MS = 2 * 60 * 60_000;

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const key = () => crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update('restoqr:site-chat:v1').digest();
const sign = (payloadB64) => crypto.createHmac('sha256', key()).update(payloadB64).digest();
const invalid = () => unauthorized('This chat session is no longer valid, please start again', 'TOKEN_INVALID');

/** A token for the lead `inquiryId` (a string id), valid for two hours from `now`. */
export function issueChatToken(inquiryId, now = Date.now()) {
  const payload = b64(JSON.stringify({ inquiryId: String(inquiryId), exp: Math.floor((now + CHAT_TOKEN_TTL_MS) / 1000) }));
  return `${payload}.${b64(sign(payload))}`;
}

/** What a bot that filled the trap field gets: the same shape as a real token, signed with nothing, so the first question is refused. */
export const decoyChatToken = () => `${b64(crypto.randomBytes(40))}.${b64(crypto.randomBytes(32))}`;

/** `{ inquiryId }` for a genuine, unexpired token; otherwise 401 TOKEN_INVALID (one answer for every reason, so nothing is revealed). */
export function verifyChatToken(token, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 400) throw invalid();
  const parts = token.split('.');
  if (parts.length !== 2) throw invalid();
  const [payload, sig] = parts;
  let given;
  try {
    given = Buffer.from(sig, 'base64url');
  } catch {
    throw invalid();
  }
  const expected = sign(payload);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw invalid();
  let claims;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw invalid();
  }
  if (!claims || typeof claims.exp !== 'number' || claims.exp * 1000 <= now) throw invalid();
  if (typeof claims.inquiryId !== 'string' || !/^[0-9a-f]{24}$/.test(claims.inquiryId)) throw invalid();
  return { inquiryId: claims.inquiryId };
}
