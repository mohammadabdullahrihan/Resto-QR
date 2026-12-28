import { lazy } from 'react';

// The public site (docs/02 §4.0): a layout route (header, footer, page transition) around six lazy pages and the four legal pages (one component). app/routes.jsx wraps this list in
// the guard (a signed-in user goes to their role home, an installed app to /login). Nothing from here is imported by the customer area.
const HomePage = lazy(() => import('./HomePage.jsx'));
const FeaturesPage = lazy(() => import('./FeaturesPage.jsx'));
const HowPage = lazy(() => import('./HowPage.jsx'));
const PricingPage = lazy(() => import('./PricingPage.jsx'));
const AboutPage = lazy(() => import('./AboutPage.jsx'));
const ContactPage = lazy(() => import('./ContactPage.jsx'));
const LegalPage = lazy(() => import('./LegalPage.jsx'));

export const marketingRoutes = [
  { index: true, element: <HomePage /> },
  { path: 'features', element: <FeaturesPage /> },
  { path: 'how-it-works', element: <HowPage /> },
  { path: 'pricing', element: <PricingPage /> },
  { path: 'about', element: <AboutPage /> },
  { path: 'contact', element: <ContactPage /> },
  { path: 'privacy', element: <LegalPage kind="privacy" /> },
  { path: 'terms', element: <LegalPage kind="terms" /> },
  { path: 'guest-privacy', element: <LegalPage kind="guestPrivacy" /> },
  { path: 'guest-terms', element: <LegalPage kind="guestTerms" /> },
];
