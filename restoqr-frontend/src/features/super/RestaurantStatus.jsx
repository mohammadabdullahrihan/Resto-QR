import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/ui/index.js';

// Label + dot + colour (never colour alone, 03 §1.4).
const TONE = { active: 'success', past_due: 'warning', suspended: 'danger' };

export default function RestaurantStatus({ status }) {
  const { t } = useTranslation();
  return (
    <Badge tone={TONE[status] ?? 'success'} dot className="px-3 py-1 text-sm">
      {t(`super.status.${status}`, { defaultValue: status })}
    </Badge>
  );
}
