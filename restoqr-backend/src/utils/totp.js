import crypto from 'node:crypto';

// RFC 6238 time-based one-time passwords (HMAC-SHA1, 30 s step, 6 digits): what Google Authenticator,
// Authy and 1Password all speak. Written on node:crypto so no new dependency is needed (04 §1).
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_SECONDS = 30;
export const DIGITS = 6;

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = String(text).replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('invalid base32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 160 random bits, the size RFC 4226 recommends. */
export const generateSecret = () => base32Encode(crypto.randomBytes(20));

export const stepOf = (nowMs) => Math.floor(nowMs / 1000 / STEP_SECONDS);

function hotp(key, counter, digits = DIGITS) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = mac[mac.length - 1] & 15;
  const bin = ((mac[offset] & 127) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export const generate = (secretBase32, nowMs = Date.now(), digits = DIGITS) => hotp(base32Decode(secretBase32), stepOf(nowMs), digits);

const sameText = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Returns the matching time step (so the caller can refuse a replay of the same code) or null.
 * `window` allows that many steps of clock drift either way; `afterStep` rejects anything not newer
 * than the last accepted step, so a code that was already used (or an older one) never works twice.
 */
export function verify(secretBase32, code, { nowMs = Date.now(), window = 1, afterStep = -1 } = {}) {
  if (!/^\d{6}$/.test(String(code))) return null;
  const key = base32Decode(secretBase32);
  const current = stepOf(nowMs);
  let matched = null;
  for (let s = current - window; s <= current + window; s += 1) {
    // No early exit: every candidate is compared, so timing does not reveal which step matched.
    if (s > afterStep && sameText(hotp(key, s), String(code))) matched = s;
  }
  return matched;
}

export const otpauthUri = ({ secret, account, issuer = 'RestoQR' }) =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
