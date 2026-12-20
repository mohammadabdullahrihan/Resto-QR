import { useTranslation } from 'react-i18next';
import { Card, cx } from '../../components/ui/index.js';

// A drawing of three real screens, made of the same tokens as the app (customer card, kitchen ticket on the dark
// board, bill rows). It is decorative: the text next to it says the same, so it is hidden from assistive tech.

function Frame({ title, dark, children }) {
  const body = (
    <>
      <p className={cx('text-sm font-medium', dark ? 'text-on-board' : 'text-text-2')}>{title}</p>
      {children}
    </>
  );
  // The kitchen board is its own dark surface in both themes, so it is not a Card (whose background would fight it).
  if (dark) return <div className="flex flex-col gap-3 rounded-lg border border-border bg-kds-board p-4 text-on-board elevate-sm">{body}</div>;
  return <Card className="flex flex-col gap-3 p-4">{body}</Card>;
}

function Row({ name, price }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
      <span className="text-base text-text">{name}</span>
      <span className="text-base font-bold text-text">{price}</span>
    </div>
  );
}

function Line({ label, value, strong }) {
  return (
    <div className={cx('flex items-center justify-between', strong ? 'text-lg font-bold text-text' : 'text-sm text-text-2')}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export default function ProductPreview() {
  const { t } = useTranslation();
  return (
    <div aria-hidden="true" className="grid gap-4 md:grid-cols-3">
      <Frame title={t('marketing.preview.customerTitle')}>
        <span className="w-fit rounded-full bg-surface-2 px-3 py-1 text-sm font-medium text-text">{t('marketing.preview.table')}</span>
        <div className="space-y-2">
          <Row name={t('marketing.preview.dish1')} price="৳350" />
          <Row name={t('marketing.preview.dish2')} price="৳280" />
          <Row name={t('marketing.preview.dish3')} price="৳90" />
        </div>
        <div className="flex h-11 items-center justify-center rounded-md bg-primary text-base font-medium text-primary-text">{t('marketing.preview.cart')} · ৳720</div>
      </Frame>

      <Frame title={t('marketing.preview.kitchenTitle')} dark>
        <div className="space-y-2 rounded-lg border-l-4 border-timer-ok bg-kds-ticket p-3">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold">{t('marketing.preview.ticket')}</span>
            <span className="text-lg font-bold text-timer-ok">02:10</span>
          </div>
          <p className="text-base font-bold">{t('marketing.preview.item1')}</p>
          <p className="text-base font-bold">{t('marketing.preview.item2')}</p>
          <p className="w-fit rounded-md bg-kds-note-bg px-2 text-base font-medium text-kds-note-fg">{t('marketing.preview.note')}</p>
          <div className="flex h-11 items-center justify-center rounded-md bg-primary text-base font-bold text-primary-text">{t('marketing.preview.start')}</div>
        </div>
      </Frame>

      <Frame title={t('marketing.preview.cashierTitle')}>
        <div className="space-y-2 rounded-lg border border-border bg-surface p-3">
          <Line label={t('marketing.preview.subtotal')} value="৳720" />
          <Line label={t('marketing.preview.vat')} value="৳36" />
          <Line label={t('marketing.preview.service')} value="৳36" />
          <div className="border-t border-border pt-2">
            <Line label={t('marketing.preview.total')} value="৳792" strong />
          </div>
        </div>
        <div className="flex h-11 items-center justify-center gap-2 rounded-md border border-primary bg-surface text-base font-medium text-primary">{t('marketing.preview.cash')}</div>
      </Frame>
    </div>
  );
}
