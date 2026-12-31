import fs from 'node:fs';
import { SAMPLE, SAMPLE_STAFF, SAMPLE_TABLES, SAMPLE_MENU, SAMPLE_PASSWORD } from '../src/scripts/sampleData.js';
import { ROLES } from '../src/models/enums.js';

// The sample restaurant is hand-written data that `npm run seed:sample` loads through the real models.
// These checks catch a typo here before a developer hits it halfway through a 1-minute seed.
describe('sample restaurant data', () => {
  test('every person has a valid role and a way to sign in', () => {
    for (const s of SAMPLE_STAFF) {
      expect(ROLES).toContain(s.role);
      if (['waiter', 'kitchen'].includes(s.role)) expect(s.pin).toMatch(/^\d{4,6}$/);
      else expect(s.email).toMatch(/^[^@\s]+@padmapar\.test$/);
    }
    expect(SAMPLE_PASSWORD.length).toBeGreaterThanOrEqual(10);
  });

  test('PINs never collide (login PINs and approval PINs are checked together)', () => {
    const pins = SAMPLE_STAFF.flatMap((s) => [s.pin, s.approvalPin]).filter(Boolean);
    expect(new Set(pins).size).toBe(pins.length);
  });

  test('there is somebody for every screen, and approvers for refunds', () => {
    const roles = SAMPLE_STAFF.map((s) => s.role);
    for (const r of ['owner', 'manager', 'cashier', 'waiter', 'kitchen']) expect(roles).toContain(r);
    expect(SAMPLE_STAFF.find((s) => s.role === 'manager').approvalPin).toBeTruthy();
    expect(SAMPLE_STAFF.find((s) => s.role === 'owner').approvalPin).toBeTruthy();
  });

  test('table labels are unique', () => {
    const labels = SAMPLE_TABLES.map((t) => t.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toEqual(expect.arrayContaining(['1', '2', '4', '5', '7', '8', '9', '10', 'K1', 'K2'])); // the live orders need these
  });

  test('prices are whole paisa, variants never make a dish free or negative, and one dish is sold out', () => {
    const items = SAMPLE_MENU.flatMap((c) => c.items);
    expect(items.length).toBeGreaterThanOrEqual(30);
    for (const i of items) {
      expect(Number.isInteger(i.price) && i.price > 0).toBe(true);
      for (const v of i.variants ?? []) expect(i.price + v.priceDelta).toBeGreaterThan(0);
    }
    expect(items.some((i) => i.isAvailable === false)).toBe(true);
    expect(items.some((i) => i.isAvailable !== false && (i.popular ?? 1) > 0)).toBe(true);
    const names = items.map((i) => i.nameBn);
    expect(new Set(names).size).toBe(names.length);
  });

  test('VAT and service charge are sensible percentages', () => {
    expect(SAMPLE.vatPercent).toBeGreaterThanOrEqual(0);
    expect(SAMPLE.serviceChargePercent).toBeLessThanOrEqual(20);
  });
  test('every dish has a photo that ships with the web app (public/sample-dishes), so the live sample menu is never bare (D106)', () => {
    const dir = new URL('../../restoqr-frontend/public/sample-dishes/', import.meta.url);
    const map = JSON.parse(fs.readFileSync(new URL('map.json', dir), 'utf8'));
    for (const group of SAMPLE_MENU) {
      for (const item of group.items) {
        expect(map[item.nameEn]).toBeTruthy();
        expect(fs.existsSync(new URL(map[item.nameEn], dir))).toBe(true);
      }
    }
  });
});
