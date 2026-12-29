import { useTranslation } from 'react-i18next';
import { Check, ExternalLink } from 'lucide-react';
import { cx } from '../../components/ui/index.js';
import { Group, GroupItem, Heading, MoreLink, Rise, Section, SOFT_CARD } from './blocks.jsx';

// RestoQR next to the products a Bangladeshi restaurant is most likely to be shown (docs/01 NG-17, D87). Every cell about another
// product repeats only what that product's OWN page says, on the date below. Where its page is silent the cell says so ("not stated
// on their page"), never "no": silence is not proof that a feature is missing. Each product's logo is the file from its OWN site (public/brand/competitors/README.txt), shown only to say which product a column is; HisabPlus has no logo here because its own logo could not be found with certainty, so its name is plain text.
// Cell kinds: y = the page says it has it, n = the page does not say, t = a short text (marketing.compare.rows.<row>.<col>).
export const COLS = ['rq', 'mt', 'rg', 'hp'];
const ROWS = [
  { k: 'price', c: ['t', 't', 't', 't'] },
  { k: 'setup', c: ['t', 't', 't', 'n'] },
  { k: 'commission', c: ['t', 't', 'n', 'n'] },
  { k: 'orders', c: ['t', 't', 'n', 'n'] },
  { k: 'qr', c: ['y', 'y', 't', 't'] },
  { k: 'confirm', c: ['y', 'n', 'n', 't'] },
  { k: 'kds', c: ['y', 'y', 'y', 'y'] },
  { k: 'bangla', c: ['y', 'n', 'n', 'n'] },
  { k: 'wallet', c: ['y', 'n', 'n', 'n'] },
  { k: 'refund', c: ['y', 'n', 'n', 'n'] },
  { k: 'audit', c: ['y', 'n', 'n', 'n'] },
  { k: 'offline', c: ['y', 'n', 'n', 't'] },
  { k: 'outlets', c: ['t', 't', 'y', 'y'] },
  { k: 'support', c: ['t', 'n', 't', 't'] },
  { k: 'trial', c: ['t', 't', 't', 't'] },
];
const LOGOS = {
  mt: { src: '/brand/competitors/menutiger.svg', width: 154, height: 40 },
  rg: { src: '/brand/competitors/restrogreen.png', width: 700, height: 154 },
};
// The home page's short version. It must never look better for RestoQR than the full table on /pricing: the costs and the free-plan limit (setup
// fee, orders per month) are in it, and so are the rows where RestoQR is level with or behind the others (QR menu, kitchen screen, extra outlets).
const COMPACT = new Set(['price', 'setup', 'orders', 'commission', 'qr', 'kds', 'confirm', 'bangla', 'refund', 'offline', 'outlets']);
const SOURCES = {
  mt: 'https://www.menutiger.com/pricing',
  rg: 'https://quicklyservices.com/restrogreen/pricing-plan/en-bd',
  hp: 'https://hisabplus.com/pricing',
};

/** A product's name: its logo from its own site on a white plate (readable in dark mode too), or plain text when we have no certain logo. */
function ColName({ col }) {
  const { t } = useTranslation();
  const name = t(`marketing.compare.cols.${col}`);
  const logo = LOGOS[col];
  if (!logo) return name;
  return (
    <span className="inline-flex rounded-lg bg-logo-plate p-1.5 ring-1 ring-border-soft">
      <img src={logo.src} width={logo.width} height={logo.height} alt={name} loading="lazy" decoding="async" className="h-6 w-auto" />
    </span>
  );
}

function Cell({ row, i, onBrand = false }) {
  const { t } = useTranslation();
  const kind = row.c[i];
  if (kind === 'y') {
    return (
      <span className={cx('inline-flex items-center gap-2 font-medium', onBrand ? 'text-brand-soft-fg' : 'text-success')}>
        <Check aria-hidden="true" className="size-5" />
        {t('marketing.compare.yes')}
      </span>
    );
  }
  if (kind === 'n') return <span className="text-text-2">{t('marketing.compare.notStated')}</span>;
  return <span className={onBrand ? 'font-medium text-brand-soft-fg' : 'text-text'}>{t(`marketing.compare.rows.${row.k}.${COLS[i]}`)}</span>;
}

