// Baumgenerator: Wuchs des Astgerüsts (Knotengraph). Läuft im Worker.
import * as THREE from 'three';
import { DEFAULT_ROTATE, shapeRatio, type Preset, type TreeParams } from './params';

export function rng(seed: number) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export type Rnd = () => number;
export const V = THREE.Vector3;
export const UP = new V(0, 1, 0);
export function unit(r: Rnd, out = new V()) { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); return out.set(Math.cos(a) * s, z, Math.sin(a) * s); }
const DEG = Math.PI / 180;

export interface Node { p: THREE.Vector3; parent: number; kids: number[]; r: number; trunk: boolean; strand: boolean; tip: number; level: number; }

class Skeleton {
  nodes: Node[] = [];
  add(p: THREE.Vector3, parent: number, trunk = false, strand = false, level = 0) {
    const i = this.nodes.length; this.nodes.push({ p, parent, kids: [], r: 0, trunk, strand, tip: 0, level });
    if (parent >= 0) this.nodes[parent].kids.push(i); return i;
  }
}

// ---------- Raumkolonisation ----------
class Grid {
  m = new Map<number, number[]>();
  constructor(public cs: number) {}
  key(x: number, y: number, z: number) { return ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512); }
  add(p: THREE.Vector3, i: number) { const k = this.key(Math.floor(p.x / this.cs), Math.floor(p.y / this.cs), Math.floor(p.z / this.cs)); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(i); }
  near(p: THREE.Vector3, f: (i: number) => void) {
    const x = Math.floor(p.x / this.cs), y = Math.floor(p.y / this.cs), z = Math.floor(p.z / this.cs);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = this.m.get(this.key(x + a, y + b, z + c)); if (l) for (const i of l) f(i); }
  }
}

function crownTest(P: Preset, H: number, Rh: number, r: Rnd) {
  const C = P.colonize!; const cb = P.crownBase * H, cy = (cb + H) / 2, ry = (H - cb) / 2;
  const clumps: { c: THREE.Vector3; rad: number; fy: number }[] = [];
  const mk = (n: number, yMin: number, sc: number, rad: number, fy: number) => {
    for (let i = 0; i < n; i++) { const d = unit(r); d.y = yMin + (1 - yMin) * Math.abs(d.y) * (d.y < 0 ? -1 : 1); d.normalize(); clumps.push({ c: new V(d.x * Rh * sc, cy + d.y * ry * sc, d.z * Rh * sc), rad: Rh * rad * (.8 + r() * .4), fy }); }
  };
  const inClump = (x: number, y: number, z: number) => clumps.some(k => { const dx = x - k.c.x, dy = (y - k.c.y) / k.fy, dz = z - k.c.z; return dx * dx + dy * dy + dz * dz < k.rad * k.rad; });
  const ell = (x: number, y: number, z: number, s: number, c = cy, R = Rh, RY = ry) => (x / R) ** 2 + ((y - c) / RY) ** 2 + (z / R) ** 2 < s * s;
  switch (C.shape) {
    case 'clumps': mk(10, -.25, .66, .42, 1); return (x: number, y: number, z: number) => y > cb && (ell(x, y, z, .6) || inClump(x, y, z));
    case 'round': mk(7, -.4, .6, .45, .9); return (x: number, y: number, z: number) => y > cb && (ell(x, y, z, .65) || inClump(x, y, z));
    case 'umbrella': mk(9, .05, .7, .5, .55); return (x: number, y: number, z: number) => y > cb && inClump(x, y, z);
    case 'teardrop': return (x: number, y: number, z: number) => { const t = (y - cb) / (H - cb); if (t < 0 || t > 1) return false; const rr = Rh * Math.pow(Math.sin(Math.PI * Math.pow(t, .7)), .9); return x * x + z * z < rr * rr; };
    case 'dome': { const c = cb + (H - cb) * .3; return (x: number, y: number, z: number) => y > cb && ell(x, y, z, 1, c, Rh, H - c); }
  }
}

