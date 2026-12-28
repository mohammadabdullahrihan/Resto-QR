import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../../components/ui/index.js';
import { formatDateTime } from '../../lib/format.js';
import { useCountdown } from './useCountdown.js';

const pad = (n) => String(n).padStart(2, '0');

/**
 * Days, hours, minutes and seconds left, drawn like a digital clock: solid tiles with colons between them. The tiles are decoration:
 * a screen reader gets ONE sentence with the end time (it must not read a number every second).
 * `tone`: 'onPrimary' (dark tiles on the orange bar) | 'onDark' (light tiles on a dark panel). `size`: 'sm' (the bar) | 'lg' (the price card).
 */
export default function Countdown({ endsAt, offsetMs, tone = 'onPrimary', size = 'sm', className }) {
  const { t } = useTranslation();
  const c = useCountdown(endsAt, offsetMs);
  const units = [
    ['days', c.days],
    ['hours', c.hours],
    ['minutes', c.minutes],
    ...(c.showSeconds ? [['seconds', c.seconds]] : []),
  ];
  const big = size === 'lg';
  return (
    <div className={cx('inline-flex items-center', big ? 'gap-1 sm:gap-2' : 'gap-1', className)}>
      <span className="sr-only">{t('marketing.offer.endsOn', { date: formatDateTime(endsAt) })}</span>
      {units.map(([key, value], i) => (
        <Fragment key={key}>
          {i > 0 && (
            <span aria-hidden="true" className={cx('font-bold leading-none', big ? 'text-xl sm:text-2xl' : 'text-lg', tone === 'onPrimary' ? 'text-primary-text' : 'text-surface')}>
              :
            </span>
          )}
          <span
            aria-hidden="true"
            className={cx(
              'flex flex-col items-center rounded-lg leading-none',
              big ? 'min-w-12 px-1.5 py-2 sm:min-w-16 sm:px-2 sm:py-2.5' : 'min-w-10 px-1 py-1 sm:min-w-11 sm:px-1.5',
              tone === 'onPrimary' ? 'bg-text text-surface' : 'bg-surface text-text',
            )}
          >
            <span className={cx('font-extrabold tabular-nums', big ? 'text-3xl sm:text-4xl' : 'text-lg sm:text-xl')}>{pad(value)}</span>
            <span className={cx('text-caption opacity-80', big ? 'mt-1.5' : 'mt-0.5')}>{t(`marketing.offer.unit.${key}`)}</span>
          </span>
        </Fragment>
      ))}
    </div>
  );
}
