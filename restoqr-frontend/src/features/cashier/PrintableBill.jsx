import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../../lib/format.js';
import { Money } from '../../components/ui/index.js';
import { sum } from './constants.js';

/**
 * The plain bill that `window.print()` sends to the printer (docs/02 X2). Invisible on screen; the print rules
 * at the end of index.css hide everything else while this element is on the page. Totals are the sums of the
 * orders' own server-computed amounts: nothing is recalculated here.
 * Width: `w-full w-receipt` = at most the receipt column (22 rem). The paper size itself cannot be set per element
 * (`@page` is global), so the printer's own page setup decides it.
 */
export default function PrintableBill({ restaurant, tableLabel, orders, payment }) {
  const { t } = useTranslation();
  if (!orders.length) return null;
  const vat = orders[0].vatPercent;
  const service = orders[0].serviceChargePercent;
  return (
    <div data-print-bill className="hidden w-full w-receipt print:block">
      <h2 className="text-center text-xl font-bold">{restaurant?.name}</h2>
      <p className="text-center">
        {t('cashier.print.table', { label: tableLabel ?? '' })} · {formatDateTime(payment?.paidAt ?? new Date().toISOString())}
      </p>
      <hr className="my-2 border-border-strong" />
      {orders.map((o) => (
        <div key={o.id} className="mb-2">
          <p className="font-bold">{t('cashier.bill.order', { orderNo: o.orderNo })}</p>
          {o.items.map((i) => (
            <p key={i.id} className="flex gap-2">
              <span className="flex-1">
                {i.qty} × {i.name}
                {i.variant ? ` (${i.variant.name})` : ''}
              </span>
              <Money paisa={i.lineTotal} />
            </p>
          ))}
        </div>
      ))}
      <hr className="my-2 border-border-strong" />
      <p className="flex"><span className="flex-1">{t('common.subtotal')}</span><Money paisa={sum(orders, 'subtotal')} /></p>
      <p className="flex"><span className="flex-1">{t('cashier.bill.vat', { percent: vat })}</span><Money paisa={sum(orders, 'vat')} /></p>
      <p className="flex"><span className="flex-1">{t('cashier.bill.service', { percent: service })}</span><Money paisa={sum(orders, 'serviceCharge')} /></p>
      <p className="flex text-lg font-bold"><span className="flex-1">{t('common.total')}</span><Money paisa={sum(orders, 'total')} /></p>
      {payment && (
        <>
          <hr className="my-2 border-border-strong" />
          <p className="flex"><span className="flex-1">{t('cashier.print.paidWith')}</span><span>{t(`cashier.methods.${payment.method}`)}</span></p>
          {payment.trxId && <p className="flex"><span className="flex-1">{t('cashier.pay.trx')}</span><span>{payment.trxId}</span></p>}
          {payment.tendered != null && (
            <>
              <p className="flex"><span className="flex-1">{t('cashier.pay.tendered')}</span><Money paisa={payment.tendered} /></p>
              <p className="flex"><span className="flex-1">{t('cashier.pay.change')}</span><Money paisa={payment.change ?? 0} /></p>
            </>
          )}
        </>
      )}
      <p className="mt-3 text-center">{t('cashier.print.thanks')}</p>
    </div>
  );
}