export function growColonize(P: Preset, p: TreeParams, H: number, Rh: number, r: Rnd): Node[] {
  const C = P.colonize!; const S = new Skeleton(); const nodes = S.nodes; const seg = C.seg * Math.sqrt(H / P.height);
  const inf = C.influence * (H / P.height) * (1.25 - p.branching * .5), kill = C.kill * (H / P.height) * (1.3 - p.branching * .6);
  const grid = new Grid(inf);
  const add = (pos: THREE.Vector3, parent: number, trunk = false, strand = false) => { const i = S.add(pos, parent, trunk, strand, trunk ? 0 : 1); grid.add(pos, i); return i; };
  const lean = new V((r() - .5) * 2, 0, (r() - .5) * 2).normalize().multiplyScalar(P.lean);
  let cur = add(new V(0, 0, 0), -1, true); const cb = P.crownBase * H;
  while (nodes[cur].p.y < cb * .9) { const d = UP.clone().add(lean).add(unit(r).multiplyScalar((.06 + P.gnarl * .08) * p.gnarl)).normalize(); cur = add(nodes[cur].p.clone().addScaledVector(d, seg), cur, true); }
  const inside = crownTest(P, H, Rh, r); const att: THREE.Vector3[] = []; const want = Math.round(C.attractors * (.45 + p.branching * 1.1) * Math.sqrt(p.crown));
  for (let t = 0; att.length < want && t < want * 40; t++) { const x = (r() * 2 - 1) * Rh * 1.3, y = r() * H, z = (r() * 2 - 1) * Rh * 1.3; if (inside(x, y, z)) att.push(new V(x, y, z)); }
  const alive = att.map(() => true); let grown = false; const sum = new Map<number, THREE.Vector3>(); const tmp = new V(), rd = new V();
  for (let it = 0; it < 500 && nodes.length < 9000; it++) {
    sum.clear();
    for (let a = 0; a < att.length; a++) {
      if (!alive[a]) continue; const A = att[a]; let best = -1, bd = inf * inf;
      grid.near(A, i => { const d = nodes[i].p.distanceToSquared(A); if (d < bd) { bd = d; best = i; } });
      if (best < 0) continue;
      if (bd < kill * kill) { alive[a] = false; continue; }
      let s = sum.get(best); if (!s) sum.set(best, s = new V()); s.add(tmp.subVectors(A, nodes[best].p).normalize());
    }
    if (!sum.size) {
      if (grown) break;
      const d = UP.clone().add(lean).add(unit(r).multiplyScalar(.05)).normalize(); cur = add(nodes[cur].p.clone().addScaledVector(d, seg), cur, true);
      if (nodes[cur].p.y > H) break; continue;
    }
    grown = true; let added = 0;
    for (const [i, s] of sum) {
      if (s.lengthSq() < 1e-4) continue; const n = nodes[i]; if (n.kids.length >= 4) continue;
      const d = s.normalize(); d.y += C.tropism * p.light; d.addScaledVector(unit(r, rd), C.jitter * (.5 + P.gnarl) * p.gnarl); d.normalize();
      const np = n.p.clone().addScaledVector(d, seg);
      if (n.kids.some(k => nodes[k].p.distanceToSquared(np) < seg * seg * .2)) continue;
      add(np, i); added++;
    }
    if (!added) break;
  }
  for (let pass = 0; pass < 2; pass++) { // Glätten gegen Zickzack
    const np = nodes.map(n => n.p.clone());
    nodes.forEach((n, i) => { if (i === 0 || !n.kids.length || n.parent < 0) return; const avg = new V(); n.kids.forEach(k => avg.add(nodes[k].p)); avg.divideScalar(n.kids.length); np[i].multiplyScalar(.5).addScaledVector(nodes[n.parent].p, .25).addScaledVector(avg, .25); });
    nodes.forEach((n, i) => n.p.copy(np[i]));
  }
  if (P.strands) { // Weide: Hängetriebe
    const ends = nodes.map((_, i) => i).filter(i => !nodes[i].kids.length && nodes[i].p.y > cb + 1 && Math.hypot(nodes[i].p.x, nodes[i].p.z) > Rh * .25);
    for (const e of ends) {
      if (r() > .5 + p.density * .5) continue;
      const out = new V(nodes[e].p.x, 0, nodes[e].p.z).normalize(); const d = out.multiplyScalar(.6).add(new V(0, .5, 0)).normalize();
      const L = (1.6 + r() * 2.8) * H / P.height; let c = e, len = 0; const st = .3 * H / P.height;
      while (len < L && nodes[c].p.y > .7) { d.y -= .45; d.x += (r() - .5) * .1; d.normalize(); c = add(nodes[c].p.clone().addScaledVector(d, st), c, false, true); len += st; }
    }
  }
  return nodes;
}

