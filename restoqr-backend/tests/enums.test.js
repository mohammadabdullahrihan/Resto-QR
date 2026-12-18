import * as enums from '../src/models/enums.js';
import { startDb, stopDb, clearDb } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

describe('shared enums', () => {
  test.each(Object.entries(enums))('%s is a frozen, non-empty list without duplicates', (_name, values) => {
    expect(Array.isArray(values)).toBe(true);
    expect(Object.isFrozen(values)).toBe(true);
    expect(values.length).toBeGreaterThan(0);
    expect(new Set(values).size).toBe(values.length);
    expect(values.every((v) => typeof v === 'string' && v.length > 0)).toBe(true);
  });

  test('sub-lists are consistent with ROLES', () => {
    for (const r of [...enums.PIN_LOGIN_ROLES, ...enums.APPROVER_ROLES]) expect(enums.ROLES).toContain(r);
    // approvers can never PIN-log-in (docs/01 §9 Δ5)
    expect(enums.PIN_LOGIN_ROLES.filter((r) => enums.APPROVER_ROLES.includes(r))).toEqual([]);
  });

  test('cancel reasons are the owner-approved set', () => {
    expect(enums.CANCEL_REASONS).toEqual(['customer_request', 'kitchen_issue', 'out_of_stock', 'duplicate', 'other']);
  });

  test('every order status in the state machine is declared', () => {
    expect(enums.ORDER_STATUSES).toEqual(['placed', 'confirmed', 'preparing', 'ready', 'served', 'paid', 'rejected', 'cancelled']);
  });
});

describe('models enforce the shared enums', () => {
  beforeAll(startDb);
  afterAll(stopDb);
  beforeEach(clearDb);

  test('AuditLog rejects an action outside the closed set', async () => {
    await expect(runUnscoped(() => AuditLog.create({ action: 'made.up.action' }))).rejects.toThrow(/not a valid enum value/);
    await expect(runUnscoped(() => AuditLog.create({ action: 'refund.approve' }))).resolves.toBeTruthy();
  });

  test('User rejects an unknown role', async () => {
    await expect(runUnscoped(() => User.create({ name: 'x', role: 'god' }))).rejects.toThrow(/not a valid enum value/);
  });

  test('Restaurant rejects an unknown plan / subscription status', async () => {
    await expect(runUnscoped(() => Restaurant.create({ name: 'a', slug: 'a-1', plan: 'platinum' }))).rejects.toThrow();
    await expect(runUnscoped(() => Restaurant.create({ name: 'a', slug: 'a-2', subscriptionStatus: 'gone' }))).rejects.toThrow();
  });
});
