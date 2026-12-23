import { render } from 'preact';
import { App } from './ui/App.tsx';
import { studio } from './ui/common.tsx';
import './ui/style.css';

await studio.start().catch((error) => { console.error(error); studio.note('This browser would not open its storage, so films cannot be kept here. Save a film file before you leave.', 'error'); });
render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const registration = await navigator.serviceWorker.register('./sw.js').catch(() => null), had = !!navigator.serviceWorker.controller;
  const offer = (worker: ServiceWorker | null) => { if (worker && had) studio.note('A new version of the studio is ready.', 'info', { label: 'Reload', run: () => { void studio.saveNow().then(() => worker.postMessage('take-over')); } }); };
  const follow = (w: ServiceWorker | null) => w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  if (registration?.waiting) offer(registration.waiting);
  follow(registration?.installing ?? null);
  registration?.addEventListener('updatefound', () => follow(registration.installing));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
}
