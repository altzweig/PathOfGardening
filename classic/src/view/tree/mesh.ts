// Baumgenerator: aus dem Astgerüst Geometrie-Puffer bauen (Rinde, Laubkarten, Früchte) für LOD0/LOD1. Läuft im Worker.
import * as THREE from 'three';
import { PRESETS, type Preset, type TreeParams } from './params';
import { V, UP, unit, rng, growColonize, growRecursive, radii, type Node, type Rnd } from './growth';

export interface Arrays { pos: Float32Array; nor: Float32Array; uv: Float32Array | null; col: Float32Array; idx: Uint16Array | Uint32Array; }
export interface TreeData { lods: { bark: Arrays; leaves: Arrays | null; fruit: Arrays | null }[]; nodes: number; ms: number; }

// Wachsender Puffer ohne JS-Zahlenarrays (spart Speicher und GC bei großen Bäumen)
class F32 { a = new Float32Array(4096); n = 0;
  push3(x: number, y: number, z: number) { if (this.n + 3 > this.a.length) this.grow(); this.a[this.n++] = x; this.a[this.n++] = y; this.a[this.n++] = z; }
  push2(x: number, y: number) { if (this.n + 2 > this.a.length) this.grow(); this.a[this.n++] = x; this.a[this.n++] = y; }
  grow() { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
  out() { return this.a.slice(0, this.n); } }
class Buf { pos = new F32(); nor = new F32(); uv = new F32(); col = new F32(); idx: number[] = [];
  get n() { return this.pos.n / 3; }
  out(withUv = true): Arrays { const nv = this.n; return { pos: this.pos.out(), nor: this.nor.out(), uv: withUv ? this.uv.out() : null, col: this.col.out(), idx: nv > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx) }; } }

interface Card { c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; cell: number; col: THREE.Color; ground: boolean; }

// Rinde: jede Astkette als Röhre mit Parallel-Transport-Rahmen, Ringe je nach Dicke
function bark(nodes: Node[], P: Preset, H: number, lod: number) {
  const b = new Buf(); const scale = P.barkScale * Math.max(.6, H / P.height);
  const minR = lod === 0 ? 0 : P.twigR * Math.sqrt(H / P.height) * 2.2;
  const main = nodes.map(n => n.kids.length ? n.kids.reduce((a, k) => nodes[k].r > nodes[a].r ? k : a, n.kids[0]) : -1);
  const starts: number[] = [0]; nodes.forEach((n, i) => { if (n.parent >= 0 && main[n.parent] !== i) starts.push(i); });
  const T = new V(), N = new V(), B = new V(), d = new V();
  for (const s of starts) {
    const n0 = nodes[s]; if (n0.r < minR) continue;
    const ids: number[] = []; if (n0.parent >= 0) ids.push(n0.parent); for (let c = s; c >= 0; c = main[c]) { if (lod && nodes[c].r < minR * .6 && ids.length > 2) break; ids.push(c); }
    let pts = ids.map(i => nodes[i].p), rs = ids.map((i, k) => k === 0 && n0.parent >= 0 ? nodes[s].r * 1.02 : nodes[i].r);
    if (lod && pts.length > 3) { const keep = pts.map((_, k) => k === 0 || k === pts.length - 1 || k % 2 === 0); pts = pts.filter((_, k) => keep[k]); rs = rs.filter((_, k) => keep[k]); }
    if (pts.length < 2) continue;
    const R0 = rs[0], segs0 = R0 > .2 ? 12 : R0 > .08 ? 9 : R0 > .035 ? 6 : R0 > .015 ? 5 : 4;
    const segs = lod ? Math.max(3, Math.round(segs0 * .5)) : segs0;
    const uRep = Math.max(1, Math.round(Math.PI * 2 * R0 / scale));
    T.subVectors(pts[1], pts[0]).normalize(); N.set(T.y, -T.x, 0); if (N.lengthSq() < .01) N.set(0, T.z, -T.y); N.normalize();
    let vAcc = 0; const base = b.n;
    for (let k = 0; k < pts.length; k++) {
      if (k > 0) vAcc += pts[k].distanceTo(pts[k - 1]) / scale;
      T.subVectors(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
      N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const R = k === pts.length - 1 && !nodes[ids[ids.length - 1]].kids.length ? rs[k] * .35 : rs[k];
      const ao = .62 + .38 * Math.min(1, pts[k].y / 1.4);
      for (let j = 0; j <= segs; j++) {
        const a = j / segs * Math.PI * 2; d.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
        b.pos.push3(pts[k].x + d.x * R, pts[k].y + d.y * R, pts[k].z + d.z * R); b.nor.push3(d.x, d.y, d.z); b.uv.push2(j / segs * uRep, vAcc); b.col.push3(ao, ao, ao);
      }
    }
    for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < segs; j++) {
      const a = base + k * (segs + 1) + j, c = a + segs + 1; b.idx.push(a, a + 1, c, a + 1, c + 1, c); // Außenseite nach außen
    }
  }
  return b.out();
}

