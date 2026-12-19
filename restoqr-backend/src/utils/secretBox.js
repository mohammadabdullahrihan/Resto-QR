import crypto from 'node:crypto';
import { env } from '../config/env.js';

// AES-256-GCM for secrets we must be able to read back (TOTP seeds). Format: v1.<iv>.<tag>.<ciphertext>,
// all base64url. GCM authenticates, so a tampered or wrong-key value fails loudly instead of decoding to junk.
const keyBuffer = () => {
  if (!env.TOTP_ENCRYPTION_KEY) throw new Error('TOTP_ENCRYPTION_KEY is not configured');
  return Buffer.from(env.TOTP_ENCRYPTION_KEY, 'hex');
};

export const isSecretBoxConfigured = () => Boolean(env.TOTP_ENCRYPTION_KEY);

export function seal(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuffer(), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (Buffer.isBuffer(p) ? p.toString('base64url') : p)).join('.');
}

export function open(sealed) {
  const [v, iv, tag, data] = String(sealed).split('.');
  if (v !== 'v1' || !iv || !tag || !data) throw new Error('unsupported secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuffer(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
