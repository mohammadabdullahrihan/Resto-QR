// Environment for `npm run perf`, set BEFORE any src/ module is imported (src/config/env.js validates it at import).
// Same as tests/setupEnv.js, plus RATE_LIMIT_OFF so the per-IP limiters do not throttle one load generator
// (every virtual customer here shares 127.0.0.1). NODE_ENV=test also silences pino. ACCOUNT_CACHE_TTL_MS is left at
// its default (15 s) on purpose: that is what production does.
process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_OFF = '1';
process.env.JOBS_ENABLED = 'false';
process.env.JWT_ACCESS_SECRET = 'perf-access-secret-perf-access-secret-0123456';
process.env.JWT_REFRESH_SECRET = 'perf-refresh-secret-perf-refresh-secret-01234';
process.env.JWT_TABLE_SECRET = 'perf-table-secret-perf-table-secret-012345678';
process.env.BCRYPT_COST = '4'; // only affects password hashing at login/seed time, which is not measured
process.env.MONGOMS_VERSION = process.env.MONGOMS_VERSION || '7.0.14';
process.env.TOTP_ENCRYPTION_KEY = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
