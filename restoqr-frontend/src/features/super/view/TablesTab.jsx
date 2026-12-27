import { useTranslation } from 'react-i18next';
import { Armchair, QrCode } from 'lucide-react';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Badge, Banner } from '../../../components/ui/index.js';
import { IconBadge } from '../../admin/tiles.jsx';
import { useView } from './api.js';
import { Nothing, Pane } from './shared.jsx';

/** The restaurant's tables: label, section, seats and whether it is in use. The QR itself is the owner's to print, so it is not shown here. */
export default function TablesTab({ id }) {
  const { t } = useTranslation();
  const query = useView(id, 'tables');
  return (
    <Pane query={query} rows={4}>
      {({ items }) =>
        items.length === 0 ? (
          <Nothing title={t('super.view.tables.empty')} />
        ) : (
          <>
            <Banner tone="info" className="mb-4">
              {t('super.view.tables.qrNote')}
            </Banner>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((tb) => (
                <li key={tb.id}>
                  <SoftCard lift innerClassName="flex items-center gap-4 p-4">
                    <IconBadge icon={QrCode} tone={tb.isActive ? 'brand' : 'neutral'} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-lg font-bold text-text">{t('super.view.tables.table', { label: tb.label })}</h3>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-text-2">
                        <span className="inline-flex items-center gap-1">
                          <Armchair aria-hidden="true" className="size-4" />
                          {t('super.view.tables.seats', { count: tb.capacity })}
                        </span>
                        {tb.section && <Badge tone="neutral">{tb.section}</Badge>}
                      </p>
                    </div>
                    <Badge tone={tb.isActive ? 'success' : 'neutral'} dot>
                      {t(tb.isActive ? 'super.view.tables.active' : 'super.view.tables.inactive')}
                    </Badge>
                  </SoftCard>
                </li>
              ))}
            </ul>
          </>
        )
      }
    </Pane>
  );
}
