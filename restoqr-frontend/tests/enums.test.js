import fs from 'node:fs';
import path from 'node:path';
import * as enums from '../src/lib/enums.js';
import { formatTaka, toPaisa } from '../src/lib/money.js';
import { computeTotals } from '../src/lib/pricing.js';

// The backend owns these files. The frontend deploys from its own root directory, so it keeps
// byte-identical copies; this test is what stops them drifting. (File name kept for history —
// it covers every mirrored module.)
const MIRRORED = [
  ['src/lib/enums.js', '../restoqr-backend/src/models/enums.js'],
  ['src/lib/money.js', '../restoqr-backend/src/utils/money.js'],
  ['src/lib/pricing.js', '../restoqr-backend/src/utils/pricing.js'],
];
const read = (rel) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('mirrored backend modules are byte-identical', () => {
  test.each(MIRRORED)('%s', (frontend, backend) => {
    expect(read(frontend)).toBe(read(backend));
  });
});

describe('enums', () => {
  test('exports are frozen lists without duplicates', () => {
    for (const [name, values] of Object.entries(enums)) {
      expect(Object.isFrozen(values), name).toBe(true);
      expect(new Set(values).size, name).toBe(values.length);
    }
  });
});

describe('money & pricing run in the browser build', () => {
  test('display estimate matches the documented example', () => {
    const t = computeTotals([{ unitPrice: 12000, qty: 1 }], 5, 10);
    expect(t.total).toBe(13800);
    expect(formatTaka(t.total)).toBe('৳138');
    expect(toPaisa('120.50')).toBe(12050);
  });
});
