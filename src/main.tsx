import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { setServiceWorkerUpdater } from './core/pwa/serviceWorker';
import { App } from './app/App';
import './shared/styles/tokens.css';
import './shared/styles/app.css';
import './shared/styles/glass.css';

if (import.meta.env.PROD) {
  // Defer service-worker work until after the first paint; Android Chrome can
  // otherwise contend with IndexedDB and audio initialization during startup.
  window.setTimeout(() => {
    try {
      if (!('serviceWorker' in navigator)) return;
      const updateSW = registerSW({
        immediate: false,
        onNeedRefresh() { window.dispatchEvent(new Event('aura:pwa-update-available')); },
        onOfflineReady() { window.dispatchEvent(new Event('aura:pwa-offline-ready')); }
      });
      setServiceWorkerUpdater(updateSW);
    } catch (error) {
      console.warn('Aura OS: Service Worker registration skipped.', error);
    }
  }, 1200);
}

const root = document.getElementById('root');
if (!root) throw new Error('Не найден корневой элемент приложения.');

createRoot(root).render(<StrictMode><App /></StrictMode>);
