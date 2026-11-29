// Offline-App (29.11.2026): service worker for /classic/. Written into dist/sw.js by offline.vite.ts,
// the placeholders below are filled in there. Plain JS (runs in the worker, not bundled).
//  - install: downloads EVERY game file into the cache of this version (unchanged files are taken over from the
//    previous version by content hash, so an update only downloads what really changed). Fails if a file is missing -> the old
//    version stays until a complete download worked.
//  - fetch: game files always come from the cache (offline = online), Google fonts are cached on first use.
//  - a new version waits until the game says it is idle (main menu) and then takes over (message 'skip').
const VERSION = __VERSION__;
const BUILD = __BUILD__;
/** path -> content hash of every game file */
const HASHES = __FILES__;
const FILES = Object.keys(HASHES);
const FONT_CSS = __FONTS__;
const PREFIX = 'pog-classic-';
const CACHE = PREFIX + VERSION;
const FONT_CACHE = PREFIX + 'fonts';
const SCOPE = new URL(self.registration.scope);
const KNOWN = new Set(FILES);

/** path of a request relative to the game folder ('' -> index.html), or null when it is not ours */
function rel(url) {
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return null;
  const r = decodeURIComponent(url.pathname.slice(SCOPE.pathname.length));
  return r === '' ? 'index.html' : r;
}
const abs = f => new URL(f.split('/').map(encodeURIComponent).join('/'), SCOPE).href;

async function tell(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) c.postMessage(msg);
}

async function fetchRetry(url, opt, tries = 3) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, opt);
      if (r.ok || r.type === 'opaque') return r;
      throw new Error(r.status + ' ' + url);
    } catch (e) { if (i + 1 >= tries) throw e; await new Promise(res => setTimeout(res, 500 * (i + 1))); }
  }
}

const INDEX = abs('__pog-index.json'); // hashes of the files stored in a cache (for taking them over in an update)

async function install() {
  const cache = await caches.open(CACHE);
  // newest older version first: files with the same content hash are copied from there instead of downloaded
  const old = [];
  for (const k of (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE && k !== FONT_CACHE).reverse()) {
    const c = await caches.open(k), idx = await c.match(INDEX);
    if (idx) old.push({ c, h: await idx.json().catch(() => ({})) });
  }
  let done = 0, last = 0;
  const one = async f => {
    const url = abs(f);
    if (!(await cache.match(url))) {
      let res = null;
      for (const o of old) if (o.h[f] === HASHES[f]) { res = await o.c.match(url); if (res) break; }
      await cache.put(url, res || await fetchRetry(url, { cache: 'reload' }));
    }
    done++;
    const now = Date.now();
    if (now - last > 250 || done === FILES.length) { last = now; tell({ t: 'pog-sw-progress', done, total: FILES.length, version: VERSION }); }
  };
  const queue = FILES.slice();
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await one(queue.shift()); }));
  await cache.put(INDEX, new Response(JSON.stringify(HASHES), { headers: { 'content-type': 'application/json' } }));
  // fonts are nice to have: offline the game falls back to a system font
  try {
    const fc = await caches.open(FONT_CACHE);
    for (const css of FONT_CSS) {
      const r = await fetch(css, { mode: 'cors' });
      if (!r.ok) continue;
      const text = await r.clone().text();
      await fc.put(css, r);
      for (const m of text.matchAll(/url\((https:[^)]+)\)/g)) if (!(await fc.match(m[1]))) await fc.put(m[1], await fetch(m[1], { mode: 'cors' }));
    }
  } catch { /* no fonts offline */ }
}

self.addEventListener('install', e => { e.waitUntil(install()); });

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE && k !== FONT_CACHE) await caches.delete(k);
    await self.clients.claim();
    tell({ t: 'pog-sw-ready', version: VERSION, build: BUILD });
  })());
});

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.t === 'skip') self.skipWaiting();
  else if (d.t === 'info') e.source?.postMessage({ t: 'pog-sw-info', version: VERSION, build: BUILD, files: FILES.length });
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const fc = await caches.open(FONT_CACHE);
      const hit = await fc.match(req.url);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) fc.put(req.url, r.clone());
      return r;
    })());
    return;
  }
  const f = rel(url);
  if (f === null || !KNOWN.has(f)) return; // not a game file (e.g. PeerJS broker): normal network
  e.respondWith((async () => {
    const hit = await caches.match(abs(f), { cacheName: CACHE });
    if (hit) return hit;
    return fetch(req); // only before the first complete download
  })());
});
