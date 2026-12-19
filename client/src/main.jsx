import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import './index.css';
import App from './App.jsx';
import { useLanguageStore } from './stores/languageStore';
import { setPageLanguage } from './i18n/domTranslate';

// One language on screen at a time: Hindi swaps every known English phrase, English restores it
const applyLanguage = (lang) => { document.documentElement.lang = lang; setPageLanguage(lang); };
applyLanguage(useLanguageStore.getState().language);
useLanguageStore.subscribe((state, prev) => { if (state.language !== prev.language) applyLanguage(state.language); });

// Offline support: the service worker saves the app and the latest flood data, so it keeps working
// when the signal drops. Production only (it would serve stale files during development).
// BASE_URL is "/" locally and "/CivicaX/" on GitHub Pages.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL;
    navigator.serviceWorker
      .register(`${base}sw.js`, { scope: base })
      .then((registration) => {
        // Pick up a new deploy within 30 minutes on a long-open tab
        setInterval(() => { if (navigator.onLine) registration.update().catch(() => {}); }, 30 * 60 * 1000);
      })
      .catch((error) => console.warn('[CivicaX] Offline support unavailable:', error.message));
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
