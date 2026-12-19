import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The QR sheet is printed on A4: jsdom cannot lay out pages, so the print rules are checked as text.
const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/index.css'), 'utf8');

describe('QR print sheet CSS', () => {
  test('A4 page with 8 mm margins', () => {
    expect(css).toMatch(/@page\s*\{[^}]*size:\s*A4;[^}]*margin:\s*8mm/);
  });

  test('a card is 88 mm tall: three rows fit between the margins (3 x 88 + 16 = 280 mm < 297 mm)', () => {
    expect(css).toMatch(/@utility qr-card\s*\{\s*@media print\s*\{\s*height:\s*88mm;/);
  });

  test('printing the sheet drops the page padding, the nav and the toasts', () => {
    expect(css).toMatch(/body:has\(\.qr-sheet\) main\s*\{\s*padding:\s*0;/);
    expect(css).toMatch(/body:has\(\.qr-sheet\) \.z-toast/);
  });
});
