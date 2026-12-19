import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { i18nReady } from './i18n/index.js';
import App from './app/App.jsx';

// Render even when the shared strings could not be fetched (offline cold start in a language that was never
// cached): screens then show their keys, but the app is usable and a reload retries, instead of a blank page.
const start = () =>
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
i18nReady.then(start, start);