function leafCards(nodes: Node[], P: Preset, p: TreeParams, H: number, Rh: number, r: Rnd): Card[] {
  const cards: Card[] = []; const pal = P.colors[p.season]; if (!pal.length) return cards;
  const sz = P.leafSize * Math.pow(H / P.height, .35), cb = P.crownBase * H, center = new V(0, (cb + H) / 2, 0);
  const col = (ao: number) => { const c = new THREE.Color(pal[Math.floor(r() * pal.length)]); c.offsetHSL((r() - .5) * .03, (r() - .5) * .1, (r() - .5) * .07); return c.multiplyScalar(ao); };
  const cells = P.leaf === 'willow' ? [0, 1] : [0, 1, 3];
  const springTips = P.evergreen && p.season === 'fruehling';
  const push = (c: Card, cross: boolean) => { cards.push(c); if (cross) { const n = new V().crossVectors(c.u, c.v).normalize().multiplyScalar(c.u.length()); cards.push({ ...c, u: n }); } };
  nodes.forEach(n => {
    if (P.leaf === 'fir' && n.trunk && n.p.y > H * .35) { // Tanne: Nadeln am oberen Stamm füllen die Spitze
      for (let q = 0; q < Math.floor(p.density * 2.2 + r()); q++) {
        const v = new V((r() - .5) * .8, 1, (r() - .5) * .8).normalize().multiplyScalar(sz * .45), u = new V().crossVectors(v, unit(r)).normalize().multiplyScalar(sz * .4);
        const c = col(.9); if (springTips) c.lerp(new THREE.Color(0x8cc060), .4);
        cards.push({ c: n.p.clone().addScaledVector(v, .2), u, v, cell: 3, col: c, ground: false });
      }
      return;
    }
    if (n.trunk || n.parent < 0) return;
    if (P.leaf === 'fir') { // flache Zweige entlang der Äste
      const k = p.density * P.leafPerNode * (n.tip < 3 ? 1.3 : .8); for (let q = 0; q < Math.floor(k + r()); q++) {
        const dir = n.p.clone().sub(nodes[n.parent].p).normalize(); const side = new V().crossVectors(dir, UP).normalize();
        const v = dir.clone().add(side.clone().multiplyScalar((r() - .5) * 1.2)).normalize().multiplyScalar(sz * .5);
        const u = new V().crossVectors(v, UP).normalize().add(new V(0, (r() - .5) * 2.4, 0)).normalize().multiplyScalar(sz * .42);
        const ao = .64 + .36 * Math.min(1, Math.hypot(n.p.x, n.p.z) / Math.max(.5, Rh * (1 - n.p.y / H)));
        const c = col(ao); if (springTips && n.tip < 2) c.lerp(new THREE.Color(0x8cc060), .55);
        cards.push({ c: n.p.clone().addScaledVector(v, .7), u, v, cell: cells[Math.floor(r() * cells.length)], col: c, ground: false });
      }
      return;
    }
    if (n.strand) { // Weide: hängende Karten entlang der Triebe
      const dir = n.p.clone().sub(nodes[n.parent].p).normalize();
      for (let q = 0; q < Math.floor(p.density * 1.6 + r()); q++) { const u = new V().crossVectors(dir, unit(r)).normalize().multiplyScalar(sz * .3);
        cards.push({ c: n.p.clone().add(unit(r).multiplyScalar(.08)), u, v: dir.clone().multiplyScalar(sz * .6), cell: 3, col: col(.8 + r() * .2), ground: false }); }
      return;
    }
    if (n.tip > P.leafTip) return;
    const k = p.density * P.leafPerNode * (n.tip === 0 ? 1.4 : .8);
    for (let q = 0; q < Math.floor(k + r()); q++) {
      const out = n.p.clone().sub(center).normalize();
      const v = unit(r).multiplyScalar(.6).addScaledVector(out, .55).add(new V(0, .3, 0)).normalize();
      const u = new V().crossVectors(v, unit(r)).normalize().multiplyScalar(sz * .5);
      const dist = n.p.distanceTo(center) / Math.max(Rh, (H - cb) / 2); const ao = .42 + .5 * Math.min(1, dist * dist);
      const c = col(ao); if (springTips && n.tip === 0) c.lerp(new THREE.Color(0x90c860), .5);
      // Kiefernbüschel als gekreuzte Doppelkarte (wie ez-trees "double billboard"), sonst Einzelkarte
      push({ c: n.p.clone().addScaledVector(v, sz * .42), u, v: v.multiplyScalar(sz * .5), cell: cells[Math.floor(r() * cells.length)], col: c, ground: false }, P.leaf === 'pine');
    }
  });
  if (p.season === 'herbst' && !P.evergreen) for (let i = 0; i < 140 * p.density; i++) { // Laub am Boden
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * Rh * 1.15, s = sz * (.4 + r() * .3), rot = r() * 6;
    cards.push({ c: new V(Math.cos(a) * d, .015 + i * .0002, Math.sin(a) * d), u: new V(Math.cos(rot) * s, 0, Math.sin(rot) * s), v: new V(-Math.sin(rot) * s, 0, Math.cos(rot) * s), cell: cells[i % 2], col: col(.85), ground: true });
  }
  return cards;
}

