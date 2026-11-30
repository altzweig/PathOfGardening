// 30.11.2026: sucht Geometrien mit Null- oder NaN-Normalen (normalize(0) = NaN auf der GPU -> schwarzer Kasten durch den Bloom).
// node tools/perf/normals.cjs   (PORT=5174)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 480, height: 270 } })).newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://localhost:' + (process.env.PORT || 5174) + '/?perf', { timeout: 600000 });
  await p.waitForFunction(() => window.__pog && window.__core && !document.querySelector('#menu').hidden, null, { timeout: 600000, polling: 200 });
  await p.evaluate(() => window.__pog.startSolo(true)); await p.waitForTimeout(3000);
  await p.evaluate(() => { const s = window.__pog.sim, pl = s.players[0]; if (pl.offers) s.pick(pl.id, pl.offers[0].key); try { s.cheat(pl.id, 'research.all', 1); } catch (e) {}
    const T = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'squirrel', 'stump', 'hare'].filter(t => s.cfg.enemies[t]); for (const t of T) s.spawnEnemy(t, 1); s.spawnBoss(0); s.spawnBoss(1); });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(() => {
    const C = window.__core, out = [], seen = new Set();
    C.scene.traverse(o => { if (!o.isMesh || !o.geometry || seen.has(o.geometry)) return; seen.add(o.geometry); const g = o.geometry, n = g.attributes.normal, P = g.attributes.position;
      if (!P) return; const m = o.material, flat = Array.isArray(m) ? m.some(x => x.flatShading) : m && m.flatShading;
      let zero = 0, nan = 0, pnan = 0;
      for (let i = 0; i < P.count; i++) { if (!Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i))) pnan++; if (!n) continue; const x = n.getX(i), y = n.getY(i), z = n.getZ(i), l = x * x + y * y + z * z; if (!Number.isFinite(l)) nan++; else if (l < 1e-10) zero++; }
      if (zero || nan || pnan) { let path = []; for (let q = o; q && path.length < 5; q = q.parent) path.push(q.name || q.type); let zi = -1; for (let i = 0; i < P.count && n; i++) { const l = n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2; if (!(l >= 1e-10)) { zi = i; break; } } o.updateWorldMatrix(true, false); const wp = o.getWorldPosition(new o.position.constructor()); const col = (Array.isArray(m) ? m[0] : m)?.color?.getHexString?.(); out.push({ geo: g.type, name: o.name || o.parent?.name, col, at: [P.getX(zi), P.getY(zi), P.getZ(zi)].map(v => +v.toFixed(3)).join(','), world: [wp.x, wp.y, wp.z].map(v => +v.toFixed(1)).join(','), path: path.join('<'), mat: (Array.isArray(m) ? m[0] : m)?.type, flat, verts: P.count, zero, nan, pnan, visible: o.visible }); } });
    return out; });
  console.table(r); await b.close();
})();
