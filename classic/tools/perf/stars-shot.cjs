const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://localhost:' + (process.env.PORT || 5174) + '/?perf', { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(() => { const s = window.__pog.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key); for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true; s.waveT = 1e9;
    const T = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'stump']; T.forEach((t, i) => { s.spawnEnemy(t, i); const e = s.enemies[s.enemies.length - 1]; e.x = pl.x + Math.cos(i) * 2.5; e.z = pl.z + Math.sin(i) * 2.5; e.stun = 1e6; e.stunMax = 1e6; e.dmgMul = 0; }); });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: process.argv[2], timeout: 180000 });
  console.log('errors', errs.length, errs.slice(0, 3));
  await b.close();
})();
