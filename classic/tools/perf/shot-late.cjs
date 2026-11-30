// 30.11.2026 Screenshot vom späten Hof (LATE-Szenario aus bench.cjs), Kamera weit oben. node tools/perf/shot-late.cjs out.png [port] [zoom]
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] || 'late.png', PORT = process.argv[3] || 5174;
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(`http://localhost:${PORT}/?perf`, { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => { Math.random = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(); }); // same plants in both builds
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(() => { const s = window.__pog.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key);
    for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true; s.waveT = 1e9;
    const T = ['pea', 'wheat', 'well', 'blue', 'mill', 'cran', 'press', 'black', 'bakery', 'chili', 'compost', 'asp', 'myco', 'cab', 'lemon', 'nut', 'pea', 'wheat', 'blue', 'chili'];
    let k = 0; s.slots.forEach((sl, i) => { if (k >= T.length || sl.chest || sl.bench || s.fieldAt(i)) return; const n = s.fields.length; s.cheatBuild(i, T[k]); if (s.fields.length > n) k++; }); });
  await p.waitForTimeout(6000);
  if (process.env.HALF) await p.evaluate(() => { for (const f of window.__pog.sim.fields) if (f.cy !== undefined) f.cy = 1.6; }); // growing
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out });
  await b.close();
})();
