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

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
