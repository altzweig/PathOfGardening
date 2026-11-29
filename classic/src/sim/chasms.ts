// Schluchten (29.11.2026, Basti): deep jagged cracks at the edge of the garden (reference image: dark rifts with violet
// to yellowish glow). One deterministic layout from balancing.yaml `chasms` (seeded), shared by the simulation
// (players and enemies cannot walk into them), the co-op guest's prediction and the view (real geometry: the ground
// gets holes, the walls are extruded down).
// The cracks run roughly radially from just outside the garden into the fog and have no side branches: a branch would
// form a pocket enemies could get stuck in. The fine branching hairline cracks are only painted (view/world.ts).
import type { Balancing } from '../config';

export interface ChasmCfg {
  on: boolean; seed: number; count: number;
  /** m from the centre where a crack may start at the earliest (it starts later where garden slots are in the way) */
  minRadius: number; outerRadius: number;
  /** m clear of garden hexes (beyond the hex corner radius) and of forest slots */
  gardenClear: number; forestClear: number;
  /** m max width at the top (range), share of the width at the bottom, m depth */
  width: [number, number]; bottom: number; depth: number;
  /** m lateral wander per metre of length, m max lateral offset from the straight ray */
  wander: number; maxOffset: number;
  /** degrees off the forest slots (range): the cracks lie beside the nut tree clearings */
  forestOffset: [number, number];
  /** 29.11.2026 enemies come up out of the Schluchten or out of rifts that open for a group */
  emerge?: { on: boolean; rise: number; depth: number; riftShare: number; riftRadius: [number, number]; riftSize: number; riftOpen: number; riftClose: number; chasmSpread: number; chasmRadius: [number, number] };
}
export interface ChasmPoly {
  /** top outline (x, z), closed loop: tip, left side outwards, right side back in */
  top: number[]; mid: number[]; bot: number[]; spine: number[];
  minx: number; maxx: number; minz: number; maxz: number;
}
export interface ChasmSet { list: ChasmPoly[]; rMin: number; depth: number }

/** m: players keep this far from a crack edge */
export const PLAYER_R = .3;
const EMPTY: ChasmSet = { list: [], rMin: 1e9, depth: 0 };
const memo = new WeakMap<object, ChasmSet>();

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** the crack layout of this balancing (memoised per config object) */
export function chasmLayout(cfg: Balancing): ChasmSet {
  const C = (cfg as { chasms?: ChasmCfg }).chasms;
  if (!C?.on || !(C.count > 0)) return EMPTY;
  const hit = memo.get(cfg); if (hit) return hit;
  const R = rng(C.seed), rr = (a: number, b: number) => a + (b - a) * R();
  // garden hex centres (same grid as sim slotPositions) and forest slots
  const H = cfg.arena.fieldSize / 2, SQ3 = Math.sqrt(3), RN = (cfg as { tiles?: { rings?: number } }).tiles?.rings ?? 5;
  const hexes: [number, number][] = [];
  for (let q = -RN; q <= RN; q++) for (let r = -RN; r <= RN; r++) if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= RN) hexes.push([H * SQ3 * (q + r / 2), H * 1.5 * r]);
  const F = cfg.forest, forest: [number, number][] = [], fAng: number[] = [];
  if (F) for (let i = 0; i < F.slots; i++) { const a = F.angleOffset * Math.PI / 180 + i / F.slots * Math.PI * 2; fAng.push(a); forest.push([Math.cos(a) * F.radius, Math.sin(a) * F.radius]); }
  const free = (x: number, z: number, w: number) =>
    hexes.every(([hx, hz]) => Math.hypot(hx - x, hz - z) > H + C.gardenClear + w) && forest.every(([fx, fz]) => Math.hypot(fx - x, fz - z) > H + C.forestClear + w);
  // directions: beside the forest clearings (or evenly when there is no forest), well apart from each other
  const cands: number[] = [];
  if (fAng.length) for (const a of fAng) for (const s of [-1, 1]) cands.push(a + s * rr(C.forestOffset[0], C.forestOffset[1]) * Math.PI / 180);
  else for (let i = 0; i < C.count * 2; i++) cands.push(i / (C.count * 2) * Math.PI * 2 + rr(-.2, .2));
  for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
  const angles: number[] = [];
  for (const a of cands) {
    if (angles.length >= C.count) break;
    if (angles.some(b => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < Math.PI * 2 / (C.count + 1.5))) continue;
    angles.push(a);
  }
  const list: ChasmPoly[] = [];
  for (const a0 of angles) {
    for (let tries = 0; tries < 10; tries++) {
      const P = crack(C, a0, rr, free);
      if (P) { list.push(P); break; }
    }
  }
  const set: ChasmSet = { list, rMin: Math.min(...list.map(P => Math.hypot(P.spine[0], P.spine[1]))) - 1, depth: C.depth };
  memo.set(cfg, set); return set;
}

