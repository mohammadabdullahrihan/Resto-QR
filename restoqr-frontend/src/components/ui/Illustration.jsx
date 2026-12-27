import Icon3D from './Icon3D.jsx';
import { cx } from './cx.js';

// Empty-state pictures: one 3D icon (public/brand/3d, see LICENSES.txt there) on a soft brand circle with a ground shadow, floating a
// few pixels (CSS only, off under reduced motion). The circle and shadow are token colours, so they follow light/dark.
const ART = {
  plate: 'plate', // nothing on the menu yet
  receipt: 'receipt',
  bell: 'bell',
  chart: 'report',
  search: 'search',
  table: 'table',
  basket: 'basket',
  sorry: 'warning',
  qr: 'qr',
  lock: 'lock',
  shield: 'shield',
};

/** `name`: plate | receipt | bell | chart | search | table | basket | sorry | qr | lock | shield. Pass as `<EmptyState illustration={<Illustration name="receipt" />} />`. Decorative (aria-hidden). */
export default function Illustration({ name = 'plate', className }) {
  return (
    <span aria-hidden="true" className={cx('relative inline-flex max-w-full items-center justify-center p-3', className)}>
      <span className="absolute inset-0 rounded-full bg-brand-soft" />
      <span className="absolute inset-x-4 -bottom-1 h-2 rounded-full bg-brand-soft-2" />
      <Icon3D name={ART[name] ?? ART.plate} size="2xl" className="ill-float relative" />
    </span>
  );
}
