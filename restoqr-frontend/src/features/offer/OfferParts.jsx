import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cx, Icon3D } from '../../components/ui/index.js';
import { m, SPRING_SOFT } from '../../components/motion/index.js';
import { formatTaka } from '../../lib/money.js';
import Countdown from './Countdown.jsx';
import { useCountdown } from './useCountdown.js';
import { usePublicOffer } from './offerApi.js';

/** The label the super admin typed for the current language, or the default words. */
export function useOfferLabel(offer) {
  const { t, i18n } = useTranslation();
  const typed = i18n.language?.startsWith('en') ? offer.labelEn : offer.labelBn;
  return typed || t('marketing.offer.defaultLabel');
}

/**
 * The offer as a price: a price-tag label, the regular price struck through, the offer price large, what it saves, a hang-tag with the
 * percentage, and the time left on a dark panel. Every figure comes from the server; nothing here is made up or restarts on reload.
 */
export function OfferPrice({ offer, offsetMs = 0, className }) {
  const { t } = useTranslation();
  const label = useOfferLabel(offer);
  const c = useCountdown(offer.endsAt, offsetMs);
  if (c.done) return null;
  return (
    <div className={className}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-lg font-bold text-text">
            <Icon3D name="tag" size="md" />
            {label}
          </p>
          <p className="mt-2 text-2xl text-text-2">
            <s aria-label={t('marketing.offer.wasPrice', { price: formatTaka(offer.regularPaisa) })}>{formatTaka(offer.regularPaisa)}</s>
          </p>
          <p className="text-6xl font-extrabold leading-normal text-text">{formatTaka(offer.offerPaisa)}</p>
        </div>
        {/* The hang-tag: swings once as it arrives. */}
        <m.span
          aria-hidden="true"
          initial={{ rotate: -10, opacity: 0 }}
          animate={{ rotate: 0, opacity: 1 }}
          transition={{ ...SPRING_SOFT, delay: 0.2 }}
          className="flex shrink-0 origin-top flex-col items-center rounded-b-2xl rounded-t-md bg-primary px-3 pb-2 pt-2 leading-none text-primary-text"
        >
          <span className="mb-1.5 block size-2 rounded-full bg-surface" />
          <span className="text-2xl font-extrabold">{offer.percentOff}%</span>
          <span className="mt-1 text-sm font-bold">{t('marketing.offer.off')}</span>
        </m.span>
      </div>
      <p className="text-lg text-text-2">{t('marketing.pricing.per')}</p>
      <p className="mt-2 text-lg font-bold text-success">{t('marketing.offer.saveAmount', { amount: formatTaka(offer.savePaisa) })}</p>
      <div className="mt-4 rounded-2xl bg-text p-4 text-surface">
        <p className="mb-3 text-base font-bold">{t('marketing.offer.endsIn')}</p>
        <Countdown endsAt={offer.endsAt} offsetMs={offsetMs} tone="onDark" size="lg" />
      </div>
    </div>
  );
}

/** The strip above the site header: a price tag and the offer name, the percentage, the struck and offer price, the countdown and one button. */
export function OfferStrip({ offer, offsetMs = 0, preview = false }) {
  const { t } = useTranslation();
  const label = useOfferLabel(offer);
  const c = useCountdown(offer.endsAt, offsetMs);
  if (c.done) return null;
  const button = 'inline-flex min-h-11 items-center rounded-lg bg-text px-4 text-base font-bold text-surface transition-ui hover:opacity-90 max-sm:hidden';
  const pct = 'inline-flex min-h-11 items-center rounded-lg bg-text px-3 text-base font-extrabold text-surface sm:hidden';
  return (
    <div className="bg-primary text-primary-text" role="region" aria-label={t('marketing.offer.region')}>
      <div className="mx-auto flex w-site flex-wrap items-center justify-center gap-x-5 gap-y-1 px-4 py-1 sm:py-1.5 md:px-6">
        <span className="inline-flex items-center gap-2 text-lg font-bold">
          <Icon3D name="tag" size="md" />
          {label}
        </span>
        <span className="text-2xl font-extrabold max-sm:hidden">{t('marketing.offer.pct', { percent: offer.percentOff })}</span>
        <span className="inline-flex items-baseline gap-2">
          <s className="text-base opacity-90" aria-label={t('marketing.offer.wasPrice', { price: formatTaka(offer.regularPaisa) })}>
            {formatTaka(offer.regularPaisa)}
          </s>
          <strong className="text-2xl font-extrabold">{formatTaka(offer.offerPaisa)}</strong>
          <span className="text-base">{t('marketing.offer.perMonth')}</span>
        </span>
        {/* On a phone the button has no room: the percentage block is the tap target. */}
        {preview ? (
          <span className={pct} aria-hidden="true">
            {t('marketing.offer.pct', { percent: offer.percentOff })}
          </span>
        ) : (
          <Link to="/register" className={pct}>
            {t('marketing.offer.pct', { percent: offer.percentOff })}
          </Link>
        )}
        <Countdown endsAt={offer.endsAt} offsetMs={offsetMs} tone="onPrimary" size="sm" />
        {preview ? (
          <span className={cx(button, 'pointer-events-none')} aria-hidden="true">
            {t('marketing.offer.cta')}
          </span>
        ) : (
          <Link to="/register" className={button}>
            {t('marketing.offer.cta')}
          </Link>
        )}
      </div>
    </div>
  );
}

/** Mounted above the public header: shows the running offer, or nothing at all. */
export default function OfferBar() {
  const { offer, offsetMs } = usePublicOffer();
  return offer ? <OfferStrip offer={offer} offsetMs={offsetMs} /> : null;
}
