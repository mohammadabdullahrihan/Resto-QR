import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileDown } from 'lucide-react';
import { Button, buttonClass, Icon3D } from '../../../components/ui/index.js';
import { formatDateTime } from '../../../lib/format.js';
import { useRestaurantBrand } from '../../../lib/restaurantBrand.js';
import { useAuthStore } from '../../../stores/authStore.js';
import GuideContents from './GuideContents.jsx';
import GuidePrint from './GuidePrint.jsx';
import { GuideSection } from './GuideBlocks.jsx';
import Rich from './Rich.jsx';
import { dhakaParts, fileSafe } from './guideFormat.js';
import { useGuidePrices } from './guidePrices.js';
import { useGuidePrint } from './useGuidePrint.js';
import { useGuideProgress } from './useGuideProgress.js';

/**
 * A12 Restaurant guide (D77): the whole user manual for an owner or manager who has never seen the product, with live prices, a contents list and a PDF
 * (the browser's print dialog on a print layout of the whole manual). One h1, headings in order; focus moves to the h1 on arrival, like a route change.
 */
export default function GuidePage() {
  const { t, i18n } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const brand = useRestaurantBrand();
  const guide = useGuideProgress();
  const prices = useGuidePrices();
  const { hash } = useLocation();
  const root = useRef(null);
  const [now] = useState(() => new Date()); // the prices are "as of" the moment the page was opened

  // The manual's text: arrays of blocks in the locale file, filled with the live figures ({{fee}}, {{regular}}, {{ends}} …).
  const ends = prices.offer ? formatDateTime(prices.offer.endsAt) : '';
  const sections = t('guide.sections', { returnObjects: true, ...prices.vars, ends });

  const roleLabel = user ? t(`roles.${user.role}`) : '';
  const docTitle = t('guide.print.docTitle', { name: fileSafe(brand.name) }).replace(/-$/, '');
  const { printAt, print } = useGuidePrint(docTitle);

  // A route change moves focus to the h1 (StaffLayout focuses <main> first, so wait one tick). Arriving on a #topic link keeps the topic in view instead.
  useEffect(() => {
    const id = setTimeout(() => {
      if (hash) {
        document.getElementById(hash.slice(1))?.scrollIntoView?.();
        return;
      }
      const h1 = root.current?.querySelector('h1');
      if (h1) {
        h1.tabIndex = -1;
        h1.focus({ preventScroll: true });
      }
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on arrival only, not on every in-page #topic click
  }, []);

  // The tab title (PageHeader used to set it).
  const pageTitle = t('guide.page.title');
  useEffect(() => {
    const previous = document.title;
    document.title = `${pageTitle} · RestoQR`;
    return () => {
      document.title = previous;
    };
  }, [pageTitle]);

  const asOf = dhakaParts(now, i18n.language).date;

  return (
    <section ref={root} className="max-w-6xl">
      <div data-guide-screen>
        <a
          href="#guide-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-surface focus:px-4 focus:py-3 focus:text-base focus:font-medium focus:text-text focus:elevate-md"
        >
          {t('guide.page.skip')}
        </a>
        <header className="mb-6 flex flex-col gap-5 rounded-3xl bg-brand-soft p-5 md:flex-row md:items-center md:gap-8 md:p-8">
          <Icon3D name="rocket" size="2xl" />
          <div className="min-w-0 flex-1">
            <h1 className="type-title text-text focus:outline-none">{t('guide.page.title')}</h1>
            <p className="mt-1 w-readable text-lg text-text-2">{t('guide.page.subtitle')}</p>
            <p className="mt-3 w-readable text-sm text-text-2">
              <Rich>{t('guide.page.pdfHint')}</Rich>
            </p>
          </div>
          <div className="flex flex-wrap gap-2 md:flex-col md:items-stretch">
            <Button onClick={print}>
              <FileDown aria-hidden="true" className="size-5" />
              {t('guide.page.pdf')}
            </Button>
            <Link to="/admin" className={buttonClass({ variant: 'secondary' })}>
              {t('guide.page.back')}
            </Link>
          </div>
        </header>

        {guide.dismissed && (
          <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-brand-edge bg-brand-soft p-4">
            <p className="min-w-48 flex-1 text-base text-text">{t('guide.page.reopenHint')}</p>
            <Button variant="secondary" onClick={guide.reopen}>
              {t('guide.page.reopen')}
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-6 xl:flex-row xl:gap-10">
          <GuideContents sections={sections} />
          <div id="guide-content" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
            <div className="w-readable">
              {sections.map((s, i) => (
                <GuideSection key={s.id} section={s} index={i} prices={prices} asOf={asOf} role={user?.role} />
              ))}
            </div>
          </div>
        </div>
      </div>
      {printAt && (
        <GuidePrint sections={sections} prices={prices} printAt={printAt} restaurantName={brand.name ?? ''} userName={user?.name ?? ''} roleLabel={roleLabel} />
      )}
    </section>
  );
}
