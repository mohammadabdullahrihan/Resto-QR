import { Loader2 } from 'lucide-react';
import { cx } from './cx.js';

export default function Spinner({ className }) {
  return <Loader2 aria-hidden="true" className={cx('size-4 motion-safe:animate-spin', className)} />;
}
