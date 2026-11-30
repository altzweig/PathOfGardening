// 30.11.2026 Erntetest: Spielfigur harkt das Startfeld, Bilder vor/während/nach (Freezer/Merge prüfen). node tools/perf/harvest-shot.cjs prefix [port]
const { chromium } = require('playwright');
(async () => {
  const pre = process.argv[2], PORT = process.argv[3] || 5174;
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 900, height: 600 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`http://localhost:${PORT}/?perf`, { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(() => { const G = window.__pog, s = G.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key);
    for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true; s.waveT = 1e9; G.tut?.hide?.();
    const f = s.fields[0]; window.__f = f; pl.x = f.x - 1.1; pl.z = f.z; });
  await p.waitForTimeout(2500);
  const info = () => p.evaluate(() => { const v = window.__pog.view.fields.get(window.__f.slot); return JSON.stringify({ stage: JSON.stringify(window.__f).slice(0, 0) + (window.__f.prog ?? '') + '|' + (window.__f.harv ?? ''), frozen: v.shadow?.frozen, vis: v.fruits.filter(m => m.visible).length }); });
  console.log('vorher', await info()); await p.screenshot({ path: pre + '-1.png' });
  // crop states straight in the sim: just harvested (cyc 1, ct 0), growing (cyc 1, half), being harvested (cyc 0, half)
  const st = async (cyc, k, n) => { await p.evaluate(([cyc, k]) => { const f = window.__f, s = window.__pog.sim, P = s.cfg.plants[f.type] || {};
      f.cyc = cyc; f.ct = k * (cyc ? (P.rest ?? P.grow ?? 10) : (P.harvest ?? 6)); }, [cyc, k]); await p.waitForTimeout(900); console.log(n, await info()); await p.screenshot({ path: pre + '-' + n + '.png' }); };
  await st(1, .05, 2); await st(1, .7, 3); await st(0, .5, 4);
  console.log('Fehler:', errs.slice(0, 5));
  await b.close();
})();
