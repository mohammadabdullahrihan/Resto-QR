import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Printer, QrCode } from 'lucide-react';
import { Banner, Button, buttonClass, Card, EmptyState, Skeleton } from '../../../components/ui/index.js';
import PageHeader from '../../../components/PageHeader.jsx';
import { errorMessage } from '../../../lib/errors.js';
import { useRestaurantInfo, useTables } from './api.js';
import { isLocalOrigin, publicAppOrigin, tableQrExample, tableQrUrl, useQrCodes } from './qr.js';

/**
 * A4 /admin/tables/print: one card per active table (restaurant name, big table label, QR, a short instruction).
 * Everything except the cards is hidden by the print rules in index.css (".qr-sheet"). Browser print = A4, 6 per page.
 */
export default function QrPrintPage() {
  const { t } = useTranslation();
  const restaurant = useRestaurantInfo();
  const tables = useTables();

  const origin = publicAppOrigin();
  const active = (tables.data ?? []).filter((x) => x.isActive && x.qrToken);
  const slug = restaurant.data?.slug;
  const entries = slug ? active.map((x) => ({ table: x, url: tableQrUrl(slug, x.qrToken, origin) })) : [];
  const { codes, ready, failed, retry } = useQrCodes(entries.map((e) => e.url));

  const title = t('catalog.print.title');
  const back = (
    <Link to="/admin/tables" className={buttonClass({ variant: 'ghost' })}>
      <ArrowLeft aria-hidden="true" className="size-5" />
      {t('catalog.print.back')}
    </Link>
  );
  const error = restaurant.error ?? tables.error;

  if (error && !(restaurant.data && tables.data)) {
    return (
      <section>
        <PageHeader title={title} actions={back} />
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <p role="alert" className="text-lg font-medium">
            {errorMessage(t, error)}
          </p>
          <Button
            onClick={() => {
              restaurant.refetch();
              tables.refetch();
            }}
          >
            {t('common.retry')}
          </Button>
        </Card>
      </section>
    );
  }
  if (!restaurant.data || !tables.data) {
    return (
      <section>
        <PageHeader title={title} actions={back} />
        <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="print:hidden">
        <PageHeader
          title={title}
          subtitle={t('catalog.print.subtitle')}
          actions={
            <>
              {back}
              <Button disabled={!ready} onClick={() => window.print()}>
                <Printer aria-hidden="true" className="size-5" />
                {t('common.print')}
              </Button>
            </>
          }
        />
        <div className="mb-4 space-y-3">
          <p className="break-all text-sm text-text-2">{t('catalog.print.linkExample', { url: tableQrExample(slug, origin) })}</p>
          {isLocalOrigin(origin) && <Banner tone="warning">{t('catalog.print.localWarning', { origin })}</Banner>}
          {failed && (
            <Banner
              tone="danger"
              action={
                <Button variant="secondary" onClick={retry}>
                  {t('common.retry')}
                </Button>
              }
            >
              {t('catalog.print.qrFailed')}
            </Banner>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          icon={QrCode}
          title={t('catalog.print.emptyTitle')}
          action={
            <Link to="/admin/tables" className={buttonClass({})}>
              {t('catalog.print.goToTables')}
            </Link>
          }
        />
      ) : (
        <ul className="qr-sheet grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2 print:gap-0">
          {entries.map(({ table, url }) => (
            <li key={table.id} className="qr-card flex break-inside-avoid flex-col items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface p-4 text-center print:rounded-none print:p-2">
              <p className="text-lg font-medium text-text">{restaurant.data.name}</p>
              <p className="text-3xl font-bold text-text">{table.label}</p>
              {codes[url] ? (
                <img src={codes[url]} width={512} height={512} alt={t('catalog.print.qrAlt', { label: table.label })} className="qr-box" />
              ) : (
                <Skeleton className="qr-box" />
              )}
              <p className="text-base text-text">{t('catalog.print.instruction')}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
