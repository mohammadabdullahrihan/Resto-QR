process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret-0123';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret-01';
process.env.JWT_TABLE_SECRET = 'test-table-secret-test-table-secret-0123456';
process.env.BCRYPT_COST = '4';
process.env.ACCOUNT_CACHE_TTL_MS = '0'; // tests change DB state directly; never serve a stale account check
// Newer mongod builds need a newer macOS system libc++; 7.0 runs on macOS 11+ and Linux CI alike.
process.env.MONGOMS_VERSION = process.env.MONGOMS_VERSION || '7.0.14';
