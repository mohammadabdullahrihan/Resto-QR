import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Check, Clock } from 'lucide-react';
import { Group, GroupItem, Heading, Section, SOFT_CARD } from './blocks.jsx';
import PayBrandMark from '../../components/PayBrandMark.jsx';
import { buttonClass, cx, Icon3D } from '../../components/ui/index.js';

// What RestoQR connects to, said as it is: each line is marked "on" (works today) or "soon" (planned, built when an owner asks for it).
// Delivery-app names have NO logo files: we have no permission from those companies, so they are written as plain names.
// To show a logo once a company has given its approved brand pack, add it to public/brand/partners/ and list it here (see that folder's README.txt).
const DELIVERY_LOGOS = {};

const GROUPS = [
  { key: 'pay', art: 'card', rows: [{ id: 'bkash', mark: 'bkash', on: true }, { id: 'nagad', mark: 'nagad', on: true }, { id: 'gateway', on: false }] },
  { key: 'delivery', art: 'basket', rows: [{ id: 'foodpanda', on: false }, { id: 'pathao', on: false }, { id: 'foodi', on: false }] },
  { key: 'print', art: 'receipt', rows: [{ id: 'bill', on: true }, { id: 'token', on: true }, { id: 'slip', on: false }] },
];

function Status({ on }) {
  const { t } = useTranslation();
  const Icon = on ? Check : Clock;
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1.5 text-base', on ? 'font-bold text-success' : 'font-medium text-text-2')}>
      <Icon aria-hidden="true" className="size-5" />
      {t(on ? 'marketing.connects.on' : 'marketing.connects.soon')}
    </span>
  );
}

function Row({ group, row }) {
  const { t } = useTranslation();
  const name = t(`marketing.connects.${group}.${row.id}`);
  return (
    <li className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-2">
      {row.mark ? (
        <PayBrandMark method={row.mark} name={name} size="md" />
      ) : DELIVERY_LOGOS[row.id] ? (
        <img src={DELIVERY_LOGOS[row.id]} alt={name} className="h-8 w-auto" loading="lazy" decoding="async" />
      ) : (
        <span className="text-lg font-bold text-text">{name}</span>
      )}
      <Status on={row.on} />
    </li>
  );
}

/** "What it connects to": payments, delivery apps, receipt and token printers, each line marked on or soon. Home and /features. */
export default function Connects({ tone }) {
  const { t } = useTranslation();
  return (
    <Section id="connects" tone={tone}>
      <Heading title={t('marketing.connects.title')} subtitle={t('marketing.connects.lead')} />
      <Group as="div" className="mt-12 grid gap-6 lg:grid-cols-3">
        {GROUPS.map((g) => (
          <GroupItem key={g.key} className={cx(SOFT_CARD, 'flex flex-col bg-bg')}>
            <div className="flex items-center gap-3">
              <Icon3D name={g.art} size="lg" className="shrink-0" />
              <h3 className="text-xl font-bold leading-normal text-text">{t(`marketing.connects.${g.key}.title`)}</h3>
            </div>
            <ul className="mt-6 space-y-3">
              {g.rows.map((row) => (
                <Row key={row.id} group={g.key} row={row} />
              ))}
            </ul>
            <p className="mt-5 text-base text-text-2">{t(`marketing.connects.${g.key}.note`)}</p>
          </GroupItem>
        ))}
      </Group>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <p className="w-readable text-sm text-text-2">{t('marketing.connects.disclaimer')}</p>
        <Link to="/contact" className={buttonClass({ variant: 'primary', size: 'lg' })}>
          {t('marketing.connects.cta')}
        </Link>
      </div>
    </Section>
  );
}
