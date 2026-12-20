// Initials for an Avatar (kept out of Avatar.jsx so that file only exports a component).
const graphemes = (text) => (typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((x) => x.segment) : Array.from(text));

const TITLES = /^(?:মোঃ|মো\.|মোছাঃ|মোসাঃ|md\.?|mr\.?|mrs\.?|ms\.?|dr\.?)$/i;

/** "মোঃ রফিকুল ইসলাম" -> "রই", "Ada Lovelace" -> "AL". First grapheme of the first and last word (Bangla vowel signs stay attached). */
export function initialsOf(name = '') {
  const all = name.trim().split(/\s+/).filter(Boolean);
  const real = all.filter((w) => !TITLES.test(w)); // "মোঃ" / "Md." / "Dr." are titles, not names
  const words = real.length ? real : all;
  if (!words.length) return '';
  const pick = (w) => graphemes(w)[0] ?? '';
  return (words.length === 1 ? pick(words[0]) : pick(words[0]) + pick(words[words.length - 1])).toUpperCase();
}
