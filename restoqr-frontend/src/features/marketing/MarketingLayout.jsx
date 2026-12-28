import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUp, Menu, X } from 'lucide-react';
import Area from '../../components/Area.jsx';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { Button, buttonClass, cx, ThemeToggle } from '../../components/ui/index.js';
import { AnimatePresence, DUR, EASE, m, MotionRoot, PageTransition, ScrollProgress } from '../../components/motion/index.js';
import { PageSkeleton } from './PageSkeleton.jsx';
import OfferBar from '../offer/OfferParts.jsx';
import { ContactButtons } from './blocks.jsx';
import { PhotoStack } from './Photos.jsx';
import { CONTACT, LEGAL, PAGES, siteOrigin, useJsonLd } from './site.js';

// The site chat (docs/02 H11) is its own chunk, fetched only after the page has painted and the browser is idle, and only here: the guest
// menu, the staff, admin and super apps and the sign-in pages never load it.
const ChatWidget = lazy(() => import('../chat/ChatWidget.jsx'));

function ChatMount({ hidden }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const start = () => setReady(true);
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(start, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(start, 1200);
    return () => clearTimeout(id);
  }, []);
  return ready ? (
    <Suspense fallback={null}>
      <ChatWidget hidden={hidden} />
    </Suspense>
  ) : null;
}

// The frame of every public page (docs/02 §4.0): skip link, sticky header, the page (fading in again when the page changes), footer.
// The header keeps Login visible on every width; on phones and tablets the page links sit in a disclosure under the header.

const linkClass = ({ isActive }) =>
  cx(buttonClass({ variant: 'ghost' }), isActive && 'bg-brand-soft text-brand-soft-fg hover:bg-brand-soft hover:text-brand-soft-fg');
const menuLinkClass = ({ isActive }) =>
  cx('flex min-h-12 items-center rounded-xl px-4 text-lg transition-ui', isActive ? 'bg-brand-soft font-bold text-brand-soft-fg' : 'text-text hover:bg-surface-2');

function Header({ onMenuChange }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  // The menu is open for the page it was opened on, so following a link closes it without an effect.
  const [openOn, setOpenOn] = useState(null);
  const open = openOn === pathname;
  const setOpen = (v) => setOpenOn(v ? pathname : null);
  const toggle = useRef(null);

  // The chat button steps aside while the menu is open (the layout owns that, it is not part of the header).
  useEffect(() => {
    onMenuChange?.(open);
  }, [open, onMenuChange]);

  // Esc closes it and hands focus back to the button that opened it.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setOpenOn(null);
      toggle.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-header border-b border-border-soft bg-bg">
      <OfferBar />
      <div className="mx-auto flex w-site items-center gap-1 px-4 py-2 md:gap-2 md:px-6">
        <Link to="/" className="mr-auto flex items-center rounded-lg" aria-label={t('marketing.nav.homeAria')}>
          <BrandLogo size="md" />
        </Link>
        <nav aria-label={t('marketing.nav.aria')} className="hidden items-center gap-1 lg:flex">
          {PAGES.map(([to, key]) => (
            <NavLink key={key} to={to} end={to === '/'} className={linkClass}>
              {t(`marketing.nav.${key}`)}
            </NavLink>
          ))}
        </nav>
        <ThemeToggle />
        <LanguageToggle />
        <Link to="/register" className={buttonClass({ variant: 'secondary', className: 'max-sm:hidden' })}>
          {t('marketing.nav.register')}
        </Link>
        <Link to="/login" className={buttonClass({ variant: 'primary' })}>
          {t('marketing.nav.login')}
        </Link>
        <Button
          ref={toggle}
          variant="ghost"
          icon
          className="lg:hidden"
          aria-label={t(open ? 'marketing.nav.menuClose' : 'marketing.nav.menuOpen')}
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen(!open)}
        >
          {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
        </Button>
      </div>
      <AnimatePresence>
        {open && (
          <m.nav
            key="menu"
            data-motion
            id="site-menu"
            aria-label={t('marketing.nav.aria')}
            className="absolute inset-x-0 top-full border-b border-border-soft bg-bg pb-4 elevate-lg lg:hidden"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: DUR.fast } }}
            transition={{ duration: DUR.base, ease: EASE }}
          >
            <ul className="mx-auto w-site space-y-1 px-4 pt-2 md:px-6">
              {PAGES.map(([to, key]) => (
                <li key={key}>
                  <NavLink to={to} end={to === '/'} className={menuLinkClass}>
                    {t(`marketing.nav.${key}`)}
                  </NavLink>
                </li>
              ))}
              {/* The header hides "Sign up" on phones (no room), so the menu has to carry it. */}
              <li className="sm:hidden">
                <NavLink to="/register" className={menuLinkClass}>
                  {t('marketing.nav.register')}
                </NavLink>
              </li>
            </ul>
          </m.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

/**
 * The close of every public page: a full orange field. The logo sits in a white tile (as on the login panel), then what the product is not,
 * the way to reach the team, two link columns (pages, account), a bottom row with the four legal links, the way back up and the copyright, and the name once more, very large.
 */
