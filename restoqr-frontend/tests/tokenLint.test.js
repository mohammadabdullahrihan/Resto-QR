import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// docs/03 §1.5: components use semantic tokens only. This scans every source file and fails on the
// things that quietly break the design system (raw colours, arbitrary values, dark: colour variants,
// white-on-orange, inline styles that the production CSP blocks, letter-spacing/uppercase on Bangla).
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(jsx?|html)$/.test(e.name) ? [p] : [];
  });
}
const files = walk(SRC).map((p) => ({ rel: path.relative(SRC, p), text: fs.readFileSync(p, 'utf8') }));

const PALETTE = 'brand|stone|slate|gray|zinc|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black';
const COLOUR_UTIL = 'bg|text|border|ring|divide|outline|fill|stroke|from|via|to|decoration|accent|caret|placeholder|shadow';
const ARBITRARY_UTIL = 'p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|w|h|min-w|min-h|max-w|max-h|gap|space-x|space-y|top|left|right|bottom|inset|text|bg|border|ring|rounded|shadow|z|leading|tracking|size|basis|translate-x|translate-y|duration|ease';

const rules = [
  ['a raw hex colour (use a semantic token)', /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b(?![\w-])/],
  ['a raw palette class like bg-stone-100 / text-white (use bg-surface-2, text-primary-text …)', new RegExp(`(?<![\\w-])(?:${COLOUR_UTIL})-(?:${PALETTE})(?:-\\d{2,3})?(?:/\\d+)?(?![\\w-])`)],
  ['an arbitrary value like p-[13px] or bg-[#abc]', new RegExp(`(?<![\\w:-])(?:${ARBITRARY_UTIL})-\\[`)],
  ['a dark: colour variant (tokens already switch with the theme)', /(?<![\w-])dark:(?=[\w!\[-])/],
  ['an inline style prop (the production CSP is style-src \'self\')', /\sstyle=\{\{/],
  ['letter-spacing or uppercase (forbidden on Bengali text)', /(?<![\w-])(?:uppercase|lowercase|capitalize|tracking-[\w[]+)(?![\w-])/],
  ['a font weight outside 400/500/700', /(?<![\w-])font-(?:thin|extralight|light|semibold|extrabold|black)(?![\w-])/],
];

describe('design-token lint over src/', () => {
  test('there are source files to check', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  test.each(rules)('no %s', (_label, re) => {
    const hits = files.flatMap(({ rel, text }) => text.split('\n').flatMap((line, i) => (re.test(line) ? [`${rel}:${i + 1}  ${line.trim().slice(0, 100)}`] : [])));
    expect(hits).toEqual([]);
  });
});
