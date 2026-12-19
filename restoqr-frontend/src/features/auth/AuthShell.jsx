import { useTranslation } from 'react-i18next';
import LanguageToggle from '../../components/LanguageToggle.jsx';
import { ThemeToggle } from '../../components/ui/index.js';

// The centred, chrome-free frame shared by the screens a limited session can reach (no staff header, no socket).
export default function AuthShell({ title, intro, children, headingRef }) {
  const { t } = useTranslation();
  return (
    <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center px-5 py-10">
      <div className="mb-2 flex justify-end gap-1 print:hidden">
        <ThemeToggle />
        <LanguageToggle />
      </div>
      <p className="text-xl font-bold text-primary print:hidden">{t('app.name')}</p>
      <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-2xl font-bold">
        {title}
      </h1>
      {intro && <p className="mb-6 mt-1 text-text-2">{intro}</p>}
      {children}
    </main>
  );
}
