import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { tableTitle } from '../../lib/tableTitle.js';
import { formatDateTime } from '../../lib/format.js';
import { pageFor } from '../../lib/printPaper.js';

/**
 * The kitchen token that `window.print()` sends to the printer (D75): the order number and table large, then each line with its quantity,
 * variant and note, then the table's note. No prices. It is drawn straight into <body> (a portal), so the print rules can hide every other
 * child of <body> (the whole app) and leave only this. Invisible on screen.
 */
export default function PrintableToken({ order, paper }) {
  const { t } = useTranslation();
  const noted = order.items.filter((i) => i.note).length;
  const lines = 5 + Math.ceil(order.items.length * (paper === '58' ? 1.6 : 1.2)) + noted + (order.tableNote ? 2 : 0);
  return createPortal(
    <div data-print-token data-paper={paper} data-page={pageFor(paper, lines)} className="hidden print:block">
      <p className="text-center text-sm">{t('kitchen.print.tokenTitle')}</p>
      <p className="text-center text-4xl font-bold">{t('kitchen.orderNo', { orderNo: order.orderNo })}</p>
      {order.tableLabel && <p className="text-center text-2xl font-bold">{tableTitle(t, 'kitchen.table', order.tableLabel)}</p>}
      <p className="text-center">{formatDateTime(order.confirmedAt ?? order.placedAt)}</p>
      <hr className="my-2 border-border-strong" />
      {order.items.map((item) => (
        <div key={item.id} className="mb-2">
          <p className="text-xl font-bold">
            {item.qty} × {item.name}
            {item.variant ? ` (${item.variant})` : ''}
          </p>
          {item.note && <p className="font-bold">→ {item.note}</p>}
        </div>
      ))}
      {order.tableNote && (
        <>
          <hr className="my-2 border-border-strong" />
          <p>
            <span className="font-bold">{t('kitchen.tableNote')}</span> {order.tableNote}
          </p>
        </>
      )}
    </div>,
    document.body,
  );
}
