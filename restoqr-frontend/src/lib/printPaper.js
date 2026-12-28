// The paper a staff device prints receipts and kitchen tokens on (D75). It is a setting of the device, not of the restaurant: one tablet
// has the thermal printer, another the office A4 one. Stored on the device only; nothing goes to the server.
const KEY = 'restoqr.printPaper';

/** '80' and '58' are the two common thermal rolls (millimetres); 'a4' leaves the page to the printer's own setup. */
export const PAPERS = ['80', '58', 'a4'];
export const DEFAULT_PAPER = '80';

export function getPaper() {
  try {
    const value = localStorage.getItem(KEY);
    return PAPERS.includes(value) ? value : DEFAULT_PAPER;
  } catch {
    return DEFAULT_PAPER;
  }
}

export function savePaper(paper) {
  try {
    localStorage.setItem(KEY, paper);
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

// A page cannot be "as tall as the content" in CSS (`size: 80mm auto` is not valid), so a receipt picks the smallest of a few ready-made
// page heights that holds it; a longer one runs on to a second page. Keep these in step with the `@page r80-*` and `r58-*` rules in index.css.
const HEIGHTS = [100, 150, 200, 297];

/**
 * The name of the CSS page for a receipt of about `lines` text lines on this paper (`r80-150` = 80 mm wide, 150 mm tall), or '' for A4,
 * which keeps the document's own page. The element then carries `data-page` and index.css maps it to the `page` property.
 */
export function pageFor(paper, lines) {
  if (paper !== '80' && paper !== '58') return '';
  const needed = 16 + lines * 6.2;
  return `r${paper}-${HEIGHTS.find((h) => h >= needed) ?? HEIGHTS[HEIGHTS.length - 1]}`;
}
