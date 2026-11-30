// 30.11.2026: sucht NaN/Inf-Pixel im Szenenbild (vor dem Bloom). Ein einziges NaN-Pixel verschmiert der Bloom zu einem
// schwarzen Kasten über den halben Bildschirm. Dev-Server: cd classic && npx vite --port 5174
// node tools/perf/nan.cjs [sekunden] [szenario: all|boss|frost|earth|fire]
const { chromium } = require('playwright');
(async () => {
  const SEC = +(process.argv[2] || 60), SCEN = process.argv[3] || 'all';
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 480, height: 270 } })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.type(), m.text().slice(0, 300)); });
  // NaN/Inf from JavaScript: every float uniform and every float buffer upload is checked (name of the uniform, size of the buffer)
  await p.addInitScript(() => {
    window.__jsnan = { uni: {}, buf: {} };
    const P = WebGL2RenderingContext.prototype, bad = v => { for (let i = 0; i < v.length; i++) if (!Number.isFinite(v[i])) return true; return false; };
    const gul = P.getUniformLocation; P.getUniformLocation = function (pr, name) { const l = gul.call(this, pr, name); if (l) l.__n = name; return l; };
    for (const f of ['uniform1f', 'uniform2f', 'uniform3f', 'uniform4f']) { const o = P[f]; P[f] = function (l, ...a) { if (bad(a)) { const k = l && l.__n; window.__jsnan.uni[k] = (window.__jsnan.uni[k] || 0) + 1; if (!window.__jsnan.stack && k) window.__jsnan.stack = k + ' ' + new Error().stack.split('\n').slice(2, 9).join(' | '); } return o.call(this, l, ...a); }; }
    for (const f of ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniformMatrix3fv', 'uniformMatrix4fv']) { const o = P[f]; P[f] = function (l, ...a) { const v = a[a.length - 1]; if (v && v.length !== undefined && bad(v)) { const k = l && l.__n; window.__jsnan.uni[k] = (window.__jsnan.uni[k] || 0) + 1; if (!window.__jsnan.stack && k) window.__jsnan.stack = k + ' ' + new Error().stack.split('\n').slice(2, 9).join(' | '); } return o.call(this, l, ...a); }; }
    for (const f of ['bufferData', 'bufferSubData']) { const o = P[f]; P[f] = function (...a) { const v = a.find(x => x instanceof Float32Array); if (v && bad(v)) { let i = 0; while (Number.isFinite(v[i])) i++; const k = f + ':' + v.length; window.__jsnan.buf[k] = (window.__jsnan.buf[k] || 0) + 1; if (!window.__jsnan.bstack) window.__jsnan.bstack = k + ' @' + i + ' ' + new Error().stack.split('\n').slice(2, 9).join(' | '); } return o.apply(this, a); }; }
  });
  await p.goto('http://localhost:' + (process.env.PORT || 5174) + '/?perf', { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(true)); await p.waitForTimeout(3000);
  await p.evaluate(SCEN => {
    const G = window.__pog, s = G.sim, C = window.__core, pl = s.players[0];
    if (pl.offers) s.pick(pl.id, pl.offers[0].key);
    for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true;
    try { s.cheat(pl.id, 'research.all', 1); } catch (e) { console.log('cheat', e.message); }
    // NaN probe: read the scene target right before the bloom (and the bloom result) every frame
    const gl = C.renderer.getContext(); window.__nan = { frames: 0, bad: 0, badPost: 0, log: [] };
    const br = C.bloom.render.bind(C.bloom);
    const scan = (rt, tag) => {
      const w = rt.width, h = rt.height, props = C.renderer.properties.get(rt);
      gl.bindFramebuffer(gl.FRAMEBUFFER, props.__webglFramebuffer); const a = new Float32Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, a);
      let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      for (let i = 0; i < a.length; i += 4) if (!Number.isFinite(a[i]) || !Number.isFinite(a[i + 1]) || !Number.isFinite(a[i + 2]) || !Number.isFinite(a[i + 3])) { n++; const px = (i / 4) % w, py = Math.floor(i / 4 / w); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
      return n ? { tag, n, box: [x0, y0, x1, y1], w, h } : null;
    };
    C.bloom.render = (r, wb, rb, dt, mask) => {
      window.__nan.frames++;
      const pre = scan(rb, 'scene'); if (pre) { window.__nan.bad++; if (window.__nan.log.length < 40) window.__nan.log.push({ t: +performance.now().toFixed(0), wave: s.wave, ...pre }); }
      br(r, wb, rb, dt, mask);
      const post = scan(rb, 'bloom'); if (post) { window.__nan.badPost++; if (window.__nan.log.length < 40) window.__nan.log.push({ t: +performance.now().toFixed(0), ...post }); }
    };
    // final picture: grid of 8x6 cells, a cell is "black" when its mean is < 5/255; a jump of many black cells = the box
    s.addXP = () => {};
    const comp = C.composer, cr = comp.render.bind(comp); window.__box = { prev: 0, log: [], max: 0 };
    comp.render = dt => { cr(dt); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); const a = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a);
      const GX = 8, GY = 6, sum = new Float64Array(GX * GY), cnt = new Float64Array(GX * GY);
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, c = Math.floor(x / w * GX) + Math.floor(y / h * GY) * GX; sum[c] += a[i] + a[i + 1] + a[i + 2]; cnt[c] += 3; }
      let nb = 0, mask = ''; for (let c = 0; c < GX * GY; c++) { const b = sum[c] / cnt[c] < 5; nb += b; mask += b ? '#' : '.'; }
      const B = window.__box; if (nb - B.prev >= 5 && B.log.length < 30) B.log.push({ t: +performance.now().toFixed(0), nb, prev: B.prev, mask }); B.prev = nb; B.max = Math.max(B.max, nb);
    };
    // god mode + auto fire at the nearest enemy, cycle the weapons
    let k = 0; const inp = G.input, orig = inp.intent.bind(inp);
    inp.intent = w => { const it = orig(w); const P = s.players[0]; P.hp = s.maxHp; P.alive = true;
      let best = null, bd = 1e9; for (const e of s.enemies) { if (e.dead) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < bd) { bd = d; best = e; } }
      if (best) { it.ax = best.x - P.x; it.az = best.z - P.z; it.aim = true; it.fire = (k++ % 600) < 300 ? 'prim' : 'sec'; }
      if (k % 240 === 0) it.cycP = (it.cycP ?? 0) + k; it.mx = Math.sin(k / 90) * .6; it.mz = Math.cos(k / 70) * .6; return it; };
    window.__spawn = () => { const T = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'squirrel', 'stump', 'hare'].filter(t => s.cfg.enemies[t]);
      if (s.enemies.length < 80) for (let i = 0; i < 10; i++) s.spawnEnemy(T[(Math.random() * T.length) | 0], Math.random() * 6.28); };
    window.__scen = SCEN;
  }, SCEN);
  const t0 = Date.now();
  let bossN = 0;
  while (Date.now() - t0 < SEC * 1000) {
    await p.evaluate(([bossN]) => { const s = window.__pog.sim, SC = window.__scen;
      // fast forward: a few extra sim steps per real frame (swiftshader ~ few fps)
      if (SC !== 'boss' && SC !== 'frost' && SC !== 'earth') window.__spawn();
      if ((SC === 'all' || SC === 'boss' || SC === 'frost') && bossN % 2 === 0 && !s.enemies.some(e => e.boss && !e.dead)) { s.spawnBoss(0); }
      if ((SC === 'all' || SC === 'boss' || SC === 'earth') && bossN % 2 === 1 && !s.enemies.some(e => e.boss && !e.dead)) { s.spawnBoss(1); }
      for (let i = 0; i < 6; i++) s.update(1 / 30);
    }, [bossN]);
    bossN++;
    await p.waitForTimeout(300);
  }
  const r = await p.evaluate(() => ({ ...window.__nan, box: window.__box, js: window.__jsnan, en: window.__pog.sim.enemies.length, info: window.__core.renderer.info.programs.length }));
  console.log(JSON.stringify(r, null, 1));
  await p.screenshot({ path: process.env.SHOT || '/tmp/nan-last.png' });
  await b.close();
})();
