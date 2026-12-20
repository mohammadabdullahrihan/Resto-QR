import { useTranslation } from 'react-i18next';
import { EmptyState, Illustration } from '../../components/ui/index.js';

/** The menu has no categories yet: say so and point to the waiter (lazy: it is a rare state). */
export default function EmptyMenu() {
  const { t } = useTranslation();
  return <EmptyState illustration={<Illustration name="plate" />} title={t('customer.menu.empty')} body={t('customer.menu.emptyHint')} />;
}
