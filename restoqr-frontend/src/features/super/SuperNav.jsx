import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cx, Icon3D } from '../../components/ui/index.js';
import { m, SPRING } from '../../components/motion/index.js';
import { useInquiryCounts, usePaymentCounts } from './api.js';

const LINKS = [
  { to: '/super', end: true, key: 'restaurants', art: 'table' },
  { to: '/super/inquiries', key: 'inquiries', art: 'inquiries' },
  { to: '/super/offer', key: 'offer', art: 'tag' },
  { to: '/super/payments', key: 'payments', art: 'card' },
  { to: '/super/idle', key: 'idle', art: 'time' },
];

/** The places of the super admin area. The inquiries entry carries the number of new messages and the payments entry the number waiting for a decision; a number pops when it changes. */
export default function SuperNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const bar = useRef(null);
  const unread = useInquiryCounts().data?.new ?? 0;
  const waiting = usePaymentCounts().data?.pending ?? 0;
  // Four entries do not fit a phone: bring the current one into view (jsdom has no scrollIntoView; the optional call keeps tests quiet).
  useEffect(() => {
    bar.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [pathname, unread, waiting]); // a badge that appears widens its pill
  const badge = { inquiries: [unread, 'inquiry-badge', 'super.nav.newCount'], payments: [waiting, 'payment-badge', 'super.nav.pendingCount'] };
  return (
    <nav ref={bar} aria-label={t('super.nav.label')} className="mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border-2 border-bezel-edge bg-bezel p-1 elevate-soft no-scrollbar">
      {LINKS.map(({ to, end, key, art }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cx(
              'relative isolate inline-flex min-h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-base font-medium transition-ui',
              isActive ? 'font-bold text-text' : 'text-text-2 hover:bg-surface hover:text-text',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <m.span layoutId="super-nav-pill" transition={SPRING} className="absolute inset-0 -z-10 rounded-xl bg-surface elevate-soft" />}
              <Icon3D name={art} size="md" />
              {t(`super.nav.${key}`)}
              {badge[key]?.[0] > 0 && (
                <m.span
                  key={badge[key][0]}
                  initial={{ scale: 1.5 }}
                  animate={{ scale: 1 }}
                  transition={SPRING}
                  data-testid={badge[key][1]}
                  aria-hidden="true"
                  className="min-w-6 rounded-full bg-primary px-2 text-center text-caption font-bold text-primary-text"
                >
                  {badge[key][0]}
                </m.span>
              )}
              {badge[key]?.[0] > 0 && <span className="sr-only">{t(badge[key][2], { count: badge[key][0] })}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
