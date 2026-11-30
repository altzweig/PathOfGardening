// 30.11.2026 Vorher/Nachher-Messung (Thread "Performance maximal optimieren"). Dev-Server: cd classic && npx vite --port 5174
// node tools/perf/bench.cjs [pc|handy] [N=117]   LATE=1: später Hof (viele Felder + Gebäude, per Cheat gebaut)
// frameJs = ganze Spiel-Frame-Funktion (Sim + View + three.js-Rendern, GL-Zeichenbefehle abgeschaltet) = CPU-Kosten
// frameJsDraw = dasselbe mit echten Draw Calls (Befehle an die GPU), rafMs = Bildzeit mit SwiftShader (GPU-Last, nur relativ)
const { chromium } = require('playwright');
const DEV = { pc: { viewport: { width: 960, height: 540 } }, handy: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } };
(async () => {
  const dev = process.argv[2] || 'pc', N = +(process.argv[3] || 117), PORT = process.env.PORT || 5174;
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext(DEV[dev])).newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(`http://localhost:${PORT}/?perf`, { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.waitForTimeout(1000);
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(() => { const s = window.__pog.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key);
    for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true; s.waveT = 1e9; s.addXP = () => {};
    const up = s.update.bind(s); s.update = dt => { s.players[0].hp = s.maxHp; up(dt); }; });
  if (process.env.LATE) { await p.evaluate(() => { const s = window.__pog.sim, T = ['pea', 'wheat', 'well', 'blue', 'mill', 'cran', 'press', 'black', 'bakery', 'chili', 'compost', 'asp', 'myco', 'cab', 'lemon', 'nut', 'pea', 'wheat', 'blue', 'chili'];
    let k = 0; s.slots.forEach((sl, i) => { if (k >= T.length || sl.chest || sl.bench || s.fieldAt(i)) return; const n = s.fields.length; s.cheatBuild(i, T[k]); if (s.fields.length > n) k++; }); }); await p.waitForTimeout(4000); }
  if (dev === 'handy') { const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
  await p.evaluate(() => { const gl = window.__core.renderer.getContext(); window.__pc = { calls: 0, tris: 0, noDraw: false };
    for (const m of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = gl[m].bind(gl); gl[m] = (...a) => { window.__pc.calls++; window.__pc.tris += (a[1] / 3) * (m.endsWith('Instanced') ? a[a.length - 1] : 1); if (!window.__pc.noDraw) f(...a); }; }
    const G = window.__pog, fr = G.frame.bind(G); window.__fj = { t: 0, n: 0 }; G.frame = (...a) => { const t = performance.now(); fr(...a); window.__fj.t += performance.now() - t; window.__fj.n++; }; });
  // fixed resolution while measuring (the automatic resolution would change it in between)
  await p.evaluate(async () => { const C = window.__core; if ('dyn' in C.gfx) { C.gfx.dyn = false; C.applyQuality(); } });
  const measure1 = (noDraw, ms) => p.evaluate(async ([noDraw, ms]) => { window.__pc.noDraw = noDraw;
    await new Promise(r => setTimeout(r, 2000)); window.__pc.calls = 0; window.__pc.tris = 0; window.__fj.t = 0; window.__fj.n = 0;
    const t0 = performance.now(); let frames = 0; await new Promise(r => { const f = () => { frames++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
    return { js: window.__fj.t / Math.max(1, window.__fj.n), raf: (performance.now() - t0) / frames, calls: window.__pc.calls / frames, tris: window.__pc.tris / frames };
  }, [noDraw, ms]);
  const measure = async label => { const a = await measure1(true, 6000), g = await measure1(false, 8000);
    return { label, frameJs: +a.js.toFixed(2), frameJsDraw: +g.js.toFixed(2), rafMs: +g.raf.toFixed(1), calls: Math.round(g.calls), ktris: Math.round(g.tris / 1000) }; };
  const out = [];
  out.push(await measure((process.env.LATE ? 'spät ' : '') + '0 Gegner'));
  await p.evaluate(N => { const s = window.__pog.sim, T = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'stump'].filter(t => s.cfg.enemies[t]);
    for (let i = 0; i < N; i++) { s.spawnEnemy(T[i % T.length], i * 2.39996); const e = s.enemies[s.enemies.length - 1]; if (!e) continue; const r = 3 + Math.sqrt(i / N) * 8; e.x = Math.cos(i * 2.39996) * r; e.z = Math.sin(i * 2.39996) * r; e.maxHp = 1e9; e.hp = 6e8; e.dmgMul = 0; }
  }, N);
  await p.waitForTimeout(2000);
  out.push(await measure((process.env.LATE ? 'spät ' : '') + N + ' Gegner'));
  console.log(dev); console.table(out);
  await b.close();
})();
