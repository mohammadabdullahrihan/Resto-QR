import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { i18nReady } from './i18n/index.js';

// A guest (a table QR: /r/...) gets the small guest app; everyone else gets the full one (public site, sign-in, staff, admin). Both are
// loaded here, not imported at the top, so a guest never downloads the other one; they start loading together with the strings.
const isGuest = window.location.pathname.startsWith('/r/');
const loadApp = () => (isGuest ? import('./app/CustomerApp.jsx') : import('./app/App.jsx'));

// Render even when the shared strings could not be fetched (offline cold start in a language that was never
// cached): screens then show their keys, but the app is usable and a reload retries, instead of a blank page.
const appReady = loadApp();
const start = () =>
  appReady.then(({ default: Root }) =>
    createRoot(document.getElementById('root')).render(
      <StrictMode>
        <Root />
      </StrictMode>,
    ),
  );
i18nReady.then(start, start);
