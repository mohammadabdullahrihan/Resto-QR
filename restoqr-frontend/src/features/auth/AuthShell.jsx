import LanguageToggle from '../../components/LanguageToggle.jsx';
import { ThemeToggle } from '../../components/ui/index.js';
import { BrandLogo } from '../../components/BrandLogo.jsx';

// The centred, chrome-free frame shared by the screens a limited session can reach (no staff header, no socket):
// the logo lockup above one white panel that holds the title, the intro and the form.
export default function AuthShell({ title, intro, children, headingRef }) {
  return (
    <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center px-5 py-8">
      <div className="mb-4 flex items-center gap-3 print:hidden">
        <span className="mr-auto">
          <BrandLogo size="md" />
        </span>
        <ThemeToggle />
        <LanguageToggle />
      </div>
      <div className="rounded-3xl bg-surface p-5 md:p-6">
        <h1 ref={headingRef} tabIndex={-1} className="type-title text-text">
          {title}
        </h1>
        {intro && <p className="mb-6 mt-1 text-text-2">{intro}</p>}
        {!intro && <div className="mb-4" />}
        {children}
      </div>
    </main>
  );
}
