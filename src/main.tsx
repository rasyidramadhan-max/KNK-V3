import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {
  attachPeriodicSwUpdateCheck,
  markSwUpdateAvailable,
  registerSwUpdateHandler,
  type UpdateSWFn,
} from './utils/swUpdate';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadingOnControl = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadingOnControl) return;
    reloadingOnControl = true;
    window.location.reload();
  });

  let updateSWRef: UpdateSWFn | undefined;
  updateSWRef = registerSW({
    immediate: true,
    onNeedRefresh() {
      markSwUpdateAvailable(updateSWRef);
    },
    onRegisteredSW(_swUrl, registration) {
      attachPeriodicSwUpdateCheck(registration, { intervalMs: 60_000 });
    },
  });

  registerSwUpdateHandler(updateSWRef);

  window.addEventListener('bakeflow:sw-update', () => {
    markSwUpdateAvailable(updateSWRef);
  });
}

createRoot(document.getElementById('root')!).render(<App />);
