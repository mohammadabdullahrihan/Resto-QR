// One set of motion numbers for the whole site, so every screen moves the same way. They match the CSS tokens in index.css
// (`--ease-standard`: cubic-bezier(0.2, 0, 0, 1); 150-240 ms for small things) and add springs for things that follow a finger or a click.
export const EASE = [0.2, 0, 0, 1];
export const DUR = { fast: 0.15, base: 0.24, slow: 0.45 };
export const TWEEN = { duration: DUR.base, ease: EASE };
/** Snappy but not bouncy: cards sliding between columns, a pill moving under a tab, a switch knob. */
export const SPRING = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 };
/** A little softer: big things arriving (a page, a panel, a hero). */
export const SPRING_SOFT = { type: 'spring', stiffness: 220, damping: 28, mass: 1 };
/** How far things travel when they arrive. Small on purpose: motion should explain, not entertain. */
export const RISE = 14;
/** Delay between neighbours in a staggered group. */
export const STAGGER = 0.05;