// ---------- Rekursive Astebenen (Weber-Penn / ez-tree) ----------
export function growRecursive(P: Preset, p: TreeParams, H: number, r: Rnd): Node[] {
  const R = P.recursive!; const S = new Skeleton(); const nodes = S.nodes;
  const segLen = .3 * Math.sqrt(H / 12);
  const axis = new V(), q = new THREE.Quaternion(), tmp = new V();
  const nominal: number[] = [H]; R.levels.forEach((l, i) => nominal.push(nominal[i] * l.length * (i === 0 ? p.crown : 1)));

  // Ein Ast als Knotenkette: Krümmung zur Senkrechten (+ = hoch), Zufallskrümmung (Knorrigkeit; dünne Äste krümmen stärker), Lichtzug
  const branch = (level: number, from: number, origin: THREE.Vector3, dir: THREE.Vector3, len: number, curve: number, curveV: number, up: number) => {
    const secs = Math.max(2, Math.min(40, Math.ceil(len / (level ? segLen * .85 : segLen))));
    const d = dir.clone().normalize(), pos = origin.clone(), chain: number[] = [];
    let cur = from; if (cur < 0) { cur = S.add(pos.clone(), -1, true, false, 0); }
    chain.push(cur);
    const thin = level ? 1 + level * .35 : 1;
    for (let s = 1; s <= secs; s++) {
      axis.crossVectors(d, UP);
      if (axis.lengthSq() > 1e-4 && curve) { axis.normalize(); d.applyQuaternion(q.setFromAxisAngle(axis, curve / secs * DEG)); }
      if (curveV) { unit(r, tmp); tmp.addScaledVector(d, -tmp.dot(d)); if (tmp.lengthSq() > 1e-6) d.applyQuaternion(q.setFromAxisAngle(tmp.normalize(), (r() - .5) * 2 * curveV * thin * p.gnarl * DEG)); }
      if (up) { d.y += up * p.light / secs * 1.5; d.normalize(); }
      pos.addScaledVector(d, len / secs);
      cur = S.add(pos.clone(), cur, level === 0, false, level); chain.push(cur);
    }
    return chain;
  };

  const spawn = (chain: number[], len: number, level: number) => {
    const L = R.levels[level]; if (!L) return;
    const k = (.45 + p.branching * 1.1) * (level ? Math.min(1.2, .35 + .65 * len / nominal[level]) : 1);
    const n = Math.max(level ? 1 : 3, Math.round(L.children * k));
    const rot = (L.rotate ?? DEFAULT_ROTATE) * DEG; let az = r() * Math.PI * 2;
    const slots: { t: number; az: number }[] = [];
    if (level === 0 && R.whorl) { // Quirle (Nadelbäume)
      const wn = Math.max(2, Math.round(n / R.whorl));
      for (let w = 0; w < wn; w++) {
        const t = L.start + (1 - L.start) * (w + .3 + r() * .4) / wn * .97; az += 1.1 + r() * .6;
        const cnt = R.whorl + Math.floor((r() - .5) * 2.2);
        for (let j = 0; j < cnt; j++) slots.push({ t, az: az + j * Math.PI * 2 / cnt + (r() - .5) * .5 });
      }
    } else for (let i = 0; i < n; i++) { slots.push({ t: L.start + (1 - L.start) * (i + .15 + r() * .7) / n, az }); az += rot + (r() - .5) * .35; }
    const pd = new V(), side = new V(), cd = new V();
    for (const s of slots) {
      const f = s.t * (chain.length - 1), ki = Math.min(chain.length - 1, Math.max(1, Math.round(f)));
      const at = chain[ki], base = nodes[at].p; pd.subVectors(base, nodes[chain[ki - 1]].p).normalize();
      // Länge: Ebene 1 nach Kronenform-Funktion, tiefere Ebenen kürzer zur Spitze hin (Weber-Penn)
      const ratio = (1 - s.t) / Math.max(.05, 1 - L.start);
      const mul = level === 0 ? shapeRatio(R.shape, ratio) * p.crown : 1 - .6 * s.t;
      const cl = len * L.length * mul * (1 + (r() - .5) * 2 * L.lengthV);
      if (cl < segLen * .7) continue;
      const a = ((L.angleTop !== undefined ? L.angle + (L.angleTop - L.angle) * s.t : L.angle) + (r() - .5) * 2 * L.angleV) * DEG;
      side.crossVectors(pd, UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
      side.applyQuaternion(q.setFromAxisAngle(pd, s.az));
      cd.copy(pd).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).normalize();
      const ch = branch(level + 1, at, base, cd, cl, L.curve, L.curveV, L.up ?? 0);
      if (nodes.length > 14000) return;
      spawn(ch, cl, level + 1);
    }
  };

  const lean = new V((r() - .5) * 2, 0, (r() - .5) * 2).normalize().multiplyScalar(P.lean);
  const trunk = branch(0, -1, new V(), UP.clone().add(lean), H, 0, R.trunkCurveV, 0);
  spawn(trunk, H, 0);
  return nodes;
}

// Astdicken: Rohrmodell (r^2.5 der Kinder), auf Zielstammdicke normiert, Wurzelanlauf
export function radii(nodes: Node[], P: Preset, p: TreeParams, H: number) {
  const twig = P.twigR * Math.sqrt(H / P.height);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (!n.kids.length) { n.r = n.strand ? twig * .55 : twig; n.tip = 0; continue; }
    let s = 0, tip = 99; for (const k of n.kids) { s += Math.pow(nodes[k].r, 2.5); tip = Math.min(tip, nodes[k].tip + 1); }
    n.r = Math.pow(s, 1 / 2.5); n.tip = tip;
  }
  const target = P.trunkR * H * p.trunk, base = nodes[0].r;
  if (base > twig) for (const n of nodes) n.r = twig + (n.r - twig) * (target - twig) / (base - twig);
  for (const n of nodes) if (n.trunk && n.p.y < .9) n.r *= 1 + .55 * Math.pow(1 - n.p.y / .9, 2);
}
