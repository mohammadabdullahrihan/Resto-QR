import CountUp from './CountUp.jsx';
import SoftCard from './SoftCard.jsx';
import { cx, Icon3D } from '../ui/index.js';

// Stable formatters (a new function on every render would restart the count).
const plain = String;
const plus = (n) => `${n}+`;

/**
 * One headline number on a soft card: a small label over a big figure that counts up. `more` adds a "+" (a list the server cut short).
 * `art` puts a 3D icon (public/brand/3d) beside them. The label is a real text node and the figure's text is the number itself.
 */
export default function StatTile({ label, value, more = false, tone, art, className }) {
  const text = (
    <>
      <p className="type-meta">{label}</p>
      <p className={cx('type-stat-lg', tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : 'text-text')}>
        <CountUp value={value} format={more ? plus : plain} className="tabular-nums" />
      </p>
    </>
  );
  return (
    <SoftCard lift className={className} innerClassName={art ? 'flex items-center gap-3 p-4' : 'flex flex-col gap-2 p-5'}>
      {art ? (
        <>
          <Icon3D name={art} size="lg" />
          <div className="flex min-w-0 flex-col gap-1">{text}</div>
        </>
      ) : (
        text
      )}
    </SoftCard>
  );
}
