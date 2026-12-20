import { forwardRef } from 'react';
import { ChevronRight, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import Card from './Card.jsx';
import IconTile from './IconTile.jsx';
import Skeleton from './Skeleton.jsx';
import { cx } from './cx.js';

const TREND = {
  up: [TrendingUp, 'text-success'],
  down: [TrendingDown, 'text-danger'],
  flat: [Minus, 'text-text-2'],
};

/**
 * One headline number (KPI). `value` is any node (use <Money/>); `loading` shows a skeleton of the same height. `icon` + `tone`
 * draw the IconTile; `hint` is a small line below; `trend` = { direction: 'up'|'down'|'flat', label } (the label is text the
 * caller translates; the arrow never stands alone). Pass `as={Link} to=...` (or any element) to make the whole card a link
 * with a chevron. `emphasis` colours the value warning (something needs attention).
 */
const StatCard = forwardRef(function StatCard({ label, value, icon, tone = 'brand', hint, trend, loading = false, emphasis, as, className, ...rest }, ref) {
  const [TrendIcon, trendTone] = trend ? TREND[trend.direction] ?? TREND.flat : [];
  return (
    <Card ref={ref} as={as} interactive={Boolean(as)} variant="raised" className={cx('flex flex-col gap-3', className)} {...rest}>
      <div className="flex items-center gap-3">
        {icon && <IconTile icon={icon} tone={tone} />}
        <p className="min-w-0 flex-1 type-meta">{label}</p>
        {as && <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-3" />}
      </div>
      <div className={cx('type-stat min-w-0', emphasis === 'warning' && 'text-warning')}>{loading ? <Skeleton className="h-8 w-24" /> : value}</div>
      {(hint || trend) && (
        <p className="flex flex-wrap items-center gap-x-2 text-caption text-text-2">
          {trend && (
            <span className={cx('inline-flex items-center gap-1 font-medium', trendTone)}>
              <TrendIcon aria-hidden="true" className="size-4" />
              {trend.label}
            </span>
          )}
          {hint}
        </p>
      )}
    </Card>
  );
});

export default StatCard;
