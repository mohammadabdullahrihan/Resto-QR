import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { buttonClass, cx, ThemeToggle } from '../../components/ui/index.js';

/** The first thing a keyboard or screen-reader user meets: a link past the header to the page's heading (the form). */
export function SkipLink({ target }) {
  const { t } = useTranslation();
  return (
    <a href={`#${target}`} className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-toast focus:rounded-md focus:bg-surface focus:p-3 focus:text-primary">
      {t('auth.skip')}
    </a>
  );
}

/**
 * The strip above every sign-in screen: a visible "Go home" link at the TOP-left (not hidden under the form), the logo as a link to the
 * home page too, and the theme and language switches. On phones the logo sits on its own line under the strip so the four controls fit (without the home link there are only two controls, so the logo stays in the strip).
 * `panel`: the orange brand panel already shows the logo from lg up, so the logo here is for smaller screens only.
 * `home={false}`: a limited session (temporary password, 2FA set-up) has nowhere to go but the form, so no home links.
 */
export default function AuthTopBar({ home = true, panel = false, className }) {
  const { t } = useTranslation();
  const logoClass = cx('rounded-lg', panel && 'lg:hidden');
  const logo = home ? (
    <Link to="/" aria-label={t('auth.topBar.homeAria')} className={cx(logoClass, 'inline-flex')}>
      <BrandLogo size="md" />
    </Link>
  ) : (
    <span className={cx(logoClass, 'inline-flex')}>
      <BrandLogo size="md" />
    </span>
  );
  return (
    <div className={cx('print:hidden', className)}>
      <div className="flex items-center gap-2">
        <span className={home ? 'max-sm:hidden' : undefined}>{logo}</span>
        {home && (
          <Link to="/" className={buttonClass({ variant: 'ghost', className: 'max-sm:-ml-2' })}>
            <ArrowLeft aria-hidden="true" className="size-5" />
            {t('common.home')}
          </Link>
        )}
        <span className="mr-auto" />
        <ThemeToggle />
        <LanguageToggle />
      </div>
      {home && <div className="mt-3 sm:hidden">{logo}</div>}
    </div>
  );
}
