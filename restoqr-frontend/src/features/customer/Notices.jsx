import { useTranslation } from 'react-i18next';
import { Ban, WifiOff } from 'lucide-react';
import { Banner } from '../../components/ui/index.js';

/**
 * The menu's status banners (offline, orders switched off). Rare states, so they are their own chunk and stay out of the
 * first load. `offline` and `ordersOff` are the two reasons an order cannot be sent right now.
 */
export default function Notices({ offline, ordersOff }) {
  const { t } = useTranslation();
  return (
    <>
      {offline && (
        <Banner tone="warning">
          <span className="flex items-start gap-2">
            <WifiOff aria-hidden="true" className="mt-1 size-4 shrink-0" />
            {t('customer.menu.offline')}
          </span>
        </Banner>
      )}
      {ordersOff && (
        <Banner tone="warning">
          <span className="flex items-start gap-2">
            <Ban aria-hidden="true" className="mt-1 size-4 shrink-0" />
            {t('customer.menu.ordersOff')}
          </span>
        </Banner>
      )}
    </>
  );
}
