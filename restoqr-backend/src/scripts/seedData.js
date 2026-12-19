// What `npm run seed` puts in the database. Idempotent: running it twice changes nothing the
// second time, and it never overwrites what a person edited (it only fills in what is missing).
// Split from seed.js so tests can run it against the in-memory database.
import { User } from '../models/User.js';
import { Restaurant } from '../models/Restaurant.js';
import { Category } from '../models/Category.js';
import { MenuItem } from '../models/MenuItem.js';
import { Table } from '../models/Table.js';
import { hashSecret } from '../modules/auth/auth.service.js';
import { runUnscoped, runWithTenant } from '../utils/tenantContext.js';

export const DEMO_PASSWORD = 'demo-password-123';
export const DEMO_PINS = { waiter: '1111', kitchen: '2222' };
// Approval PINs (refunds): only used to confirm a decision at the counter, never to sign in.
export const DEMO_APPROVAL_PINS = { manager: '3333', owner: '4444' };

// Prices are integer paisa. Names are Bangla first, as the app is.
export const DEMO_MENU = [
  {
    nameBn: 'ভাত ও খিচুড়ি',
    nameEn: 'Rice & Khichuri',
    items: [
      { nameBn: 'ভুনা খিচুড়ি', nameEn: 'Bhuna Khichuri', price: 18000, prepTimeMin: 15, variants: [{ name: 'ছোট', priceDelta: -3000 }, { name: 'বড়', priceDelta: 5000 }] },
      { nameBn: 'সাদা ভাত', nameEn: 'Plain Rice', price: 3000, prepTimeMin: 5 },
      { nameBn: 'কাচ্চি বিরিয়ানি', nameEn: 'Kacchi Biryani', price: 35000, prepTimeMin: 20, tags: ['জনপ্রিয়'] },
    ],
  },
  {
    nameBn: 'ভর্তা ও ভাজি',
    nameEn: 'Bharta & Fry',
    items: [
      { nameBn: 'আলু ভর্তা', nameEn: 'Mashed Potato', price: 5000, prepTimeMin: 5 },
      { nameBn: 'ডিম ভাজি', nameEn: 'Fried Egg', price: 4000, prepTimeMin: 5 },
      { nameBn: 'ইলিশ ভাজা', nameEn: 'Fried Hilsa', price: 28000, prepTimeMin: 15 },
    ],
  },
  {
    nameBn: 'পানীয়',
    nameEn: 'Drinks',
    items: [
      { nameBn: 'বোরহানি', nameEn: 'Borhani', price: 6000, prepTimeMin: 2 },
      { nameBn: 'লাচ্ছি', nameEn: 'Lassi', price: 9000, prepTimeMin: 3 },
      { nameBn: 'পানি (৫০০ মি.লি.)', nameEn: 'Water 500 ml', price: 2000, prepTimeMin: 0 },
    ],
  },
];
export const DEMO_TABLE_COUNT = 6;

/** Create a user unless one matching `filter` exists. */
async function ensureUser(filter, doc) {
  return (await User.findOne(filter)) ?? User.create(doc);
}

/** Give an owner/manager an approval PIN if they do not have one yet (never replaces a PIN someone chose). */
async function ensureApprovalPin(user, pin) {
  if (user.pinHash !== undefined) return false;
  await User.updateOne({ _id: user._id }, { pinHash: await hashSecret(pin) });
  return true;
}

/** The platform super admin, from SEED_SUPERADMIN_* (skipped when not configured). */
export async function seedSuperAdmin({ email, password }) {
  if (!email || !password) return false;
  await runUnscoped(async () => {
    await ensureUser({ email }, { name: 'Super Admin', email, passwordHash: await hashSecret(password), role: 'superadmin' });
  });
  return true;
}

/** The demo restaurant "demo": one staff member per role, a Bangla menu, tables and approval PINs. */
export async function seedDemoRestaurant() {
  return runUnscoped(async () => {
    const restaurant =
      (await Restaurant.findOne({ slug: 'demo' })) ??
      (await Restaurant.create({ name: 'ডেমো রেস্টুরেন্ট', slug: 'demo', vatPercent: 5, serviceChargePercent: 5 }));

    await runWithTenant(restaurant._id, async () => {
      const staff = {};
      for (const role of ['owner', 'manager', 'cashier']) {
        staff[role] = await ensureUser(
          { email: `${role}@demo.test` },
          { name: `Demo ${role}`, email: `${role}@demo.test`, passwordHash: await hashSecret(DEMO_PASSWORD), role },
        );
      }
      for (const [role, pin] of Object.entries(DEMO_PINS)) {
        await ensureUser({ role, name: `Demo ${role}` }, { name: `Demo ${role}`, role, pinHash: await hashSecret(pin) });
      }
      for (const [role, pin] of Object.entries(DEMO_APPROVAL_PINS)) await ensureApprovalPin(await User.findById(staff[role]._id).select('+pinHash'), pin);

      for (const [i, group] of DEMO_MENU.entries()) {
        const category = (await Category.findOne({ nameBn: group.nameBn })) ?? (await Category.create({ nameBn: group.nameBn, nameEn: group.nameEn, sortOrder: i }));
        for (const [j, item] of group.items.entries()) {
          if (await MenuItem.exists({ categoryId: category._id, nameBn: item.nameBn })) continue;
          await MenuItem.create({ ...item, categoryId: category._id, sortOrder: j });
        }
      }
      for (let n = 1; n <= DEMO_TABLE_COUNT; n++) {
        const label = String(n);
        if (!(await Table.exists({ label }))) await Table.create({ label, capacity: n <= 4 ? 4 : 6 });
      }
    });
    return restaurant;
  });
}
