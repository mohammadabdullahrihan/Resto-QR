import { cx } from '../ui/cx.js';

// Flat-shaded solids for the CSS 3D scenes (marketing hero, login panel). No library: a solid is a few absolutely positioned faces
// inside a `transform-style: preserve-3d` box, and every face takes one of three tone steps (light top, mid front, dark side) from
// the design tokens (see "3D scene" at the end of index.css). All sizes and positions live in CSS classes, never in style attributes.
// Everything here is decorative: the callers put it inside an aria-hidden wrapper.

/** A cuboid. `className` carries the size (--w/--h/--d) and the material (s3-m-*); `front` is whatever is drawn on the big face. */
export function Box({ className, front, frontClassName, top }) {
  return (
    <div className={cx('s3-box', className)}>
      <div className="s3-face s3-top">{top}</div>
      <div className={cx('s3-face s3-front', frontClassName)}>{front}</div>
      <div className="s3-face s3-right" />
    </div>
  );
}

/** Something placed in the world (`at` = an s3-at-* class) with an optional idle motion (`motion` = s3-float / s3-sway + timing). */
export function Obj({ at, motion, className, children }) {
  return (
    <div className={cx('s3-obj', at, className)}>
      <div className={cx('s3-still', motion)}>{children}</div>
    </div>
  );
}

const FACETS = Array.from({ length: 12 }, (_, i) => i);
// A 12-sided stepped cylinder: radius/height/lift come from the class (s3-cy1..s3-cy5), the tone of each facet from its position.
function Cyl({ step }) {
  return (
    <div className={cx('s3-cyl', step)}>
      {FACETS.map((i) => (
        <i key={i} className="s3-fac" />
      ))}
      <i className="s3-cap" />
    </div>
  );
}

/** A service bell made of eight stacked low-poly cylinders; the dome rocks as if someone just hit it. */
// The dome and knob: ten thin slices whose radii follow a circle (a smooth silhouette), then the knob. s3-cy1 is the base plate.
const DOME = Array.from({ length: 11 }, (_, i) => `s3-cy${i + 2}`);

export function Bell({ className }) {
  return (
    <div className={cx('s3-bell', className)}>
      <Cyl step="s3-cy1" />
      <div className="s3-rock">
        {DOME.map((step) => (
          <Cyl key={step} step={step} />
        ))}
      </div>
    </div>
  );
}

// A QR-looking tile (three finder squares and noise), drawn once from a fixed seed. It is a picture, not a code that scans.
const N = 25;
function qrPath() {
  let seed = 11;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const g = Array.from({ length: N }, () => Array.from({ length: N }, () => (rnd() > 0.5 ? 1 : 0)));
  const finder = (ox, oy) => {
    for (let y = -1; y <= 7; y += 1) {
      for (let x = -1; x <= 7; x += 1) {
        const gx = ox + x;
        const gy = oy + y;
        if (gx < 0 || gy < 0 || gx >= N || gy >= N) continue;
        const ring = x === 0 || x === 6 || y === 0 || y === 6;
        const core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        g[gy][gx] = x >= 0 && x <= 6 && y >= 0 && y <= 6 && (ring || core) ? 1 : 0;
      }
    }
  };
  finder(0, 0);
  finder(N - 7, 0);
  finder(0, N - 7);
  let d = '';
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) if (g[y][x]) d += `M${x} ${y}h1v1h-1z`;
  return d;
}
const QR_D = qrPath();

export function QrGlyph({ className }) {
  return (
    <svg viewBox={`0 0 ${N} ${N}`} width="100" height="100" shapeRendering="crispEdges" aria-hidden="true" focusable="false" className={className}>
      <path d={QR_D} fill="currentColor" />
    </svg>
  );
}