function Footer() {
  const { t } = useTranslation();
  const link = 'inline-flex min-h-11 items-center text-base text-primary-text underline-offset-4 hover:underline';
  const head = 'mb-2 text-lg font-bold text-primary-text';
  return (
    <footer className="mt-16 overflow-hidden bg-primary text-primary-text">
      <div className="mx-auto grid w-site gap-12 px-4 pb-12 pt-16 md:px-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <span className="inline-flex rounded-2xl bg-surface px-4 py-3 elevate-soft">
            <BrandLogo size="lg" />
          </span>
          <p className="mt-8 text-3xl font-bold leading-normal text-primary-text">{t('marketing.footer.tagline')}</p>
          <p className="mt-3 w-readable text-lg text-primary-text">{t('marketing.honest.money')}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link to="/contact" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              {t('marketing.footer.talk')}
            </Link>
            <ContactButtons variant="secondary" />
          </div>
          <PhotoStack className="mt-8" size="size-14" names={['kacchi-biryani', 'tehari', 'fried-hilsa', 'gulab-jamun']} />
        </div>
        <nav aria-label={t('marketing.footer.product')} className="lg:col-span-3 lg:col-start-7">
          <p className={head}>{t('marketing.footer.product')}</p>
          <ul>
            {PAGES.map(([to, key]) => (
              <li key={key}>
                <Link to={to} className={link}>
                  {t(`marketing.nav.${key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={t('marketing.footer.account')} className="lg:col-span-3">
          <p className={head}>{t('marketing.footer.account')}</p>
          <ul>
            <li>
              <Link to="/register" className={link}>
                {t('marketing.footer.register')}
              </Link>
            </li>
            <li>
              <Link to="/login" className={link}>
                {t('marketing.footer.login')}
              </Link>
            </li>
          </ul>
          <div className="mt-3">
            <LanguageToggle variant="secondary" />
          </div>
        </nav>
      </div>
      <div className="mx-auto w-site px-4 md:px-6">
        <div className="flex flex-col gap-2 border-t border-primary-text/40 py-6 text-base text-primary-text md:flex-row md:items-center md:justify-between md:gap-8">
          <nav aria-label={t('marketing.footer.legal')}>
            <ul className="flex flex-wrap gap-x-6">
              {LEGAL.map(([to, key]) => (
                <li key={key}>
                  <Link to={to} className={link}>
                    {t(`marketing.footer.${key}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex shrink-0 flex-wrap items-center gap-x-6">
            <a href="#main" className={link}>
              <ArrowUp aria-hidden="true" className="mr-1 size-5" />
              {t('marketing.footer.top')}
            </a>
            <p>
              {t('marketing.footer.rights')} {new Date().getFullYear()}
            </p>
          </div>
        </div>
      </div>
      <p aria-hidden="true" className="mx-auto h-20 w-site select-none overflow-hidden px-4 text-display font-bold text-primary-text/20 md:h-40 md:px-6 md:text-display-lg lg:h-52">
        {'RestoQR'}
      </p>
    </footer>
  );
}

function Frame() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const main = useRef(null);
  const last = useRef(pathname);
  const [menuOpen, setMenuOpen] = useState(false);

  // A new page starts at the top, and keyboard and screen-reader users land on its content (not left on the link they used).
  // It compares paths (not "first run"), so the first paint, React's dev double-run and #section links never steal focus.
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="min-h-screen-dvh text-text">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-surface focus:p-3 focus:text-primary">
        {t('marketing.skip')}
      </a>
      <ScrollProgress />
      <Header onMenuChange={setMenuOpen} />
      <main id="main" ref={main} tabIndex={-1} className="focus:outline-none">
        <Suspense fallback={<PageSkeleton />}>
          <PageTransition routeKey={(p) => p}>
            <Outlet />
          </PageTransition>
        </Suspense>
      </main>
      <Footer />
      <ChatMount hidden={menuOpen} />
    </div>
  );
}

/** The public site's layout route. Its strings live in the lazily loaded "marketing" area, so a customer's menu never carries them. */
export default function MarketingLayout() {
  const origin = siteOrigin();
  useJsonLd('site', {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${origin}/#org`,
        name: 'RestoQR',
        url: `${origin}/`,
        logo: `${origin}/icon-512.png`,
        ...(CONTACT ? { contactPoint: { '@type': 'ContactPoint', telephone: `+${CONTACT}`, contactType: 'sales', areaServed: 'BD', availableLanguage: ['bn', 'en'] } } : {}),
      },
      { '@type': 'WebSite', '@id': `${origin}/#site`, url: `${origin}/`, name: 'RestoQR', inLanguage: ['bn', 'en'], publisher: { '@id': `${origin}/#org` } },
    ],
  });
  return (
    <Area name="marketing">
      <MotionRoot>
        <Frame />
      </MotionRoot>
    </Area>
  );
}
