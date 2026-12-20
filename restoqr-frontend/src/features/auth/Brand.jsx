import { QrCode } from 'lucide-react';
import { cx } from '../../components/ui/index.js';

const SIZES = { md: ['size-10 rounded-xl', 'size-5'], lg: ['size-12 rounded-2xl', 'size-6'], xl: ['size-16 rounded-2xl', 'size-8'] };

/** The RestoQR logo tile (the same gradient square the staff header draws). Decorative: the wordmark beside it names the product. */
export default function LogoMark({ size = 'md', className }) {
  const [box, glyph] = SIZES[size];
  return (
    <span aria-hidden="true" className={cx('inline-flex shrink-0 items-center justify-center bg-gradient-brand text-primary-text shadow-glow', box, className)}>
      <QrCode className={glyph} />
    </span>
  );
}
