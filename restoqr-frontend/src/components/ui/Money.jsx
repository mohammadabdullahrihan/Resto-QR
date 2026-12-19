import { formatTaka } from '../../lib/money.js';
import { cx } from './cx.js';

/** Integer paisa in, "৳120" out, in Western digits with tabular figures (03 §4). */
export default function Money({ paisa, className }) {
  return <span className={cx('tabular-nums', className)}>{formatTaka(paisa)}</span>;
}
