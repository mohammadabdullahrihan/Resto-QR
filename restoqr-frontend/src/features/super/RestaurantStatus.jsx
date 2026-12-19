import { useTranslation } from 'react-i18next';
import { cx } from '../../components/ui/index.js';

// Label + dot + colour (never colour alone, 03 §1.4). Full class names so Tailwind can see them.
const TONE = {
  active: 'bg-success-bg text-success',
  past_due: 'bg-warning-bg text-warning',
  suspended: 'bg-danger-bg text-danger',
};

export default function RestaurantStatus({ status }) {
  const { t } = useTranslation();
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium', TONE[status] ?? TONE.active)}>
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {t(`super.status.${status}`, { defaultValue: status })}
    </span>
  );
}
