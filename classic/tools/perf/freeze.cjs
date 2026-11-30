// 30.11.2026 wie oft frieren Felder/Gebäude neu ein (plantmerge.ts Freezer)? node tools/perf/freeze.cjs [port]
const { chromium } = require('playwright');
(async () => {
  const PORT = process.argv[2] || 5174;
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(`http://localhost:${PORT}/?perf`, { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(() => { const s = window.__pog.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key); s.waveT = 1e9;
    const T = ['pea', 'wheat', 'well', 'blue', 'mill', 'cran', 'press', 'black', 'bakery', 'chili', 'compost', 'asp', 'myco', 'cab', 'lemon', 'nut', 'pea', 'wheat', 'blue', 'chili'];
    let k = 0; s.slots.forEach((sl, i) => { if (k >= T.length || sl.chest || sl.bench || s.fieldAt(i)) return; const n = s.fields.length; s.cheatBuild(i, T[k]); if (s.fields.length > n) k++; }); });
  await p.waitForTimeout(5000);
  console.table(await p.evaluate(async () => { const V = window.__pog.view, rows = [];
    for (const [slot, f] of V.fields) { const z = f.shadow; if (!z) continue; z.__n = 0; const fr = z.freeze.bind(z); z.freeze = () => { z.__n++; return fr(); }; rows.push({ slot, type: f.ftype, z }); }
    await new Promise(r => setTimeout(r, 10000));
    return rows.map(r => ({ slot: r.slot, type: r.type, builds10s: r.z.__n, frozen: r.z.frozen, parts: r.z.parts.length })); }));
  await b.close();
})();