type Fruit = { c: THREE.Vector3; rad: number; col: THREE.Color };
function blossoms(nodes: Node[], P: Preset, p: TreeParams, r: Rnd): { cards: Card[]; fruits: Fruit[] } {
  const cards: Card[] = [], fruits: Fruit[] = [];
  if (!P.fruit) return { cards, fruits };
  const sz = P.leafSize * .8;
  nodes.forEach(n => {
    if (n.trunk || n.tip > 1) return;
    if (p.season === 'fruehling' && r() < .75 * p.density + .15) {
      const v = unit(r).multiplyScalar(.5).add(new V(0, .5, 0)).normalize(); const u = new V().crossVectors(v, unit(r)).normalize().multiplyScalar(sz * .5);
      cards.push({ c: n.p.clone().addScaledVector(v, sz * .4), u, v: v.multiplyScalar(sz * .5), cell: 2, col: new THREE.Color(1, 1, 1), ground: false });
    }
    if ((p.season === 'sommer' && r() < .2) || (p.season === 'herbst' && r() < .3)) {
      const autumn = p.season === 'herbst', c = new THREE.Color(autumn ? (r() < .7 ? 0xc0302a : 0xd8a030) : 0x8ab040); c.offsetHSL(0, 0, (r() - .5) * .08);
      fruits.push({ c: n.p.clone().add(new V((r() - .5) * .1, -.09, (r() - .5) * .1)), rad: autumn ? .055 : .035, col: c });
    }
  });
  if (p.season === 'herbst') for (let i = 0; i < 8; i++) { const a = r() * 6.28, d = r() * 2.2; fruits.push({ c: new V(Math.cos(a) * d, .045, Math.sin(a) * d), rad: .05, col: new THREE.Color(0xa83026) }); }
  return { cards, fruits };
}

function cardsOut(cards: Card[], center: THREE.Vector3, pick: (i: number) => boolean, grow: number) {
  const b = new Buf(); const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]; const p = new V(), nn = new V(), up = new V(0, .8, 0);
  cards.forEach((c, i) => {
    if (!pick(i)) return; const base = b.n, cu = (c.cell % 2) * .5, cv = (1 - Math.floor(c.cell / 2)) * .5;
    for (const [x, y, uu, vv] of corners) {
      p.copy(c.c).addScaledVector(c.u, x * grow).addScaledVector(c.v, y * grow);
      if (c.ground) nn.set(0, 1, 0); else nn.subVectors(p, center).normalize().multiplyScalar(.6).add(up).normalize(); // gebogene Normalen: Krone wirkt wie ein Volumen
      b.pos.push3(p.x, p.y, p.z); b.nor.push3(nn.x, nn.y, nn.z); b.uv.push2(cu + .004 + uu * .492, cv + .004 + vv * .492); b.col.push3(c.col.r, c.col.g, c.col.b);
    }
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2); // Rückseite mit gleicher Normale
  });
  return b.n ? b.out() : null;
}

function fruitOut(fruits: Fruit[], detail: number) {
  if (!fruits.length) return null;
  const ico = new THREE.IcosahedronGeometry(1, detail); const pa = ico.getAttribute('position'); const b = new Buf();
  for (const f of fruits) {
    const base = b.n;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); b.pos.push3(f.c.x + x * f.rad, f.c.y + y * f.rad * .88, f.c.z + z * f.rad); b.nor.push3(x, y, z); b.col.push3(f.col.r, f.col.g, f.col.b); }
    for (let i = 0; i < pa.count; i++) b.idx.push(base + i);
  }
  ico.dispose(); return b.out(false);
}

export function buildTreeData(p: TreeParams): TreeData {
  const t0 = performance.now(); const P = PRESETS[p.species]; const r = rng(p.seed * 7919 + p.species.length * 131);
  const H = p.height, Rh = P.crownW * H * p.crown;
  const nodes = P.model === 'recursive' ? growRecursive(P, p, H, r) : growColonize(P, p, H, Rh, r);
  radii(nodes, P, p, H);
  const cards = leafCards(nodes, P, p, H, Rh, r); const bl = blossoms(nodes, P, p, r); const all = cards.concat(bl.cards);
  const center = new V(0, (P.crownBase * H + H) / 2, 0);
  const lods = [0, 1].map(lod => ({
    bark: bark(nodes, P, H, lod),
    leaves: all.length ? cardsOut(all, center, lod === 0 ? () => true : (i: number) => all[i].ground ? i % 3 === 0 : i % 3 === 0 || all[i].cell === 2 && i % 2 === 0, lod === 0 ? 1 : 1.55) : null,
    fruit: fruitOut(lod ? bl.fruits.filter((_, i) => i % 2 === 0) : bl.fruits, lod ? 0 : 1),
  }));
  return { lods, nodes: nodes.length, ms: Math.round(performance.now() - t0) };
}