/** The comparison: a real table from tablet width up, one card per question on a phone. `compact` is the home page's short version. */
export default function Compare({ tone, compact = false }) {
  const { t } = useTranslation();
  const rows = compact ? ROWS.filter((r) => COMPACT.has(r.k)) : ROWS;
  const name = (col) => t(`marketing.compare.cols.${col}`);
  return (
    <Section id="compare" tone={tone}>
      <Heading title={t('marketing.compare.title')} subtitle={t(compact ? 'marketing.compare.leadShort' : 'marketing.compare.lead')} />

      <Rise className="mt-10 hidden md:block">
        <div className={cx(SOFT_CARD, 'overflow-x-auto bg-surface p-0')}>
          <table className="w-full min-w-176 border-collapse text-start text-base">
            <caption className="sr-only">{t('marketing.compare.title')}</caption>
            <thead>
              <tr>
                <th scope="col" className="w-1/4 p-4 text-start text-sm font-medium text-text-2">
                  {t('marketing.compare.rowHeader')}
                </th>
                {COLS.map((col) => (
                  <th key={col} scope="col" className={cx('p-4 text-start text-lg font-bold', col === 'rq' ? 'bg-primary text-primary-text' : 'text-text')}>
                    <ColName col={col} />
                  </th>
                ))}
              </tr>
            </thead>
            <Group as="tbody" amount={0.1}>
              {rows.map((row) => (
                <GroupItem as="tr" key={row.k} className="border-t-2 border-surface align-top">
                  <th scope="row" className="p-4 text-start font-medium text-text">
                    {t(`marketing.compare.rows.${row.k}.label`)}
                  </th>
                  {COLS.map((col, i) => (
                    <td key={col} className={cx('p-4', col === 'rq' && 'bg-brand-soft')}>
                      <Cell row={row} i={i} onBrand={col === 'rq'} />
                    </td>
                  ))}
                </GroupItem>
              ))}
            </Group>
          </table>
        </div>
      </Rise>

      <Group className="mt-10 grid gap-4 md:hidden" amount={0.1}>
        {rows.map((row) => (
          <GroupItem key={row.k} className={cx(SOFT_CARD, 'bg-surface')}>
            <h3 className="text-lg font-bold text-text">{t(`marketing.compare.rows.${row.k}.label`)}</h3>
            <dl className="mt-3 space-y-3">
              {COLS.map((col, i) => (
                <div key={col} className={cx('rounded-2xl p-3', col === 'rq' ? 'bg-brand-soft' : 'bg-bg')}>
                  <dt className="text-sm font-medium text-text-2">
                    <ColName col={col} />
                  </dt>
                  <dd className="mt-1">
                    <Cell row={row} i={i} onBrand={col === 'rq'} />
                  </dd>
                </div>
              ))}
            </dl>
          </GroupItem>
        ))}
      </Group>

      <Rise className="mt-8 max-w-3xl space-y-3 text-base text-text-2">
        <p>{t('marketing.compare.note')}</p>
        <p>
          {t('marketing.compare.sources')}{' '}
          {Object.entries(SOURCES).map(([col, href], i) => (
            <span key={col}>
              {i > 0 && ', '}
              <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md font-medium text-text underline underline-offset-4">
                {name(col)}
                <ExternalLink aria-hidden="true" className="size-4" />
                <span className="sr-only">{t('marketing.cta.newTab')}</span>
              </a>
            </span>
          ))}
          . {t('marketing.compare.checked')}
        </p>
      </Rise>
      {compact && (
        <Rise className="mt-6">
          <MoreLink to="/pricing#compare">{t('marketing.compare.more')}</MoreLink>
        </Rise>
      )}
    </Section>
  );
}
