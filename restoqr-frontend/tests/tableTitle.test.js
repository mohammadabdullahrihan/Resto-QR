import { TAKEAWAY_LABELS } from '../src/lib/enums.js';
import { isTakeawayLabel, tableTitle } from '../src/lib/tableTitle.js';

// D98: a dining table is "টেবিল 5" on a staff screen, the takeaway link is just "টেকঅ্যাওয়ে".
const t = (key, { label }) => `টেবিল ${label}`;

describe('tableTitle', () => {
  test('a dining table keeps its screen\'s "table N" wording', () => {
    expect(tableTitle(t, 'k', '5')).toBe('টেবিল 5');
    expect(tableTitle(t, 'k', '—')).toBe('টেবিল —');
  });

  test('the takeaway link is called by its own name, never "table takeaway"', () => {
    expect(tableTitle(t, 'k', TAKEAWAY_LABELS[0])).toBe('টেকঅ্যাওয়ে');
    expect(isTakeawayLabel('টেকঅ্যাওয়ে')).toBe(true);
    expect(isTakeawayLabel('টেকঅ্যাওয়ে ২')).toBe(false);
    expect(isTakeawayLabel(null)).toBe(false);
  });
});
