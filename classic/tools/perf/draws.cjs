// 30.11.2026: welche Objekte kosten Draw Calls (Hauptbild / Schattenpass), gruppiert nach Szenen-Teilbaum. Dev-Server: cd classic && npx vite --port 5174
// node tools/perf/draws.cjs [N=0] [pc|handy] [port]
const { chromium } = require('playwright');
(async () => {
  const N = +(process.argv[2] || 0), dev = process.argv[3] || 'pc', PORT = process.argv[4] || process.env.PORT || 5174;
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const ctx = dev === 'handy' ? { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true } : { viewport: { width: 640, height: 360 } };
  const p = await (await b.newContext(ctx)).newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto(`http://localhost:${PORT}/?perf`, { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(false)); await p.waitForTimeout(3000);
  await p.evaluate(() => { const s = window.__pog.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key); });

  // 30.11.2026 LATE=1: late-game farm (most slots built: every crop type + buildings, via the cheat build) before measuring
  if (process.env.LATE) await p.evaluate(() => { const s = window.__pog.sim, T = ['pea', 'wheat', 'well', 'blue', 'mill', 'cran', 'press', 'black', 'bakery', 'chili', 'compost', 'asp', 'myco', 'cab', 'lemon', 'nut', 'pea', 'wheat', 'blue', 'chili'];
    let k = 0; s.slots.forEach((sl, i) => { if (k >= T.length || sl.chest || sl.bench || s.fieldAt(i)) return; const n = s.fields.length; s.cheatBuild(i, T[k]); if (s.fields.length > n) k++; }); });
  if (process.env.LATE) await p.waitForTimeout(4000);
  await p.evaluate(N => { const s = window.__pog.sim, pl = s.players[0];
    if (pl.offers) s.pick(pl.id, pl.offers[0].key); for (const el of document.querySelectorAll('#tutorial, .tut, #levelup')) el.hidden = true; s.waveT = 1e9;
    const T = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'stump'].filter(t => s.cfg.enemies[t]);
    for (let i = 0; i < N; i++) { s.spawnEnemy(T[i % T.length], i * 2.39996); const e = s.enemies[s.enemies.length - 1]; if (!e) continue; const r = 3 + Math.sqrt(i / N) * 8; e.x = Math.cos(i * 2.39996) * r; e.z = Math.sin(i * 2.39996) * r; e.maxHp = 1e9; e.hp = 6e8; e.dmgMul = 0; e.speed = 0; }
  }, N);
  await p.waitForTimeout(2500);
  const r = await p.evaluate(async () => {
    const C = window.__core, sc = C.scene, cnt = new Map();
    const lab = o => { const path = []; let x = o; while (x && x.parent && x.parent !== sc) { x = x.parent; } const top = x; const ti = sc.children.indexOf(top);
      let n = ''; for (let y = o; y; y = y.parent) if (y.name) { n = y.name; break; }
      const V = window.__pog.view; let sub = '';
      if (top === V.dyn) { let c = o; while (c.parent !== V.dyn) c = c.parent; sub = ' > ' + (c === V.chest ? 'chest' : c === V.bench?.g ? 'bench' : [...V.players.values()].some(v => v.g === c) ? 'player' : [...(V.enemies?.values() || [])].some(v => v.g === c) ? 'enemy' : [...(V.fruits?.values() || [])].some(v => v.g === c) ? 'fruit' : 'other#' + V.dyn.children.indexOf(c) + '(' + (() => { let k = 0; c.traverse(() => k++); return k; })() + ')'); }
      return `#${ti} ${top.type}${top.name ? ' ' + top.name : ''}${sub} :: ${o.isInstancedMesh ? '[I]' : o.type}`; };
    const hook = () => sc.traverse(o => { if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || o.__h) return; o.__h = 1; const L = lab(o);
      const ob = o.onBeforeRender, os = o.onBeforeShadow; o.onBeforeRender = function (...a) { const c = cnt.get(L) || [0, 0]; c[0]++; cnt.set(L, c); return ob.apply(this, a); };
      o.onBeforeShadow = function (...a) { const c = cnt.get(L) || [0, 0]; c[1]++; cnt.set(L, c); return os.apply(this, a); }; });
    hook(); await new Promise(r => setTimeout(r, 300)); hook(); cnt.clear();
    const gl = C.renderer.getContext(); let calls = 0; for (const m of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = gl[m].bind(gl); gl[m] = (...a) => { calls++; return f(...a); }; }
    let fr = 0; await new Promise(r => { const f = () => { if (++fr < 20) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); });
    const rows = [...cnt].map(([k, [a, s]]) => ({ k, main: +(a / fr).toFixed(1), shadow: +(s / fr).toFixed(1) })).sort((x, y) => (y.main + y.shadow) - (x.main + x.shadow));
    let tm = 0, ts = 0; for (const x of rows) { tm += x.main; ts += x.shadow; }
    let objs = 0, vis = 0; sc.traverse(o => { objs++; }); sc.traverseVisible(() => vis++);
    return { glCalls: calls / fr, tm, ts, objs, vis, rows: rows.slice(0, 45) };
  });
  console.log(`GL-Draws/Frame ${r.glCalls}, Haupt ${r.tm.toFixed(0)}, Schatten ${r.ts.toFixed(0)}, Objekte ${r.objs} (sichtbar ${r.vis})`);
  console.table(r.rows);
  await b.close();
})();
