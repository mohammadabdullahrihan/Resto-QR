import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Inbox } from 'lucide-react';
import { cx } from '../../components/ui/index.js';
import { m, SPRING } from '../../components/motion/index.js';
import { useInquiryCounts } from './api.js';

const LINKS = [
  { to: '/super', end: true, key: 'restaurants', Icon: Building2 },
  { to: '/super/inquiries', key: 'inquiries', Icon: Inbox },
];

/** The two places of the super admin area. The inquiries entry carries the number of new messages; the number pops when it changes. */
export default function SuperNav() {
  const { t } = useTranslation();
  const counts = useInquiryCounts();
  const unread = counts.data?.new ?? 0;
  return (
    <nav aria-label={t('super.nav.label')} className="mb-6 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border-2 border-surface bg-surface-2 p-1 elevate-soft no-scrollbar">
      {LINKS.map(({ to, end, key, Icon }) => (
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
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              {t(`super.nav.${key}`)}
              {key === 'inquiries' && unread > 0 && (
                <m.span
                  key={unread}
                  initial={{ scale: 1.5 }}
                  animate={{ scale: 1 }}
                  transition={SPRING}
                  data-testid="inquiry-badge"
                  aria-hidden="true"
                  className="min-w-6 rounded-full bg-primary px-2 text-center text-caption font-bold text-primary-text"
                >
                  {unread}
                </m.span>
              )}
              {key === 'inquiries' && unread > 0 && <span className="sr-only">{t('super.nav.newCount', { count: unread })}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
