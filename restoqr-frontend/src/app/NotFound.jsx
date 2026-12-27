import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import { EmptyState, buttonClass } from '../components/ui/index.js';
import Area from '../components/Area.jsx';
import AuthTopBar from '../features/auth/AuthTopBar.jsx';

/** The page for an address that does not exist: a way home at the top (logo, "Home", theme, language), a title, and the same way home below. */
export default function NotFound() {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = `${t('pages.notFound')} \u00b7 RestoQR`;
  }, [t]);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-4">
      <Area name="auth">
        <AuthTopBar />
      </Area>
      <main id="not-found-title" tabIndex={-1} className="outline-none">
        <EmptyState
          page
          as="h1"
          icon={SearchX}
          title={t('pages.notFound')}
          body={t('pages.notFoundBody')}
          action={
            <Link to="/" className={buttonClass({ variant: 'secondary' })}>
              {t('common.home')}
            </Link>
          }
        />
      </main>
    </div>
  );
}
