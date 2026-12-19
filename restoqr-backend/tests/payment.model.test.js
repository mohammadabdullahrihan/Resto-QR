import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { Payment } from '../src/models/Payment.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(async () => {
  await startDb();
  await Payment.init();
});
afterAll(stopDb);
beforeEach(clearDb);

const oid = () => new mongoose.Types.ObjectId();
let n = 0;
const base = (over = {}) => ({
  sessionId: oid(),
  orderIds: [oid()],
  method: 'cash',
  amount: 34500,
  tendered: 50000,
  change: 15500,
  idempotencyKey: `key-${++n}-aaaaaaaa`,
  receivedBy: oid(),
  ...over,
});
const two = async () => ({ a: (await makeRestaurant('alpha')).restaurant._id, b: (await makeRestaurant('beta')).restaurant._id });
const as = (rid, fn) => runWithTenant(rid, fn);

describe('Payment validation', () => {
  test('a cash payment stores tendered and change; change must be exact', async () => {
    const { a } = await two();
    const p = await as(a, () => Payment.create(base()));
    expect(p).toMatchObject({ amount: 34500, tendered: 50000, change: 15500, refundedAmount: 0 });
    await expect(as(a, () => Payment.create(base({ change: 15000 })))).rejects.toThrow(/change/);
    await expect(as(a, () => Payment.create(base({ tendered: 30000, change: 0 })))).rejects.toThrow(/tendered/);
    await expect(as(a, () => Payment.create(base({ tendered: undefined, change: undefined })))).rejects.toThrow(/tendered/);
  });

  test('bKash and Nagad need an 8–12 character TrxID (stored uppercase); cash and card must not carry one', async () => {
    const { a } = await two();
    const mobile = { tendered: undefined, change: undefined };
    const p = await as(a, () => Payment.create(base({ ...mobile, method: 'bkash', trxId: ' 9ab12cd34e ' })));
    expect(p.trxId).toBe('9AB12CD34E');
    for (const bad of [undefined, '', 'SHORT', 'TOOLONGTRXID123', 'bad id 1234', 'ab-12345678']) {
      await expect(as(a, () => Payment.create(base({ ...mobile, method: 'nagad', trxId: bad })))).rejects.toThrow(/trxId/);
    }
    await expect(as(a, () => Payment.create(base({ trxId: 'ABCDEFGH12' })))).rejects.toThrow(/trxId/);
    await expect(as(a, () => Payment.create(base({ ...mobile, method: 'card', trxId: 'ABCDEFGH12' })))).rejects.toThrow(/trxId/);
    await expect(as(a, () => Payment.create(base({ ...mobile, method: 'card' })))).resolves.toBeTruthy();
    await expect(as(a, () => Payment.create(base({ method: 'bkash', trxId: 'ABCDEFGH12' })))).rejects.toThrow(/tendered/); // only cash has tendered/change
  });

  test('amount is a positive integer of paisa; orderIds are 1+ and unique; method is a known one', async () => {
    const { a } = await two();
    for (const amount of [0, -5, 10.5]) await expect(as(a, () => Payment.create(base({ amount, tendered: 99999, change: 99999 - amount })))).rejects.toThrow();
    await expect(as(a, () => Payment.create(base({ orderIds: [] })))).rejects.toThrow(/orders/);
    const dup = oid();
    await expect(as(a, () => Payment.create(base({ orderIds: [dup, dup] })))).rejects.toThrow(/unique/);
    await expect(as(a, () => Payment.create(base({ method: 'cheque' })))).rejects.toThrow();
    await expect(as(a, () => Payment.create(base({ idempotencyKey: undefined })))).rejects.toThrow(/idempotencyKey/);
    await expect(as(a, () => Payment.create(base({ receivedBy: undefined })))).rejects.toThrow(/receivedBy/);
  });

  test('refundedAmount can never exceed the amount paid', async () => {
    const { a } = await two();
    const p = await as(a, () => Payment.create(base()));
    p.refundedAmount = 34501;
    await expect(as(a, () => p.save())).rejects.toThrow(/refundedAmount/);
  });
});

describe('Payment uniqueness', () => {
  test('one idempotencyKey per restaurant, one TrxID per restaurant; another restaurant may reuse both', async () => {
    const { a, b } = await two();
    const mobile = { method: 'bkash', tendered: undefined, change: undefined, trxId: 'ABCDEFGH12' };
    await as(a, () => Payment.create(base({ ...mobile, idempotencyKey: 'same-key-001' })));
    await expect(as(a, () => Payment.create(base({ ...mobile, idempotencyKey: 'other-key-02' })))).rejects.toThrow(/E11000/); // trxId
    await expect(as(a, () => Payment.create(base({ idempotencyKey: 'same-key-001' })))).rejects.toThrow(/E11000/); // key
    await expect(as(b, () => Payment.create(base({ ...mobile, idempotencyKey: 'same-key-001' })))).resolves.toBeTruthy();
  });

  test('cash payments without a TrxID never collide with each other', async () => {
    const { a } = await two();
    await as(a, () => Payment.create(base()));
    await expect(as(a, () => Payment.create(base()))).resolves.toBeTruthy();
    expect(await as(a, () => Payment.countDocuments())).toBe(2);
  });
});

describe('Payment is a financial record', () => {
  test('only refundedAmount may change; nothing can be deleted', async () => {
    const { a } = await two();
    const p = await as(a, () => Payment.create(base()));
    await expect(as(a, () => Payment.updateOne({ _id: p._id }, { $set: { amount: 1 } }))).rejects.toThrow(/immutable/);
    await expect(as(a, () => Payment.updateOne({ _id: p._id }, { $set: { method: 'card' } }))).rejects.toThrow(/immutable/);
    await expect(as(a, () => Payment.updateOne({ _id: p._id }, { $unset: { trxId: 1 } }))).rejects.toThrow(/immutable/);
    await expect(as(a, () => Payment.findOneAndUpdate({ _id: p._id }, { receivedBy: oid() }))).rejects.toThrow(/immutable/);
    await expect(as(a, () => Payment.deleteOne({ _id: p._id }))).rejects.toThrow(/cannot be deleted/);
    await expect(as(a, () => Payment.deleteMany({}))).rejects.toThrow(/cannot be deleted/);
    await expect(as(a, () => Payment.findOneAndDelete({ _id: p._id }))).rejects.toThrow(/cannot be deleted/);

    const loaded = await as(a, () => Payment.findById(p._id));
    loaded.amount = 1;
    await expect(as(a, () => loaded.save())).rejects.toThrow(/immutable/);

    await as(a, () => Payment.updateOne({ _id: p._id }, { $inc: { refundedAmount: 1000 } }));
    expect((await as(a, () => Payment.findById(p._id))).refundedAmount).toBe(1000);
    expect((await as(a, () => Payment.findById(p._id))).amount).toBe(34500);
  });
});

describe('Payment tenant isolation', () => {
  test('is invisible to another restaurant and fails closed without a tenant', async () => {
    const { a, b } = await two();
    const p = await as(a, () => Payment.create(base()));
    expect(await as(b, () => Payment.findById(p._id))).toBeNull();
    expect(await as(b, () => Payment.countDocuments())).toBe(0);
    expect((await as(b, () => Payment.updateOne({ _id: p._id }, { $inc: { refundedAmount: 1 } }))).matchedCount).toBe(0);
    await expect(Payment.find()).rejects.toThrow(/tenant/i);
    await expect(as(a, () => Payment.create(base({ restaurantId: b })))).rejects.toThrow();
    expect(await runUnscoped(() => Payment.countDocuments())).toBe(1);
  });
});
