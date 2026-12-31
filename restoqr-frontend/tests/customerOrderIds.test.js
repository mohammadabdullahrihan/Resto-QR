import { addOrderId, getLastOrderId, getOrderIds, removeOrderId } from '../src/features/customer/session.js';

// D107: a second order from the same phone must not push the first one out of sight.
beforeEach(() => localStorage.clear());

describe('the orders this phone placed at a table', () => {
  test('are kept newest first, without repeats, and the single "last order" key follows the newest', () => {
    addOrderId('t1', 'o1');
    addOrderId('t1', 'o2');
    addOrderId('t1', 'o1');
    expect(getOrderIds('t1')).toEqual(['o1', 'o2']);
    expect(getLastOrderId('t1')).toBe('o1');
    expect(getOrderIds('t2')).toEqual([]); // another table is separate
  });

  test('a phone that only has the old single key still shows that order, and a new order is added in front of it', () => {
    localStorage.setItem('rq.lastOrder.t1', 'old');
    expect(getOrderIds('t1')).toEqual(['old']);
    addOrderId('t1', 'new');
    expect(getOrderIds('t1')).toEqual(['new', 'old']);
  });

  test('at most eight are kept, a damaged value is ignored, and removing one keeps the others', () => {
    for (let i = 1; i <= 10; i++) addOrderId('t1', `o${i}`);
    expect(getOrderIds('t1')).toHaveLength(8);
    expect(getOrderIds('t1')[0]).toBe('o10');
    removeOrderId('t1', 'o10');
    expect(getOrderIds('t1')[0]).toBe('o9');
    expect(getLastOrderId('t1')).toBe('o9');
    localStorage.setItem('rq.orders.t1', '{not json');
    expect(getOrderIds('t1')).toEqual(['o9']);
  });
});
