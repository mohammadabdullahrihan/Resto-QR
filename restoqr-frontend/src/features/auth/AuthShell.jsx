import LanguageToggle from '../../components/LanguageToggle.jsx';
import { Illustration, ThemeToggle } from '../../components/ui/index.js';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { MotionRoot, m } from '../../components/motion/index.js';

// The centred, chrome-free frame shared by the screens a limited session can reach (no staff header, no socket):
// the logo lockup above one soft white card that holds the title, the intro and the form, with a round dish photo peeking over its corner
// (the home hero's language); from tablet width two more dishes sit on its sides and an optional `scene` illustration tops it. The card rises in; under reduced motion it only fades.
export default function AuthShell({ title, intro, scene, children, headingRef }) {
  return (
    <MotionRoot>
      <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center px-5 py-8">
        <div className="mb-4 flex items-center gap-3 print:hidden">
          <span className="mr-auto">
            <BrandLogo size="md" />
          </span>
          <ThemeToggle />
          <LanguageToggle />
        </div>
        <m.div
          className="surface-soft relative mt-8 p-5 pt-10 md:p-6 md:pt-10"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.2, 0, 0, 1] }}
        >
          <img
            src="/brand/dishes/kacchi-biryani.webp"
            width={320}
            height={320}
            alt=""
            decoding="async"
            className="absolute -top-8 right-6 size-16 rounded-full border-4 border-surface bg-surface object-cover elevate-soft print:hidden"
          />
          <img
            src="/brand/dishes/mango-lassi.webp"
            width={320}
            height={320}
            alt=""
            decoding="async"
            className="absolute -left-16 bottom-24 size-20 rounded-full border-4 border-surface bg-surface object-cover elevate-soft max-md:hidden print:hidden"
          />
          <img
            src="/brand/dishes/gulab-jamun.webp"
            width={320}
            height={320}
            alt=""
            decoding="async"
            className="absolute -right-12 bottom-8 size-20 rounded-full border-4 border-surface bg-surface object-cover elevate-soft max-md:hidden print:hidden"
          />
          {scene && (
            <div className="-mb-2 -mt-6 flex justify-center max-md:hidden print:hidden">
              <Illustration name={scene} />
            </div>
          )}
          <h1 ref={headingRef} tabIndex={-1} className="type-title text-text">
            {title}
          </h1>
          {intro && <p className="mb-6 mt-1 text-text-2">{intro}</p>}
          {!intro && <div className="mb-4" />}
          {children}
        </m.div>
      </main>
    </MotionRoot>
  );
}
