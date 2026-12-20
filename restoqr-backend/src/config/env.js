import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/restoqr'),
  CLIENT_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
  // Customer table-session tokens use their own secret so an access/refresh token can never be
  // replayed as a table token (and vice versa).
  JWT_TABLE_SECRET: z.string().min(32, 'JWT_TABLE_SECRET must be at least 32 chars'),
  TABLE_TOKEN_TTL: z.string().default('4h'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  // A just-rotated refresh token may be retried this long (lost response / dropped connection)
  // without it counting as theft. Reuse after the window revokes the whole token family.
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().default(10),
  // How long an authenticated request may rely on a cached "user and restaurant are still active"
  // check. Suspending a restaurant / deactivating a user clears the cache immediately.
  ACCOUNT_CACHE_TTL_MS: z.coerce.number().default(15000),
  BCRYPT_COST: z.coerce.number().default(12),
  // Background jobs (idle-session closer, orphan-image cleanup). Safe to leave on with several instances.
  JOBS_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  // Unsigned-preset name configured in Cloudinary (jpg/png/webp, ≤ 5 MB, max 1600 px). Optional.
  CLOUDINARY_UPLOAD_PRESET: z.string().optional(),
  // 64 hex chars (32 bytes). Encrypts the superadmin's TOTP seed at rest: `openssl rand -hex 32`.
  TOTP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, 'TOTP_ENCRYPTION_KEY must be 64 hex characters').optional(),
  // Superadmin must have 2FA before doing anything. Defaults on in production, off elsewhere.
  SUPERADMIN_2FA_REQUIRED: z.enum(['true', 'false']).optional(),
  // Error reporting (04 §3). Unset = Sentry is a no-op. The release tag comes from the deploy (git sha / version).
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_RELEASE: z.string().max(200).optional(),
  SEED_SUPERADMIN_EMAIL: z.string().email().optional(),
  SEED_SUPERADMIN_PASSWORD: z.string().min(10).optional(),
});

// Blank values in .env (e.g. `CLOUDINARY_API_KEY=`) mean "unset".
const source = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
const parsed = schema.safeParse(source);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  SUPERADMIN_2FA_REQUIRED: (parsed.data.SUPERADMIN_2FA_REQUIRED ?? (parsed.data.NODE_ENV === 'production' ? 'true' : 'false')) === 'true',
};
if (env.SUPERADMIN_2FA_REQUIRED && !env.TOTP_ENCRYPTION_KEY) {
  console.error('Invalid environment configuration:\n  TOTP_ENCRYPTION_KEY: required when SUPERADMIN_2FA_REQUIRED is on (generate with `openssl rand -hex 32`)');
  process.exit(1);
}
// Without an upload preset a signed upload has no format or size limit (and could be raw or video). Production refuses to start
// with Cloudinary configured but no preset; create one in Cloudinary (jpg/png/webp, max file size, max dimensions) and set its name.
if (env.NODE_ENV === 'production' && env.CLOUDINARY_CLOUD_NAME && !env.CLOUDINARY_UPLOAD_PRESET) {
  console.error('Invalid environment configuration:\n  CLOUDINARY_UPLOAD_PRESET: required in production when Cloudinary is configured (it limits upload formats and size)');
  process.exit(1);
}
export const isProd = env.NODE_ENV === 'production';
