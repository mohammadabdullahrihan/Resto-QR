import { useTranslation } from 'react-i18next';
import { tableTitle } from '../../lib/tableTitle.js';
import { formatDateTime } from '../../lib/format.js';
import { Money } from '../../components/ui/index.js';
import { pageFor } from '../../lib/printPaper.js';
import { sum } from './constants.js';

/**
 * The plain bill that `window.print()` sends to the printer (docs/02 X2). Invisible on screen; the print rules
 * at the end of index.css hide everything else while this element is on the page. Totals are the sums of the
 * orders' own server-computed amounts: nothing is recalculated here.
 * Paper (D75): on '80' or '58' (a thermal roll) the element names its own CSS page (`data-page`, see index.css) so the browser asks for a page
 * that wide and about that tall, and the text is set to the roll's printable width; on 'a4' it keeps the document's page and the receipt column
 * (`w-full w-receipt`, at most 22 rem).
 */
export default function PrintableBill({ restaurant, tableLabel, orders, payment, paper = 'a4' }) {
  const { t } = useTranslation();
  if (!orders.length) return null;
  const vat = orders[0].vatPercent;
  const service = orders[0].serviceChargePercent;
  const items = orders.reduce((n, o) => n + o.items.length, 0);
  const lines = 10 + orders.length + Math.ceil(items * (paper === '58' ? 1.6 : 1.2)) + (payment ? (payment.trxId ? 5 : 3) + (payment.tendered != null ? 2 : 0) : 0);
  return (
    <div data-print-bill data-paper={paper} data-page={pageFor(paper, lines)} className="hidden w-full w-receipt print:block">
      <h2 className="text-center text-xl font-bold">{restaurant?.name}</h2>
      <p className="text-center">
        {tableTitle(t, 'cashier.print.table', tableLabel ?? '')} · {formatDateTime(payment?.paidAt ?? new Date().toISOString())}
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
          {payment.tip > 0 && <p className="flex"><span className="flex-1">{t('cashier.tip.title')}</span><Money paisa={payment.tip} /></p>}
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