function crack(C: ChasmCfg, a0: number, rr: (a: number, b: number) => number, free: (x: number, z: number, w: number) => boolean): ChasmPoly | null {
  const ux = Math.cos(a0), uz = Math.sin(a0), px = -uz, pz = ux;
  const wMax = rr(C.width[0], C.width[1]);
  // tip: the first point along the ray that is clear of the garden
  let r0 = C.minRadius; while (r0 < C.outerRadius - 4 && !free(ux * r0, uz * r0, .2)) r0 += .25;
  if (r0 >= C.outerRadius - 4) return null;
  const sx: number[] = [], sz: number[] = [], w: number[] = [];
  let lat = 0, vel = 0, s = 0;
  for (let r = r0; ; r += rr(.75, 1.25)) {
    const last = r >= C.outerRadius;
    const rad = Math.min(r, C.outerRadius);
    vel = vel * .55 + rr(-1, 1) * C.wander; lat = Math.max(-C.maxOffset, Math.min(C.maxOffset, lat + vel * Math.min(1, s / 3)));
    sx.push(ux * rad + px * lat); sz.push(uz * rad + pz * lat);
    w.push(wMax * Math.min(1, Math.pow(s / 4, .8)) * rr(.72, 1.15));
    s = rad - r0;
    if (last) break;
  }
  const n = sx.length; w[0] = 0;
  const top: number[] = [], mid: number[] = [], bot: number[] = [], L: number[][] = [], Rt: number[][] = [], Lm: number[][] = [], Rm: number[][] = [], Lb: number[][] = [], Rb: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let tx = sx[b] - sx[a], tz = sz[b] - sz[a]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx, jl = rr(.75, 1.25), jr = rr(.75, 1.25), hl = w[i] / 2 * jl, hr = w[i] / 2 * jr;
    if (!free(sx[i] + nx * hl, sz[i] + nz * hl, 0) || !free(sx[i] - nx * hr, sz[i] - nz * hr, 0)) return null;
    if (i === 0) continue;
    L.push([sx[i] + nx * hl, sz[i] + nz * hl]); Rt.push([sx[i] - nx * hr, sz[i] - nz * hr]);
    const ml = rr(.45, .8), mr = rr(.45, .8); // a jagged middle ledge: faceted low-poly walls
    Lm.push([sx[i] + nx * hl * ml, sz[i] + nz * hl * ml]); Rm.push([sx[i] - nx * hr * mr, sz[i] - nz * hr * mr]);
    Lb.push([sx[i] + nx * hl * C.bottom, sz[i] + nz * hl * C.bottom]); Rb.push([sx[i] - nx * hr * C.bottom, sz[i] - nz * hr * C.bottom]);
  }
  // tip, left side outwards, right side back (the bottom: same loop, narrower; the tip a bit further in)
  top.push(sx[0], sz[0]); for (const q of L) top.push(...q); for (let i = Rt.length - 1; i >= 0; i--) top.push(...Rt[i]);
  mid.push(sx[0] + (sx[1] - sx[0]) * .3, sz[0] + (sz[1] - sz[0]) * .3); for (const q of Lm) mid.push(...q); for (let i = Rm.length - 1; i >= 0; i--) mid.push(...Rm[i]);
  bot.push(sx[0] + (sx[1] - sx[0]) * .6, sz[0] + (sz[1] - sz[0]) * .6); for (const q of Lb) bot.push(...q); for (let i = Rb.length - 1; i >= 0; i--) bot.push(...Rb[i]);
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (let i = 0; i < top.length; i += 2) { minx = Math.min(minx, top[i]); maxx = Math.max(maxx, top[i]); minz = Math.min(minz, top[i + 1]); maxz = Math.max(maxz, top[i + 1]); }
  const spine: number[] = []; for (let i = 0; i < n; i++) spine.push(sx[i], sz[i]);
  return { top, mid, bot, spine, minx, maxx, minz, maxz };
}

