import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { Counter, nextOrderNo, nextSeq } from '../src/models/Counter.js';
import { TableSession, openOrAttachSession } from '../src/models/TableSession.js';
import { Table } from '../src/models/Table.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(async () => {
  await startDb();
  await Promise.all([Counter.init(), TableSession.init()]); // make sure the unique indexes exist before racing
});
afterAll(stopDb);
beforeEach(clearDb);

async function two() {
  const a = await makeRestaurant('alpha');
  const b = await makeRestaurant('beta');
  const ta = await runWithTenant(a.restaurant._id, () => Table.create({ label: '1' }));
  const tb = await runWithTenant(b.restaurant._id, () => Table.create({ label: '1' }));
  return { a: a.restaurant._id, b: b.restaurant._id, ta, tb };
}

describe('order numbers', () => {
  test('50 parallel callers get 50 unique, consecutive numbers', async () => {
    const { a } = await two();
    const nums = await runWithTenant(a, () => Promise.all(Array.from({ length: 50 }, () => nextOrderNo('2026-12-19'))));
    expect(new Set(nums).size).toBe(50);
    expect([...nums].sort((x, y) => x - y)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });

  test('the very first concurrent callers (upsert race) never crash or repeat a number', async () => {
    const { a } = await two();
    for (let round = 0; round < 5; round++) {
      const day = `2026-12-${String(10 + round).padStart(2, '0')}`;
      const nums = await runWithTenant(a, () => Promise.all(Array.from({ length: 12 }, () => nextOrderNo(day))));
      expect([...nums].sort((x, y) => x - y)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    }
  });

  test('numbers restart each Dhaka day and are independent per restaurant', async () => {
    const { a, b } = await two();
    const inA = (day) => runWithTenant(a, () => nextOrderNo(day));
    expect([await inA('2026-12-19'), await inA('2026-12-19'), await inA('2026-12-20'), await inA('2026-12-19')]).toEqual([1, 2, 1, 3]);
    expect(await runWithTenant(b, () => nextOrderNo('2026-12-19'))).toBe(1);
  });

  test('rejects a malformed day; counters are tenant-scoped (fail closed without context)', async () => {
    const { a } = await two();
    await expect(runWithTenant(a, () => nextOrderNo('19-12-2026'))).rejects.toThrow(RangeError);
    await expect(nextSeq('x')).rejects.toThrow(/tenant/i);
    expect(await runUnscoped(() => Counter.countDocuments())).toBe(0);
  });
});

describe('table sessions', () => {
  test('50 parallel attaches create exactly one open session', async () => {
    const { a, ta } = await two();
    const sessions = await runWithTenant(a, () => Promise.all(Array.from({ length: 50 }, () => openOrAttachSession(ta._id))));
    expect(new Set(sessions.map((s) => String(s._id))).size).toBe(1);
    expect(await runWithTenant(a, () => TableSession.countDocuments({ tableId: ta._id, isOpen: true }))).toBe(1);
    expect(sessions[0]).toMatchObject({ status: 'open', isOpen: true });
    expect(sessions[0].restaurantId.equals(a)).toBe(true);
    expect(sessions[0].orderIds).toEqual([]);
  });

  test('attaching again returns the same session; after closing, a new one opens', async () => {
    const { a, ta } = await two();
    const first = await runWithTenant(a, () => openOrAttachSession(ta._id));
    expect(String((await runWithTenant(a, () => openOrAttachSession(ta._id)))._id)).toBe(String(first._id));

    await runWithTenant(a, async () => {
      const s = await TableSession.findById(first._id);
      s.status = 'closed';
      await s.save();
    });
    const closed = await runWithTenant(a, () => TableSession.findById(first._id));
    expect(closed).toMatchObject({ isOpen: false, status: 'closed' });
    expect(closed.closedAt).toBeInstanceOf(Date);

    const second = await runWithTenant(a, () => openOrAttachSession(ta._id));
    expect(String(second._id)).not.toBe(String(first._id));
    expect(await runWithTenant(a, () => TableSession.countDocuments({ tableId: ta._id }))).toBe(2);
  });

  test('the database itself refuses a second open session for the same table', async () => {
    const { a, ta } = await two();
    await runWithTenant(a, () => TableSession.create({ tableId: ta._id }));
    await expect(runWithTenant(a, () => TableSession.create({ tableId: ta._id }))).rejects.toThrow(/E11000|duplicate key/);
    // a 'billing' session still counts as open
    const s = await runWithTenant(a, () => TableSession.findOne({ tableId: ta._id }));
    s.status = 'billing';
    await runWithTenant(a, () => s.save());
    expect((await runWithTenant(a, () => TableSession.findById(s._id))).isOpen).toBe(true);
    expect(String((await runWithTenant(a, () => openOrAttachSession(ta._id)))._id)).toBe(String(s._id));
  });

  test('different tables and different restaurants have independent sessions', async () => {
    const { a, b, ta, tb } = await two();
    const t2 = await runWithTenant(a, () => Table.create({ label: '2' }));
    const ids = [
      await runWithTenant(a, () => openOrAttachSession(ta._id)),
      await runWithTenant(a, () => openOrAttachSession(t2._id)),
      await runWithTenant(b, () => openOrAttachSession(tb._id)),
    ].map((s) => String(s._id));
    expect(new Set(ids).size).toBe(3);
  });

  test('cross-tenant: a session of another restaurant is invisible and cannot be attached to', async () => {
    const { a, b, ta } = await two();
    const sa = await runWithTenant(a, () => openOrAttachSession(ta._id));
    expect(await runWithTenant(b, () => TableSession.findById(sa._id))).toBeNull();
    // asking restaurant b to attach to alpha's table creates a separate (b-owned) session, never reuses alpha's
    const sb = await runWithTenant(b, () => openOrAttachSession(ta._id));
    expect(String(sb._id)).not.toBe(String(sa._id));
    expect(sb.restaurantId.equals(b)).toBe(true);
  });

  test('at most 200 orders per session', async () => {
    const { a, ta } = await two();
    const ids = Array.from({ length: 201 }, () => ta._id);
    await expect(runWithTenant(a, () => TableSession.create({ tableId: ta._id, orderIds: ids }))).rejects.toThrow(/200/);
  });
});
