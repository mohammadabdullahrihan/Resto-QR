export default {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.js'],
  setupFiles: ['<rootDir>/tests/setupEnv.js'],
  transform: {},
  testTimeout: 60000,
  // Coverage gates (docs/04_TRD.md §8.1): money-critical and security-critical code >= 90 %.
  // Run with `npm run test:coverage` (CI does). Add each new gated module here.
  coverageProvider: 'v8',
  collectCoverageFrom: ['src/utils/pricing.js', 'src/utils/money.js', 'src/utils/time.js', 'src/plugins/tenant.js', 'src/modules/orders/createOrder.js', 'src/modules/orders/orderPricing.js', 'src/utils/approval.js', 'src/modules/payments/createPayment.js', 'src/modules/refunds/refunds.service.js'],
  coverageThreshold: {
    './src/utils/pricing.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/utils/money.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/utils/time.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/plugins/tenant.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/modules/orders/createOrder.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/modules/orders/orderPricing.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/utils/approval.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/modules/payments/createPayment.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
    './src/modules/refunds/refunds.service.js': { lines: 90, branches: 90, functions: 90, statements: 90 },
  },
};