/** nearest point on the outline of P to (x, z), its distance and whether (x, z) lies inside */
function nearest(P: ChasmPoly, x: number, z: number) {
  const T = P.top, n = T.length / 2; let bd = 1e9, qx = 0, qz = 0, tx = 0, tz = 0, inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = T[j * 2], az = T[j * 2 + 1], bx = T[i * 2], bz = T[i * 2 + 1];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
    const cx = ax + ex * t, cz = az + ez * t, d = Math.hypot(x - cx, z - cz);
    if (d < bd) { bd = d; qx = cx; qz = cz; const el = Math.sqrt(l2); tx = ex / el; tz = ez / el; }
  }
  return { d: bd, qx, qz, tx, tz, inside };
}
const near = (P: ChasmPoly, x: number, z: number, m: number) => x > P.minx - m && x < P.maxx + m && z > P.minz - m && z < P.maxz + m;

/** is (x, z) inside a crack or closer than margin m to one? */
export function inChasm(S: ChasmSet, x: number, z: number, m = 0) {
  if (!S.list.length || Math.hypot(x, z) < S.rMin - m) return false;
  for (const P of S.list) if (near(P, x, z, m)) { const q = nearest(P, x, z); if (q.inside || q.d < m) return true; }
  return false;
}
/** pushes a body of radius r out of the cracks (solid edge, nobody falls in); returns true when it was moved */
export function chasmPush(S: ChasmSet, p: { x: number; z: number }, r: number) {
  if (!S.list.length || Math.hypot(p.x, p.z) < S.rMin - r) return false;
  let moved = false;
  for (let it = 0; it < 2; it++) {
    let any = false;
    for (const P of S.list) {
      if (!near(P, p.x, p.z, r)) continue;
      const q = nearest(P, p.x, p.z);
      if (!q.inside && q.d >= r) continue;
      let dx = p.x - q.qx, dz = p.z - q.qz; const l = Math.hypot(dx, dz);
      if (l < 1e-5) { dx = -q.tz; dz = q.tx; } else { dx /= l; dz /= l; }
      if (q.inside) { dx = -dx; dz = -dz; }
      p.x = q.qx + dx * r; p.z = q.qz + dz * r; any = moved = true;
    }
    if (!any) break;
  }
  return moved;
}
/** enemy steering: heading (vx, vz) would run into a crack within `look` m -> slide along its edge instead */
export function chasmSteer(S: ChasmSet, x: number, z: number, vx: number, vz: number, look: number, r: number, bias: number): [number, number] {
  if (!S.list.length || Math.hypot(x, z) < S.rMin - look - r) return [vx, vz];
  const fx = x + vx * look, fz = z + vz * look;
  for (const P of S.list) {
    if (!near(P, fx, fz, r)) continue;
    const q = nearest(P, fx, fz); if (!q.inside && q.d >= r) continue;
    let d = q.tx * vx + q.tz * vz;
    if (Math.abs(d) < .08) d = bias;
    const s = d >= 0 ? 1 : -1; return [q.tx * s, q.tz * s];
  }
  return [vx, vz];
}
