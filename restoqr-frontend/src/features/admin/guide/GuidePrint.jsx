import { useTranslation } from 'react-i18next';
import { GuideSection } from './GuideBlocks.jsx';
import { dhakaParts } from './guideFormat.js';

/**
 * The print layout of the WHOLE manual (docs/02 A12), mounted only while the browser's print dialog is open (see useGuidePrint). It is hidden on
 * screen and, in print, the rest of the page is hidden (index.css `[data-print-guide]`). Page 1 is the cover: the RestoQR mark, the title, the
 * restaurant, who downloaded it and when (Asia/Dhaka), and the list of topics. The rest is one table, so its header (the mark and the restaurant's name)
 * and its footer (who downloaded it, and when) repeat on every page; headings and steps do not split across pages (index.css `.guide-print`).
 * The mark is the light-surface file on purpose: paper is always white, whatever the screen theme.
 */
export default function GuidePrint({ sections, prices, printAt, restaurantName, userName, roleLabel }) {
  const { t, i18n } = useTranslation();
  const { date, time } = dhakaParts(printAt, i18n.language);
  const when = t('guide.print.dhaka', { date, time });
  const downloadedBy = t('guide.print.downloadedBy', { name: userName, role: roleLabel, when });
  return (
    <div data-print-guide className="guide-print hidden print:block">
      <div className="guide-cover">
        <img src="/brand/restoqr-mark-on-light.png" alt={t('app.name')} width="192" height="189" className="guide-cover-mark" />
        <h1 className="guide-cover-title">{t('guide.print.cover')}</h1>
        <p className="guide-cover-name">{restaurantName}</p>
        <dl className="guide-cover-facts">
          <div>
            <dt>{t('guide.print.restaurant')}</dt>
            <dd>{restaurantName}</dd>
          </div>
          <div>
            <dt>{t('guide.print.by')}</dt>
            <dd>
              {userName} ({roleLabel})
            </dd>
          </div>
          <div>
            <dt>{t('guide.print.at')}</dt>
            <dd>{when}</dd>
          </div>
        </dl>
        <h2 className="guide-cover-contents">{t('guide.print.contents')}</h2>
        <ol className="guide-cover-list">
          {sections.map((s, i) => (
            <li key={s.id}>
              <span className="guide-cover-n">{i + 1}</span>
              {s.title}
            </li>
          ))}
        </ol>
        <p className="guide-cover-note">{t('guide.print.prices')}</p>
      </div>
      <table className="guide-doc">
        <thead>
          <tr>
            <th>
              <div className="guide-run-head">
                <img src="/brand/restoqr-mark-on-light.png" alt="" width="192" height="189" className="guide-run-mark" />
                <span>{restaurantName}</span>
              </div>
            </th>
          </tr>
        </thead>
        <tfoot>
          <tr>
            <td>
              <div className="guide-run-foot">{downloadedBy}</div>
            </td>
          </tr>
        </tfoot>
        <tbody>
          <tr>
            <td>
              {sections.map((s, i) => (
                <GuideSection key={s.id} section={s} index={i} prices={prices} asOf={date} print />
              ))}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
