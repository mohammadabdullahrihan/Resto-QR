process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-test-access-secret-0123';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-test-refresh-secret-01';
process.env.JWT_TABLE_SECRET = 'test-table-secret-test-table-secret-0123456';
process.env.BCRYPT_COST = '4';
process.env.ACCOUNT_CACHE_TTL_MS = '0'; // tests change DB state directly; never serve a stale account check
// Newer mongod builds need a newer macOS system libc++; 7.0 runs on macOS 11+ and Linux CI alike.
process.env.MONGOMS_VERSION = process.env.MONGOMS_VERSION || '7.0.14';

// Fake Cloudinary credentials: signing is a pure local computation; destroy() is mocked in tests.
process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
process.env.CLOUDINARY_API_KEY = '123456789012345';
process.env.CLOUDINARY_API_SECRET = 'test-api-secret-never-leaves-the-server';
process.env.CLOUDINARY_UPLOAD_PRESET = 'restoqr_signed';

// A fixed 32-byte key so 2FA can be exercised; enforcement itself is switched on per test.
process.env.TOTP_ENCRYPTION_KEY = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
