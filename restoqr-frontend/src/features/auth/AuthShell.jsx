import { useRef } from 'react';
import { Illustration } from '../../components/ui/index.js';
import ShieldHero from './ShieldHero.jsx';
import { MotionRoot, m } from '../../components/motion/index.js';
import AuthTopBar, { SkipLink } from './AuthTopBar.jsx';
import useArrivalFocus from './useArrivalFocus.js';
import useDocTitle from './useDocTitle.js';

// The centred, chrome-free frame shared by the screens a limited session can reach (no staff header, no socket):
// the logo lockup above one soft white card that holds the title, the intro and the form
// (the home hero's language). An optional `scene` 3D picture sits half over the card's top edge. The card rises in; under reduced motion it only fades.
// `home={false}`: a limited session (forced password change, 2FA set-up) has no home to go to, so no home links (they would only bounce back).
export default function AuthShell({ title, intro, scene, children, headingRef, home = true }) {
  const own = useRef(null);
  const heading = headingRef ?? own;
  useDocTitle(title);
  useArrivalFocus(heading);
  return (
    <MotionRoot>
      <SkipLink target="auth-title" />
      <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center px-5 py-8">
        <AuthTopBar home={home} className="mb-4" />
        <m.div
          className={`surface-soft relative p-5 md:p-6 ${scene ? 'mt-20 pt-0 md:pt-0' : 'mt-8 pt-6 md:pt-8'}`}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.2, 0, 0, 1] }}
        >
          {/* The 3D picture sits half over the card's top edge (the home hero's language), then the title with real room below it. */}
          {scene && (
            <div className="-mt-14 mb-5 flex justify-center print:hidden">
              {scene === 'shield' ? <ShieldHero /> : <Illustration name={scene} />}
            </div>
          )}
          <h1 id="auth-title" ref={heading} tabIndex={-1} className="type-title text-text focus:outline-none">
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
