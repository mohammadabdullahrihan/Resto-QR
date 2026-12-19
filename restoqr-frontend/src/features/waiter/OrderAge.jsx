import { AlertTriangle, Clock, Hourglass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cx } from '../../components/ui/index.js';
import { mmss } from '../../lib/format.js';
import { ageLevel } from './orderUtils.js';

const LEVELS = {
  ok: { Icon: Clock, tone: 'text-text-2' },
  warn: { Icon: Hourglass, tone: 'bg-warning-bg text-warning' },
  late: { Icon: AlertTriangle, tone: 'bg-danger-bg text-danger' },
};

/** How long an order has waited (`plain`: just the time, for things that are not late-able): time + icon + words + colour together (never colour alone, 03 §1.4). */
export default function OrderAge({ seconds, plain = false, className }) {
  const { t } = useTranslation();
  const level = plain ? 'ok' : ageLevel(seconds);
  const { Icon, tone } = LEVELS[level];
  return (
    <span data-level={level} className={cx('inline-flex items-center gap-1 rounded-full px-2 text-sm font-medium', tone, className)}>
      <Icon aria-hidden="true" className="size-4" />
      <span className="tabular-nums">{mmss(seconds)}</span>
      {level !== 'ok' && <span>{t(`waiter.age.${level}`)}</span>}
    </span>
  );
}
