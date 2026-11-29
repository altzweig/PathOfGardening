// Offline-App (29.11.2026): registers the service worker (sw.js, written by offline.vite.ts) so the game is
// downloaded completely on the first visit and then starts without internet (also as app on the home screen).
// Menu badge: arrow + percent while downloading, check mark when everything is offline. Build number in Credits.
// Koop needs the internet (PeerJS broker): without a connection the Koop button is switched off.
declare const __BUILD__: { build: string; sha: string; date: string };
export const BUILD = __BUILD__;
export const buildLine = () => `Build ${BUILD.build} · ${BUILD.sha} · ${BUILD.date}`;

const ICON_DL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 9.2 4.4 4.4 0 0 0 7 18z" fill="none" stroke="currentColor" stroke-width="2"/><path d="m9 13 2.2 2.2L15.5 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let badge: HTMLElement | null = null;
function show(html: string, cls: string) {
  if (!badge) { badge = document.createElement('div'); badge.id = 'offBadge'; document.querySelector('#menu')?.appendChild(badge); }
  badge.className = cls; badge.innerHTML = html;
}

/** switches the Koop button off while there is no internet (no PeerJS errors, no hanging lobby) */
export function watchCoop(btn: HTMLButtonElement) {
  const upd = () => { btn.disabled = !navigator.onLine; btn.classList.toggle('offline', !navigator.onLine); };
  addEventListener('online', upd); addEventListener('offline', upd); upd();
}

/** isIdle: true while no game runs (main menu); a downloaded update is switched on only then (page reloads) */
export function startOffline(isIdle: () => boolean) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !isSecureContext) return;
  const sw = navigator.serviceWorker;
  let ready = !!sw.controller, wantReload = false;
  sw.addEventListener('message', e => {
    const d = e.data || {};
    if (d.t === 'pog-sw-progress' && !ready) show(`${ICON_DL}<b>${Math.floor(d.done / d.total * 100)}%</b>`, 'dl');
    if (d.t === 'pog-sw-ready' || d.t === 'pog-sw-info') { ready = true; show(ICON_OK, 'ok'); }
  });
  sw.addEventListener('controllerchange', () => { if (wantReload) location.reload(); });
  if (sw.controller) { show(ICON_OK, 'ok'); sw.controller.postMessage({ t: 'info' }); }
  navigator.storage?.persist?.().catch(() => { /* browser decides */ });
  sw.register('./sw.js').then(reg => {
    const tryApply = () => {
      const w = reg.waiting;
      if (!w || !sw.controller) return; // first install activates by itself
      if (isIdle()) { wantReload = true; w.postMessage({ t: 'skip' }); }
    };
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') tryApply(); });
    });
    setInterval(tryApply, 3000);
    setInterval(() => reg.update().catch(() => { /* offline */ }), 30 * 60e3);
  }).catch(() => { /* no offline mode, the game still runs */ });
}
