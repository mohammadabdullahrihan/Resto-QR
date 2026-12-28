import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { Table } from '../src/models/Table.js';
import { SubscriptionPayment } from '../src/models/SubscriptionPayment.js';
import {
  toPublicUser,
  toPublicRestaurant,
  toTenantRestaurant,
  toStaffOrder,
  toTable,
  toTenantSubscriptionPayment,
  toSuperSubscriptionPayment,
  toSubscriptionOutlet,
  toSubscriptionPackage,
} from '../src/models/dto.js';

// Anything matching this must never appear in an API response, at any depth.
const FORBIDDEN_KEY = /hash|secret|token|totp|lock|failed|attempt|^password$|^pin$/i;
const keysDeep = (o, out = []) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (out.push(k), keysDeep(v, out));
  return out;
};

const fullUser = () =>
  new User({
    restaurantId: '64b7f0c2a1b2c3d4e5f60718',
    name: 'Rina',
    email: 'rina@demo.test',
    role: 'manager',
    passwordHash: '$2a$04$secret-password-hash',
    pinHash: '$2a$04$secret-pin-hash',
    failedLoginAttempts: 3,
    lockedUntil: new Date(),
    mustChangePassword: true,
  });

describe('toPublicUser', () => {
  test('exposes only the allowlisted fields', () => {
    const dto = toPublicUser(fullUser());
    expect(Object.keys(dto).sort()).toEqual(['avatarUrl', 'email', 'id', 'isActive', 'isGroupOwner', 'mustChangePassword', 'name', 'restaurantId', 'role']);
    expect(dto).toMatchObject({ name: 'Rina', role: 'manager', mustChangePassword: true, isActive: true });
    expect(typeof dto.id).toBe('string');
    expect(dto.restaurantId).toBe('64b7f0c2a1b2c3d4e5f60718');
  });

  test('never leaks secrets or lockout state, even through JSON', () => {
    const json = JSON.stringify(toPublicUser(fullUser()));
    expect(keysDeep(JSON.parse(json)).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
    expect(json).not.toMatch(/secret|\$2a\$/);
  });

  test('a field added to the document later is not exposed automatically', () => {
    const doc = fullUser().toObject();
    doc.totpSecret = 'JBSWY3DPEHPK3PXP';
    doc.somethingNew = 'x';
    const dto = toPublicUser(doc);
    expect(dto).not.toHaveProperty('totpSecret');
    expect(dto).not.toHaveProperty('somethingNew');
  });

  test('superadmin has restaurantId null; plain objects and defaults work', () => {
    expect(toPublicUser({ _id: 'abc', name: 'Root', role: 'superadmin' })).toEqual({
      id: 'abc',
      name: 'Root',
      email: null,
      role: 'superadmin',
      restaurantId: null,
      isActive: true,
      mustChangePassword: false,
      avatarUrl: null,
      isGroupOwner: false,
    });
  });
});

describe('restaurant DTOs', () => {
  const restaurant = () =>
    new Restaurant({
      name: 'ডেমো',
      slug: 'demo',
      phone: '01700000000',
      address: 'Dhaka',
      vatPercent: 5,
      serviceChargePercent: 10,
      logo: { publicId: 'restoqr/1/logo/a', url: 'https://res.cloudinary.com/x/a.png', width: 200, height: 200 },
      plan: 'qr_kitchen',
      subscriptionStatus: 'past_due',
      settings: { requireWaiterConfirm: false, ordersEnabled: true },
    });

  test('customer view contains no plan, billing, phone, address or staff-only settings', () => {
    const dto = toPublicRestaurant(restaurant());
    expect(Object.keys(dto).sort()).toEqual(['id', 'logo', 'name', 'ordersEnabled', 'serviceChargePercent', 'slug', 'vatPercent']);
    expect(dto.logo).toEqual({ publicId: 'restoqr/1/logo/a', url: 'https://res.cloudinary.com/x/a.png', width: 200, height: 200 });
    expect(JSON.stringify(dto)).not.toMatch(/past_due|qr_kitchen|01700000000|requireWaiterConfirm/);
  });

  test('staff view adds contact, settings and plan', () => {
    const dto = toTenantRestaurant(restaurant());
    expect(dto).toMatchObject({
      phone: '01700000000',
      address: 'Dhaka',
      timezone: 'Asia/Dhaka',
      plan: 'qr_kitchen',
      subscriptionStatus: 'past_due',
      settings: { requireWaiterConfirm: false, ordersEnabled: true },
    });
  });

  test('ordersEnabled=false is reported to customers; missing logo is null', () => {
    const r = new Restaurant({ name: 'x', slug: 'xyz', settings: { ordersEnabled: false } });
    const dto = toPublicRestaurant(r);
    expect(dto.ordersEnabled).toBe(false);
    expect(dto.logo).toBeNull();
  });
});

describe('toStaffOrder paymentId', () => {
  test('exposes the payment id as a plain string (and null when unpaid), never the whole payment', () => {
    const base = { _id: '64b000000000000000000001', items: [], status: 'paid', total: 100 };
    const paid = toStaffOrder({ ...base, paymentId: '64b000000000000000000002' });
    expect(paid.paymentId).toBe('64b000000000000000000002');
    expect(toStaffOrder(base).paymentId).toBeNull();
  });
});

describe('toTable', () => {
  test('never carries the call-cooldown clock, with or without the QR fields', () => {
    const t = new Table({ restaurantId: '64b7f0c2a1b2c3d4e5f60718', label: '5', lastCallAt: { waiter: new Date(), bill: new Date() } });
    for (const out of [toTable(t), toTable(t, { includeQr: true })]) {
      expect(keysDeep(out)).not.toContain('lastCallAt');
      expect(JSON.stringify(out)).not.toMatch(/lastCall/);
    }
  });
});

describe('subscription payment covers (D76)', () => {
  const payer = '64b7f0c2a1b2c3d4e5f60718';
  const leaky = { _id: '64b7f0c2a1b2c3d4e5f60719', name: 'Gulshan', slug: 'gulshan', phone: '01700000000', groupId: '64b7f0c2a1b2c3d4e5f60718', passwordHash: 'leak', settings: { x: 1 } };
  const payment = () =>
    new SubscriptionPayment({ restaurantId: payer, method: 'bkash', trxId: 'COVERS0001', senderNumber: '01712345678', expectedPaisa: 399_800, submittedBy: payer, coversRestaurantIds: [leaky._id] });

  test('the owner list carries only {id, name}; the super list adds the slug; nothing else of the restaurant leaves', () => {
    const owner = toTenantSubscriptionPayment(payment(), [leaky]);
    const sup = toSuperSubscriptionPayment(payment(), leaky, [leaky]);
    expect(owner.covers).toEqual([{ id: leaky._id, name: 'Gulshan' }]);
    expect(sup.covers).toEqual([{ id: leaky._id, name: 'Gulshan', slug: 'gulshan' }]);
    for (const dto of [owner, sup]) {
      expect(JSON.stringify(dto)).not.toMatch(/leak|01700000000|groupId|settings/);
      expect(keysDeep(dto).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
      expect(dto).not.toHaveProperty('coversRestaurantIds');
      expect(dto).not.toHaveProperty('periods');
    }
  });

  test('without a lookup the list is empty, never the raw ids', () => {
    expect(toTenantSubscriptionPayment(payment()).covers).toEqual([]);
    expect(toSuperSubscriptionPayment(payment(), null).covers).toEqual([]);
  });

  test('the subscription page outlet row and package are allowlists', () => {
    const row = toSubscriptionOutlet({ ...leaky, subscriptionStatus: 'past_due', paidUntil: null, plan: 'qr_full' }, leaky._id);
    expect(row).toEqual({ id: leaky._id, name: 'Gulshan', slug: 'gulshan', subscriptionStatus: 'past_due', paidUntil: null, current: true });
    expect(toSubscriptionOutlet(leaky, payer).current).toBe(false);
    expect(toSubscriptionPackage({ discountPercent: 10, count: 4, totalPaisa: 1, plainTotalPaisa: 2, secret: 'leak' })).toEqual({ discountPercent: 10, count: 4, totalPaisa: 1, plainTotalPaisa: 2 });
    expect(toSubscriptionPackage(null)).toBeNull();
  });
});
