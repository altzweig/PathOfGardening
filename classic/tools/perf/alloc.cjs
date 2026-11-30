// 30.11.2026 Allokationen pro Frame (Sampling-Heap-Profil, wer erzeugt Müll). node tools/perf/alloc.cjs [N=117] [port]
const { chromium } = require('playwright');
(async () => {
  const N = +(process.argv[2] || 117), PORT = process.argv[3] || 5174;
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage();
  await p.goto(`http://localhost:${PORT}/?perf`, { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(N => { const s = window.__pog.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key); s.waveT = 1e9; s.addXP = () => {};
    const up = s.update.bind(s); s.update = dt => { s.players[0].hp = s.maxHp; up(dt); };
    const T = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'stump'].filter(t => s.cfg.enemies[t]);
    for (let i = 0; i < N; i++) { s.spawnEnemy(T[i % T.length], i * 2.39996); const e = s.enemies[s.enemies.length - 1]; if (!e) continue; const r = 3 + Math.sqrt(i / N) * 8; e.x = Math.cos(i * 2.39996) * r; e.z = Math.sin(i * 2.39996) * r; e.maxHp = 1e9; e.hp = 6e8; e.dmgMul = 0; }
    const gl = window.__core.renderer.getContext(); for (const m of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) gl[m] = () => {}; }, N);
  await p.waitForTimeout(2000);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('HeapProfiler.enable'); await p.evaluate(() => { window.__fr = 0; const f = () => { window.__fr++; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const f0 = await p.evaluate(() => window.__fr);
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await p.waitForTimeout(6000);
  const { profile } = await cdp.send('HeapProfiler.stopSampling'); const frames = await p.evaluate(() => window.__fr) - f0;
  const self = new Map(); let total = 0;
  const walk = n => { const cf = n.callFrame, k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + n.selfSize); total += n.selfSize; (n.children || []).forEach(walk); };
  walk(profile.head);
  console.log(`${frames} Frames, ${(total / frames / 1024).toFixed(0)} KB/Frame alloziert`);
  console.table([...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => ({ fn: k, kbPerFrame: +(v / frames / 1024).toFixed(1) })));
  await b.close();
})();
