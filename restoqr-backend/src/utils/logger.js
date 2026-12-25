import pino from 'pino';

const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

export const logger = pino({
  level: isTest ? 'silent' : process.env.LOG_LEVEL || 'info',
  // Never log credentials or tokens.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      // Vercel adds these to every request it forwards; the OIDC token is a signed JWT that is valid for hours.
      'req.headers["x-vercel-oidc-token"]',
      'req.headers["x-vercel-proxy-signature"]',
      'res.headers["set-cookie"]',
      '*.password',
      '*.pin',
      '*.passwordHash',
      '*.pinHash',
    ],
    censor: '[redacted]',
  },
  transport: isProd || isTest ? undefined : { target: 'pino-pretty', options: { colorize: true } },
});
