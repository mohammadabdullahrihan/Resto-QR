import fs from 'node:fs';
import path from 'node:path';
import * as enums from '../src/lib/enums.js';

// The backend owns restoqr-backend/src/models/enums.js. The frontend deploys from its own root
// directory, so it keeps a byte-identical copy. This test is what keeps them from drifting.
describe('enums parity with backend', () => {
  const read = (rel) => fs.readFileSync(path.resolve(__dirname, rel), 'utf8');

  test('frontend copy is byte-identical to the backend source', () => {
    expect(read('../src/lib/enums.js')).toBe(read('../../restoqr-backend/src/models/enums.js'));
  });

  test('exports are frozen lists without duplicates', () => {
    for (const [name, values] of Object.entries(enums)) {
      expect(Object.isFrozen(values), name).toBe(true);
      expect(new Set(values).size, name).toBe(values.length);
    }
  });
});
