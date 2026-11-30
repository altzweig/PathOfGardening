// 30.11.2026: CPU-Profil (Self-Time je Funktion) mit N Gegnern im Kampf. Dev-Server: cd classic && npx vite --port 5174
// node tools/perf/prof.cjs [N=117] [sekunden=6] [port=5174]
const { chromium } = require('playwright');
(async () => {
  const N = +(process.argv[2] || 117), SEC = +(process.argv[3] || 6), PORT = process.argv[4] || 5174;
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(`http://localhost:${PORT}/?perf`, { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(N => { const G = window.__pog, s = G.sim, pl = s.players[0];
    if (pl.offers) s.pick(pl.id, pl.offers[0].key); for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true; s.waveT = 1e9; s.addXP = () => {};
    const T = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'stump'].filter(t => s.cfg.enemies[t]);
    for (let i = 0; i < N; i++) { s.spawnEnemy(T[i % T.length], i * 2.39996); const e = s.enemies[s.enemies.length - 1]; if (!e) continue; const r = 3 + Math.sqrt(i / N) * 8; e.x = Math.cos(i * 2.39996) * r; e.z = Math.sin(i * 2.39996) * r; e.maxHp = 1e9; e.hp = 6e8; e.dmgMul = 0; }
    // the player never dies, nothing ever reaches the chest
    const up = s.update.bind(s); s.update = dt => { s.players[0].hp = s.maxHp; up(dt); };
    // noDraw: CPU only (SwiftShader draw time would swamp everything)
    const gl = window.__core.renderer.getContext(); for (const m of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) gl[m] = () => {};
  }, N);
  if (process.env.LATE) { await p.evaluate(() => { const s = window.__pog.sim, T = ['pea', 'wheat', 'well', 'blue', 'mill', 'cran', 'press', 'black', 'bakery', 'chili', 'compost', 'asp', 'myco', 'cab', 'lemon', 'nut', 'pea', 'wheat', 'blue', 'chili'];
    let k = 0; s.slots.forEach((sl, i) => { if (k >= T.length || sl.chest || sl.bench || s.fieldAt(i)) return; const n = s.fields.length; s.cheatBuild(i, T[k]); if (s.fields.length > n) k++; }); }); await p.waitForTimeout(3000); }
  await p.waitForTimeout(2000);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  const f0 = await p.evaluate(() => { window.__fr = 0; const f = () => { window.__fr++; requestAnimationFrame(f); }; requestAnimationFrame(f); return 0; });
  await cdp.send('Profiler.start'); const t0 = Date.now(); await p.waitForTimeout(SEC * 1000);
  const { profile } = await cdp.send('Profiler.stop'); const frames = await p.evaluate(() => window.__fr), dt = (Date.now() - t0) / frames;
  const self = new Map(), byId = new Map(profile.nodes.map(n => [n.id, n])), cnt = new Map();
  for (const s of profile.samples) cnt.set(s, (cnt.get(s) || 0) + 1);
  const total = profile.samples.length;
  for (const [id, c] of cnt) { const n = byId.get(id), cf = n.callFrame, k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + c); }
  const enemies = await p.evaluate(() => window.__pog.sim.enemies.length);
  console.log(`Gegner ${enemies}, ${dt.toFixed(1)} ms/Frame (CPU, ohne Zeichnen), Samples ${total}`);
  console.table([...self].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, c]) => ({ fn: k, pct: +(100 * c / total).toFixed(1), msPerFrame: +(dt * c / total).toFixed(2) })));
  // inclusive time of the game's own functions (src/), to see which part of the frame costs what
  const kids = new Map(profile.nodes.map(n => [n.id, n.children || []])), incl = new Map();
  const tot = id => { const n = byId.get(id); let c = cnt.get(id) || 0; for (const k of kids.get(id)) c += tot(k); n.__t = c; return c; };
  tot(profile.nodes[0].id);
  const walk = (id, stack) => { const n = byId.get(id), cf = n.callFrame; const own = /\/src\//.test(cf.url); const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`;
    if (own && !stack.has(k)) { incl.set(k, (incl.get(k) || 0) + n.__t); stack = new Set(stack); stack.add(k); } for (const c of kids.get(id)) walk(c, stack); };
  walk(profile.nodes[0].id, new Set());
  console.table([...incl].sort((a, b) => b[1] - a[1]).slice(0, +(process.env.TOP || 35)).map(([k, c]) => ({ fn: k, pct: +(100 * c / total).toFixed(1), msPerFrame: +(dt * c / total).toFixed(2) })));
  await b.close();
})();
