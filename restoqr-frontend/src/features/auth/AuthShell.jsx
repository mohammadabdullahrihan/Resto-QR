import { useTranslation } from 'react-i18next';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { Card, ThemeToggle } from '../../components/ui/index.js';
import LogoMark from './Brand.jsx';

// The centred, chrome-free frame shared by the screens a limited session can reach (no staff header, no socket):
// the logo lockup above one raised card that holds the title, the intro and the form.
export default function AuthShell({ title, intro, children, headingRef }) {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center px-5 py-8">
      <div className="mb-4 flex items-center gap-3 print:hidden">
        <LogoMark />
        <p className="mr-auto text-xl font-bold text-text">{t('app.name')}</p>
        <ThemeToggle />
        <LanguageToggle />
      </div>
      <Card variant="raised" padding="lg">
        <h1 ref={headingRef} tabIndex={-1} className="type-title text-text">
          {title}
        </h1>
        {intro && <p className="mb-6 mt-1 text-text-2">{intro}</p>}
        {!intro && <div className="mb-4" />}
        {children}
      </Card>
    </main>
  );
}
