import { render } from 'preact';
import { App } from './ui/App.tsx';
import { studio } from './ui/common.tsx';
import './ui/style.css';

const app = document.getElementById('app')!, say = (text: string) => { const p = document.createElement('p'); p.className = 'opening'; p.textContent = text; app.replaceChildren(p); };
// A large film takes a moment to read, and storage that never answers must not leave an empty page.
const slow = setTimeout(() => say('Opening your film…'), 600), patience = new Promise((resolve) => setTimeout(resolve, 12_000));
await Promise.race([patience, studio.start().catch((error) => { console.error(error); studio.note('This browser would not open its storage, so films cannot be kept here. Save a film file before you leave.', 'error'); })]);
clearTimeout(slow); app.replaceChildren();
try { render(<App />, app); } catch (error) { say(`The studio could not start: ${error instanceof Error ? error.message : error}`); throw error; }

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
