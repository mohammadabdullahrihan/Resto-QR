import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { Avatar, Badge, PriceTag, StatusChip, cx } from '../../components/ui/index.js';
import { BrandMark } from '../../components/BrandLogo.jsx';
import { PhotoStack, Pic } from './Photos.jsx';
import { BillScene, InboxOrder } from './Scenes.jsx';

/** A true-size piece of the interface beside each feature: what the sentence next to it is about. Decorative (the text says it). */
export function Fragment({ k }) {
  const { t } = useTranslation();
  const box = 'rounded-2xl bg-surface p-4 elevate-md';
  switch (k) {
    case 'offline':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">{t('offline.offline')}</Badge>
            <span className="text-sm text-text-2">{t('offline.pending', { count: 3 })}</span>
          </div>
          {[
            [['kacchi-biryani', 'fried-hilsa', 'mango-lassi'], 'marketing.preview.table'],
            [['gulab-jamun', 'prawn-malaikari'], 'marketing.scene.table7'],
          ].map(([names, label]) => (
            <div key={label} className="space-y-2 rounded-xl bg-surface-2 p-3">
              <div className="flex items-center gap-3">
                <PhotoStack names={names} />
                <span className="min-w-0 flex-1 text-sm font-medium text-text">{t(label)}</span>
              </div>
              <StatusChip status="placed" />
            </div>
          ))}
        </div>
      );
    case 'money':
      return <BillScene compact />;
    case 'refund':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          <p className="flex items-center gap-3 rounded-xl bg-surface-2 p-2 text-sm text-text">
            <Pic name="fried-hilsa" className="size-12 shrink-0 rounded-full border-2 border-surface" />
            <span className="min-w-0 flex-1 font-medium">{t('marketing.preview.item2')}</span>
            <PriceTag paisa={28000} size="sm" />
          </p>
          <p className="flex items-center gap-2 text-sm text-text">
            <Avatar name={t('roles.cashier')} size="sm" />
            <Badge tone="warning">{t('marketing.features.refund.demoAsk')}</Badge>
          </p>
          <p className="flex items-center gap-3 text-sm text-text">
            <Avatar name={t('roles.manager')} size="sm" />
            <span>{t('marketing.features.refund.demoPin')}</span>
            <span className="flex gap-1">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <span key={n} className="size-3 rounded-full bg-text" />
              ))}
            </span>
          </p>
        </div>
      );
    case 'audit':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          <p className="flex items-center gap-3 text-sm text-text">
            <Pic name="kacchi-biryani" className="size-12 shrink-0 rounded-full border-2 border-surface" />
            <Avatar name={t('roles.manager')} size="sm" />
            <Badge tone="brand">{t('marketing.features.audit.demo1')}</Badge>
          </p>
          <p className="flex items-center gap-3 text-sm text-text">
            <Pic name="fried-hilsa" className="size-12 shrink-0 rounded-full border-2 border-surface" />
            <Avatar name={t('roles.owner')} size="sm" />
            <Badge tone="warning">{t('marketing.features.audit.demo2')}</Badge>
          </p>
        </div>
      );
    case 'separate':
      return (
        <div data-ui className="grid gap-3 sm:grid-cols-2">
          {[
            ['demoA', ['kacchi-biryani', 'mango-lassi']],
            ['demoB', ['gulab-jamun', 'prawn-malaikari']],
          ].map(([d, names], i) => (
            <div key={d} className={cx(box, 'space-y-3')}>
              <Badge tone={i === 0 ? 'brand' : 'neutral'}>{t(`marketing.features.separate.${d}`)}</Badge>
              <PhotoStack names={names} size="size-12" />
              <p className="text-sm text-text-2">{t('marketing.features.separate.demoRows')}</p>
            </div>
          ))}
        </div>
      );
    case 'bangla':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          <p className="flex gap-2">
            <span className="flex h-11 min-w-20 items-center justify-center rounded-full bg-primary px-4 text-sm font-medium text-primary-text">{t('marketing.features.bangla.demoBn')}</span>
            <span className="flex h-11 min-w-20 items-center justify-center rounded-full bg-surface-2 px-4 text-sm text-text">{t('marketing.features.bangla.demoEn')}</span>
          </p>
          <p className="flex items-center gap-3 rounded-xl bg-surface-2 p-2 text-base text-text">
            <Pic name="kacchi-biryani" className="size-14 shrink-0 rounded-full border-2 border-surface" />
            <span className="min-w-0 flex-1 font-medium">{t('marketing.preview.dish1')}</span>
            <PriceTag paisa={35000} size="sm" />
          </p>
        </div>
      );
    case 'pwa':
      return (
        <div data-ui className={cx(box, 'space-y-3')}>
          <div className="flex items-center gap-3">
            <BrandMark size="md" />
            <span className="flex-1 text-sm text-text">{t('marketing.features.pwa.demo')}</span>
            <span className="flex h-11 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-text">{t('marketing.features.pwa.demoAction')}</span>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
            <span className="text-sm font-medium text-text">{t('marketing.preview.cat1')}</span>
            <PhotoStack names={['tehari', 'morog-polao', 'bhuna-khichuri']} size="size-12" />
          </div>
        </div>
      );
    default:
      return null;
  }
}

/** The waiter-to-kitchen chain behind "the waiter's check is required". Decorative. */
export function VerifyChain({ className }) {
  const { t } = useTranslation();
  return (
    <div aria-hidden="true" data-ui className={cx('flex flex-wrap items-center gap-2 rounded-2xl bg-surface-2 p-4', className)}>
      <Badge tone="info">{t('roles.waiter')}</Badge>
      <ArrowRight className="size-4 text-text-3" />
      <StatusChip status="confirmed" />
      <ArrowRight className="size-4 text-text-3" />
      <Badge tone="warning">{t('marketing.roles.kitchen.title')}</Badge>
    </div>
  );
}

/** The order waiting for the waiter (round photos of what was ordered, Confirm and Reject) and the chain it follows. Decorative. */
export function VerifyFragment({ className }) {
  const { t } = useTranslation();
  return (
    <div aria-hidden="true" data-ui className={cx('space-y-3 rounded-2xl bg-surface-2 p-4', className)}>
      <InboxOrder actions names={['kacchi-biryani', 'fried-hilsa', 'mango-lassi']} table={t('marketing.preview.table')} />
      <VerifyChain className="bg-surface" />
    </div>
  );
}
