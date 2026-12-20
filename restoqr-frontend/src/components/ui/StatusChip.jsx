import { useTranslation } from 'react-i18next';
import { cx } from './cx.js';

// Full class names (not built from the status) so Tailwind can see them. Label + dot + colour: never colour alone.
const TONE = {
  placed: 'bg-status-placed-bg text-status-placed-fg',
  confirmed: 'bg-status-confirmed-bg text-status-confirmed-fg',
  preparing: 'bg-status-preparing-bg text-status-preparing-fg',
  ready: 'bg-status-ready-bg text-status-ready-fg',
  served: 'bg-status-served-bg text-status-served-fg',
  paid: 'bg-status-paid-bg text-status-paid-fg',
  rejected: 'bg-status-rejected-bg text-status-rejected-fg',
  cancelled: 'bg-status-cancelled-bg text-status-cancelled-fg',
};

export default function StatusChip({ status, className }) {
  const { t } = useTranslation();
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ring-current/15', TONE[status] ?? TONE.cancelled, className)}>
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {t(`status.${status}`, { defaultValue: status })}
    </span>
  );
}
