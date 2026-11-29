// Pilzwesen (28.11.2026, Basti): the enemies out of the mycelium. Seven fungus beings take over the ROLES of the
// former animal enemies (same simulation, balancing, netcode), only the creature is new. Spec: Game Design &
// Balancing/Pilzwesen-Prompt.md. They use the same pipeline as the animals (animals.ts Rig -> one skinned mesh +
// eyes (+ spines) per species, shadow stand-in, baked motion, one instanced draw per species in herd.ts).
//   f_raccoon  Umärmling       bell with a face and wide open noodle arms (T), magenta          - runs at you to hug
//   f_panda    Hexenringler    flat ringed disc on four root legs, teal / orange                 - wobbles like a plate, comes in fairy rings
//   f_toad     Hüpfbovist      warty ball with one eye on a stalk, acid yellow-green             - hops, sticky hypha tongue
//   f_sheep    Rammporling     heavy four-legged stack of bracket fungi, black / glowing orange  - lowers its shield and rams
//   f_hedgehog Igelstäubling   low spiky dome on six little feet, indigo / white                 - puffs up
//   f_squirrel Hüpfmorchel     honeycomb cone on a springy stalk, amber                          - bounces
//   f_boss     Der Hallimasch  tower of caps grown together, honey gold with lilac cracks        - everything becomes one
//   f_stump    Stelzstumpf     (29.11.2026, own role "stump") hollow rotten trunk full of lilac-grey fungus on five pointed
//              root stilts, glowing lilac caps out of three bark cracks, yellow eyes in two holes   - slow surges, slams its trunk down
//   f_qualle   Nesselqualle    flat notched jellyfish cap, ochre / grey-green, orange glowing roe - pulses and stings (29.11.2026,
//              a second being in the hedgehog role: enemies.variants)
// Only TYPES are imported from animals.ts (animals.ts imports this file at runtime).
import * as THREE from 'three';
import type { Animal, AnimIn } from './animals';
import type { EnemyType } from '../config';

type V3 = [number, number, number];
type RGB = [number, number, number];
type Col = (p: THREE.Vector3, d: THREE.Vector3, t: number) => RGB;
/** the part of animals.ts' Rig the builders use */
export interface RigLike {
  lod: 'full' | 'shadow'; spineGeos: THREE.BufferGeometry[];
  bone(name: string, parent: string | null, pivot: V3): RigLike;
  blob(bone: string, c: V3, r: V3, col: Col, o?: { rot?: V3; deform?: (d: THREE.Vector3) => number; seg?: number }): unknown;
  tube(bone: string, pts: V3[], radii: number[], col: Col, o?: { seg?: number; steps?: number; fluff?: number; flat?: number; closed?: boolean }): unknown;
  eyes(at: V3[], r: number, look?: V3, seg?: number): void;
  sheet(bone: string, P: (u: number, v: number) => V3, nu: number, nv: number, col: Col): unknown;
  pivot(name: string): V3;
}

// ---------------- helpers ----------------
const C = (hex: number): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: RGB, f: number): RGB => [a[0] * f, a[1] * f, a[2] * f];
const sst = (x: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function h3(x: number, y: number, z: number) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vn(x: number, y: number, z: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  return L(L(L(h3(ix, iy, iz), h3(ix + 1, iy, iz), u), L(h3(ix, iy + 1, iz), h3(ix + 1, iy + 1, iz), u), v),
    L(L(h3(ix, iy, iz + 1), h3(ix + 1, iy, iz + 1), u), L(h3(ix, iy + 1, iz + 1), h3(ix + 1, iy + 1, iz + 1), u), v), w);
}
const grain = (p: THREE.Vector3, f = 40, amt = .12) => 1 + (vn(p.x * f, p.y * f, p.z * f) - .5) * amt * 2;
const solid = (hex: number, amt = .1): Col => { const c = C(hex); return p => mul(c, grain(p, 30, amt)); };
/** mushroom cap = ellipsoid whose underside is cut flat h below the centre */
const capCut = (ry: number, h: number, extra?: (d: THREE.Vector3) => number) => (d: THREE.Vector3) => {
  let f = extra ? extra(d) : 1; if (d.y < 0) { const dep = -d.y * ry * f; if (dep > h) f *= h / dep; } return f;
};
/** gills under a cap: fine radial stripes */
const gills = (a: number, b: number, n = 26): Col => { const A = C(a), B = C(b); return (_p, d) => mix(A, B, sst(Math.sin(Math.atan2(d.z, d.x) * n), -.2, .5) * sst(Math.hypot(d.x, d.z), .15, .5)); };
/** cap colour: top(d, p) above, gills below */
const capCol = (top: Col, under: Col): Col => (p, d, t) => d.y < -.03 ? under(p, d, t) : top(p, d, t);
/** little mushroom growing on something: stem + cap, leaning along dir */
function sprout(R: RigLike, bone: string, at: V3, dir: V3, len: number, r: number, stem: Col, cap: Col) {
  const n = Math.hypot(...dir), u: V3 = [dir[0] / n, dir[1] / n, dir[2] / n], top: V3 = [at[0] + u[0] * len, at[1] + u[1] * len, at[2] + u[2] * len];
  R.tube(bone, [at, top], [r * .34, r * .28], stem, { seg: 6, steps: 2 });
  const q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...u)));
  R.blob(bone, top, [r, r * .7, r], cap, { rot: [q.x, q.y, q.z], deform: capCut(r * .7, r * .18), seg: 10 });
}

// ---------------- species ----------------
/** Umärmling: a bell with a face, a frilly veil, stubby legs and two long noodle arms held wide open */
function umaermling(R: RigLike) {
  const mag = C(0xff2f9a), deep = C(0xa80e62), blot = C(0xffe66a), cream = C(0xf6e6cf), face = C(0x3a1238);
  const stalk: Col = (p, d) => mul(mix(cream, C(0xd9b9a8), sst(-d.y, 0, 1) * .6), .93 + .14 * vn(p.x * 70, p.y * 12, p.z * 70));
  R.bone('torso', null, [0, .2, 0]);
  R.blob('torso', [0, .27, 0], [.13, .17, .12], stalk, { deform: d => 1 + .2 * Math.max(0, -d.y) });
  R.blob('torso', [0, .36, 0], [.2, .03, .19], (p, d) => mul(mix(cream, C(0xffb7d6), sst(Math.hypot(d.x, d.z), .5, 1)), grain(p)), { deform: d => 1 + .1 * Math.sin(Math.atan2(d.z, d.x) * 9), seg: 18 }); // veil
  R.bone('head', 'torso', [0, .4, 0]);
  const top: Col = (p, d) => {
    // face: a dark oval on the front slope, so the glowing eyes read from the game camera
    const fx = p.x / .12, fy = (p.y - .53) / .1, f = (1 - sst(fx * fx + fy * fy, .75, 1.15)) * sst(d.z, .35, .6);
    const b = sst(vn(p.x * 11 + 3, p.y * 11, p.z * 11), .6, .68); // big pale yellow blotches
    let c = mix(mix(mag, deep, sst(d.y, .5, -.05) * .8), blot, b * (1 - f));
    c = mix(c, deep, (1 - sst(d.y, 0, .1)) * .7); // dark rim
    return mul(mix(c, face, f), grain(p, 60, .07));
  };
  R.blob('head', [0, .48, 0], [.24, .3, .23], capCol(top, gills(0xffe9f2, 0xe58fb6)), { seg: 22, deform: capCut(.3, .06, d => 1 + .22 * Math.pow(Math.max(0, d.y), 4) - .05 * Math.max(0, -d.z) * Math.max(0, d.y)) });
  R.blob('head', [0, .845, 0], [.035, .035, .035], solid(0xffe66a));
  R.bone('eyes', 'head', [0, .545, .2]).eyes([[-.062, .545, .197], [.062, .545, .197]], .034, [0, .35, 1]);
  R.blob('head', [0, .478, .222], [.03, .014, .012], () => C(0xff9ad0)); // tiny smile
  for (const sx of [-1, 1]) {
    const a = sx < 0 ? 'al' : 'ar', l = sx < 0 ? 'll' : 'lr';
    const arm: Col = (p) => mul(mix(cream, mag, sst(Math.abs(p.x), .3, .5)), grain(p));
    R.bone(a, 'torso', [sx * .12, .33, 0]).bone(a + '2', a, [sx * .29, .33, 0]);
    R.tube(a, [[sx * .1, .33, 0], [sx * .3, .33, 0]], [.036, .03], arm, { seg: 7, steps: 3 });
    R.tube(a + '2', [[sx * .28, .33, 0], [sx * .45, .33, 0]], [.03, .028], arm, { seg: 7, steps: 3 });
    R.blob(a + '2', [sx * .48, .33, 0], [.055, .045, .05], solid(0xff2f9a));
    R.bone(l, 'torso', [sx * .065, .14, 0]);
    R.tube(l, [[sx * .065, .16, 0], [sx * .065, .045, 0]], [.042, .036], stalk, { seg: 7, steps: 2 });
    R.blob(l, [sx * .065, .026, .03], [.05, .026, .07], solid(0xa80e62));
  }
}

/** Hexenringler: a wide flat disc with growth rings and slime threads, eyes on top at the front rim, four root legs */
function hexenringler(R: RigLike) {
  const teal = C(0x12c9b4), dteal = C(0x0a5f68), orange = C(0xff8a1e), creamC = C(0xfff0c8), root = C(0x23463f), slime = C(0xcdf08a);
  R.bone('torso', null, [0, .2, 0]);
  R.blob('torso', [0, .2, 0], [.13, .15, .13], (p, d) => mul(mix(C(0x9fd8c8), dteal, sst(-d.y, -.3, .9)), grain(p)), { deform: d => 1 + .15 * Math.max(0, -d.y) });
  R.bone('head', 'torso', [0, .32, 0]);
  const top: Col = (p, d) => {
    const az = Math.atan2(p.z, p.x), rr = Math.hypot(p.x, p.z) / .4 + .035 * Math.sin(az * 7) + .03 * (vn(p.x * 9, 0, p.z * 9) - .5);
    const k = Math.max(0, rr * 5.6), band = Math.floor(k), e = sst(k - band, .0, .14);
    const pal = [orange, creamC, teal, orange, creamC, teal], a = pal[Math.max(0, Math.min(5, band))], b = pal[Math.max(0, Math.min(5, band - 1))];
    let c = mix(b, a, e); if (rr > .93) c = mix(c, dteal, sst(rr, .93, 1)); if (d.y < .08) c = mix(c, dteal, .6);
    return mul(c, grain(p, 50, .08));
  };
  const pores: Col = (p) => mul(mix(C(0xf4e8a0), C(0xb8a850), sst(vn(p.x * 60, 0, p.z * 60), .45, .6)), 1);
  R.blob('head', [0, .36, 0], [.4, .1, .4], capCol(top, pores), { seg: 24, deform: capCut(.1, .03, d => 1 + .05 * Math.sin(Math.atan2(d.z, d.x) * 7) * (1 - Math.abs(d.y))) });
  let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 6; i++) { // slime threads hanging from the rim, a drop at the end
    const a = (i + .5) / 6 * Math.PI * 2 + .5, r = .36, x = Math.cos(a) * r, z = Math.sin(a) * r, L = .1 + rnd() * .12;
    if (z > .22) continue;
    R.tube('head', [[x, .345, z], [x, .345 - L * .6, z], [x, .345 - L, z]], [.02, .009, .024], () => slime, { seg: 5, steps: 3 });
  }
  for (const sx of [-1, 1]) R.blob('head', [sx * .1, .425, .26], [.06, .05, .06], top, { seg: 9 }); // eye bumps
  R.bone('eyes', 'head', [0, .455, .285]).eyes([[-.1, .455, .285], [.1, .455, .285]], .04, [0, .6, 1]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const n = (sz > 0 ? 'f' : 'b') + (sx < 0 ? 'l' : 'r'), hip: V3 = [sx * .09, .15, sz * .08], knee: V3 = [sx * .23, .2, sz * .2], foot: V3 = [sx * .3, .012, sz * .27];
    R.bone(n, 'torso', hip).bone(n + '2', n, knee);
    R.tube(n, [hip, knee], [.045, .034], (p) => mul(root, grain(p)), { seg: 6, steps: 2 });
    R.tube(n + '2', [knee, foot], [.034, .014], (p) => mul(mix(root, C(0x8fe0cf), sst(p.y, .12, 0)), grain(p)), { seg: 6, steps: 2 });
  }
}

/** Hüpfbovist: a warty ball with a wet violet mouth, spore pustules and one big eye on a stalk */
function huepfbovist(R: RigLike) {
  const lime = C(0xd6ee22), olive = C(0x6f9410), wart = C(0xfff46a), violet = C(0x5a1c6e), lip = C(0xb04ad0), dark = C(0x1c0a24);
  const skin: Col = (p, d) => {
    const s = vn(p.x * 13, p.y * 13, p.z * 13), w = vn(p.x * 30, p.y * 30, p.z * 30);
    let c = mix(lime, olive, sst(-d.y, -.2, .8)); c = mix(c, olive, sst(s, .58, .66) * .7); if (w > .7) c = mix(c, wart, .85);
    const m = sst(d.z, .55, .7) * (1 - sst(Math.abs(p.y - .185), .03, .05)) * (1 - sst(Math.abs(p.x), .12, .17)); // open mouth
    return mul(mix(c, dark, m), grain(p, 70, .07));
  };
  const warts = (d: THREE.Vector3) => 1 + .09 * Math.max(0, vn(d.x * 8, d.y * 8, d.z * 8) - .5) * 4;
  R.bone('torso', null, [0, .22, 0]);
  R.blob('torso', [0, .25, 0], [.27, .24, .27], skin, { deform: warts, seg: 20 });
  for (const [x, y, z, r] of [[.13, .44, -.08, .06], [-.15, .42, -.02, .05], [.02, .43, -.2, .055], [-.1, .33, -.24, .045], [.2, .32, -.16, .045]] as [number, number, number, number][])
    R.blob('torso', [x, y, z], [r, r, r], (_p, d) => d.y > .72 ? dark : mix(C(0xffa41c), wart, sst(d.y, -.2, .6)), { seg: 9 }); // spore pustules with a crater
  R.tube('torso', [[-.17, .195, .2], [-.08, .225, .262], [0, .235, .275], [.08, .225, .262], [.17, .195, .2]], [.022, .03, .032, .03, .022], (p) => mul(mix(violet, lip, sst(p.z, .2, .28)), grain(p)), { seg: 7, steps: 8 });
  R.bone('head', 'torso', [0, .2, .2]); // the tongue leaves here
  R.bone('jaw', 'torso', [0, .17, .16]).blob('jaw', [0, .148, .21], [.16, .04, .08], (p) => mul(mix(violet, lip, sst(p.z, .2, .28)), grain(p)), { seg: 12 });
  R.bone('stalk', 'torso', [0, .45, .04]);
  R.tube('stalk', [[0, .44, .04], [0, .55, .08], [0, .63, .12]], [.04, .028, .03], (p) => mul(mix(olive, lime, sst(p.y, .44, .6)), grain(p)), { seg: 7, steps: 5 });
  R.blob('stalk', [0, .665, .125], [.082, .082, .07], (p, d) => mul(d.z > .1 ? violet : lime, grain(p)), { seg: 12 }); // eyelid
  R.bone('eyes', 'stalk', [0, .668, .15]).eyes([[0, .668, .15]], .07, [0, .15, 1], 14);
  for (const sx of [-1, 1]) { const n = sx < 0 ? 'fl' : 'fr'; R.bone(n, 'torso', [sx * .14, .06, .06]); R.blob(n, [sx * .15, .026, .13], [.075, .026, .1], solid(0x4a6a0c)); }
}

/** Rammporling: a heavy four-legged block, shingled with bracket fungi, a tilted bracket as ram shield with the eyes ON it */
function rammporling(R: RigLike) {
  const coal = C(0x241a18), brown = C(0x6a2c10), orange = C(0xff6a0a), yellow = C(0xffd628), amber = C(0xffb02a);
  const hide: Col = (p, d) => { const cr = Math.abs(vn(p.x * 12, p.y * 12, p.z * 12) - .5) < .03 ? 1 : 0; return mul(mix(mix(coal, C(0x3c2a22), sst(-d.y, 0, 1)), orange, cr * .55), grain(p, 50, .1)); };
  /** bracket: dark where it grows out, orange growth rings, glowing yellow edge */
  const shelf: Col = (p, d) => { const e = 1 - Math.abs(d.y), k = Math.hypot(d.x, d.z); const ring = .5 + .5 * Math.sin(k * 16 + vn(p.x * 14, p.y * 14, p.z * 14) * 2.5); let c = mix(brown, orange, sst(k, .25, .8) * (.55 + .45 * ring)); c = mix(c, yellow, sst(e, .72, .95)); if (d.y < -.25) c = mix(C(0xfff0b0), yellow, .4); return mul(c, grain(p, 50, .06)); };
  R.bone('torso', null, [0, .42, 0]);
  R.blob('torso', [0, .42, -.03], [.27, .25, .36], hide, { seg: 16, deform: d => 1 + .08 * Math.max(0, d.y) * Math.max(0, -d.z) });
  for (let i = 0; i < 5; i++) { const z = .22 - i * .125, w = .3 - Math.abs(i - 1.6) * .035; R.blob('torso', [0, .61 + Math.sin(i / 4 * Math.PI) * .05, z], [w, .05, .16], shelf, { rot: [.32, 0, 0], seg: 14 }); }
  for (const sx of [-1, 1]) for (const [y, z, w] of [[.47, .1, .15], [.36, -.14, .13]]) R.blob('torso', [sx * .26, y, z], [w, .04, .17], shelf, { rot: [0, 0, -sx * .25], seg: 10 });
  for (const [x, y, z] of [[.3, .4, .16], [-.31, .29, -.1], [.2, .52, -.3], [-.12, .53, .0]] as V3[]) R.blob('torso', [x, y, z], [.026, .036, .026], () => amber, { seg: 7 }); // amber drops it "weeps"
  sprout(R, 'torso', [.06, .56, -.33], [.2, 1, -.5], .11, .06, solid(0xffe9b0), shelf);
  sprout(R, 'torso', [-.08, .52, -.36], [-.3, 1, -.8], .08, .045, solid(0xffe9b0), shelf);
  R.bone('neck', 'torso', [0, .44, .27]).blob('neck', [0, .44, .3], [.17, .17, .14], hide);
  R.bone('head', 'neck', [0, .44, .36]);
  R.blob('head', [0, .4, .44], [.12, .11, .12], hide);
  R.blob('head', [0, .5, .47], [.26, .085, .19], shelf, { rot: [.9, 0, 0], seg: 18 }); // the ram shield
  R.bone('eyes', 'head', [0, .557, .535]).eyes([[-.1, .557, .535], [.1, .557, .535]], .034, [0, .62, .78]);
  const leg = solid(0x1e1614), toe: Col = (p) => mul(mix(orange, coal, sst(p.y, .02, .07)), grain(p));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const n = (sz > 0 ? 'f' : 'b') + (sx < 0 ? 'l' : 'r'), z = sz * .2 - (sz < 0 ? .02 : 0), hip: V3 = [sx * .17, .3, z], knee: V3 = [sx * .175, .16, z + sz * .01], foot: V3 = [sx * .17, .05, z];
    R.bone(n, 'torso', hip).bone(n + '2', n, knee);
    R.tube(n, [hip, knee], [.08, .062], leg, { seg: 7, steps: 2 });
    R.tube(n + '2', [knee, foot], [.06, .066], leg, { seg: 7, steps: 2 });
    R.blob(n + '2', [foot[0], .035, z + .01], [.075, .035, .08], toe, { seg: 9 });
  }
}

/** Igelstäubling: a low indigo dome full of white spines on six little feet, a pale face with a puckered mouth */
function igelstaeubling(R: RigLike) {
  const indigo = C(0x2c2690), dark = C(0x15103c), pale = C(0xcdb8ff);
  R.bone('torso', null, [0, .14, 0]);
  R.blob('torso', [0, .14, 0], [.22, .12, .26], (p, d) => mul(mix(pale, indigo, sst(d.y, -.6, .1)), grain(p)));
  R.bone('puff', 'torso', [0, .19, -.02]);
  const pk = R.lod === 'full' ? 1 : 1.3;
  R.blob('puff', [0, .19, -.03], [.25 * pk, .19 * pk, .29 * pk], (p) => mul(mix(indigo, dark, sst(vn(p.x * 26, p.y * 26, p.z * 26), .45, .6)), grain(p)), { seg: 14 });
  const piv = R.pivot('puff'), up = new THREE.Vector3(0, 1, 0);
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (R.lod === 'full') for (let i = 0; i < 170; i++) { // fat 3-sided spines, colour bands from FUNGUS_SPINE_TEX
    const u = rnd(), th = rnd() * Math.PI * 2, ph = Math.acos(1 - u * 1.12);
    const d = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
    if (d.z > .55 || (d.y < .1 && d.z > .15)) continue;
    const len = .12 + rnd() * .09, cg = new THREE.ConeGeometry(.032, len, 3, 1, true); cg.translate(0, len / 2, 0);
    const col: number[] = [], v = .85 + rnd() * .3; for (let k = 0; k < cg.attributes.position.count; k++) col.push(v, v, v);
    cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const dir = d.clone().multiplyScalar(.85).add(new THREE.Vector3(0, .1, -.25)).normalize(), q = new THREE.Quaternion().setFromUnitVectors(up, dir);
    cg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(d.x * .235, d.y * .175 + .19 - piv[1], d.z * .27 - .03 - piv[2]), q, new THREE.Vector3(1, 1, 1)));
    R.spineGeos.push(cg);
  }
  R.bone('head', 'torso', [0, .13, .2]);
  R.blob('head', [0, .135, .27], [.115, .095, .11], (p, d) => mul(mix(pale, C(0x9a80e8), sst(-d.y, 0, 1) * .6), grain(p)));
  R.blob('head', [0, .1, .372], [.03, .028, .02], (_p, d) => d.z > .5 ? dark : C(0xff7ab8), { seg: 8 }); // kiss mouth
  R.bone('eyes', 'head', [0, .175, .345]).eyes([[-.052, .175, .345], [.052, .175, .345]], .028, [0, .3, 1]);
  for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) {
    const n = 'p' + i + (sx < 0 ? 'l' : 'r'), z = .15 - i * .15; R.bone(n, 'torso', [sx * .15, .07, z]);
    R.blob(n, [sx * .19, .026, z + .02], [.05, .026, .065], solid(0xcdb8ff), { seg: 8 });
  }
}

/** Hüpfmorchel: a honeycomb cone on a springy ringed stalk with one sucker foot and two tiny arms */
function huepfmorchel(R: RigLike) {
  const ridge = C(0xffab1a), pit = C(0x5a1608), cream = C(0xfff0cf);
  R.bone('torso', null, [0, .05, 0]);
  R.blob('torso', [0, .035, 0], [.1, .035, .11], solid(0x8a3a0c));
  R.tube('torso', [[0, .05, 0], [0, .17, 0], [0, .29, 0]], [.05, .04, .046], (p, _d, t) => mul(mix(cream, C(0xd8a868), .5 + .5 * Math.sin(t * 34)), grain(p)), { seg: 8, steps: 6 });
  R.bone('head', 'torso', [0, .28, 0]);
  const cells = (d: THREE.Vector3) => { const az = Math.atan2(d.z, d.x), row = Math.floor((d.y + 1) * 3.5); return Math.sin(az * 6 + row * 1.7) * Math.sin((d.y + 1) * 3.5 * Math.PI); };
  R.blob('head', [0, .46, 0], [.12, .2, .12], (p, d) => { const f = sst(d.z, .5, .75) * (1 - sst(Math.abs(d.y + .45), .2, .32)); return mul(mix(mix(ridge, pit, sst(cells(d), .1, .5) * (1 - f)), C(0x4a1408), f * .9), grain(p)); },
    { seg: 16, deform: d => (1 - .32 * Math.max(0, d.y) ** 2) * (1 - .06 * sst(cells(d), .1, .5)) });
  R.bone('eyes', 'head', [0, .37, .1]).eyes([[-.042, .37, .1], [.042, .37, .1]], .027, [0, .2, 1]);
  for (const sx of [-1, 1]) { const n = sx < 0 ? 'al' : 'ar'; R.bone(n, 'torso', [sx * .045, .23, 0]); R.tube(n, [[sx * .04, .23, 0], [sx * .1, .2, .02], [sx * .14, .21, .03]], [.02, .016, .022], solid(0xfff0cf), { seg: 5, steps: 3 }); }
}

/** Der Hallimasch (boss): many caps grown together into one, lilac light in the cracks and in the belly mouth,
 *  two unequal eyes (+ a third on a side cap), long arms, mycelium threads trailing behind */
function hallimasch(R: RigLike) {
  const umber = C(0x33231c), honey = C(0xeaa21c), gold = C(0xffd24a), lilac = C(0xc86aff), glow = C(0xf0b8ff), cream = C(0xfff0cf), dk = C(0x7a3c0a);
  const crack = (p: THREE.Vector3) => 1 - sst(Math.abs(vn(p.x * 9, p.y * 9, p.z * 9) - .5), .012, .035);
  const hide: Col = (p, d) => {
    const m = sst(d.z, .45, .6) * (1 - sst(Math.abs(p.y - .3), .028, .05)) * (1 - sst(Math.abs(p.x), .13, .2)); // belly mouth, lit from inside
    return mul(mix(mix(mix(umber, C(0x5a3c28), sst(-d.y, -.3, .9)), lilac, crack(p) * .95), glow, m), grain(p, 50, .08));
  };
  const scales: Col = (p, d) => { const k = Math.hypot(d.x, d.z), s = sst(vn(p.x * 34, p.y * 34, p.z * 34), .62, .7) * (1 - sst(k, .3, .85)); let c = mix(dk, mix(honey, gold, sst(k, .5, .95)), sst(k, 0, .55)); c = mix(c, C(0x3a1c06), s * .8); if (d.y < .1) c = mix(c, cream, .7); return mul(c, grain(p, 50, .06)); };
  const cap = capCol(scales, gills(0xfff3d8, 0xd9b27a, 30)), stem = solid(0xfff0cf);
  R.bone('torso', null, [0, .2, 0]);
  R.blob('torso', [0, .34, 0], [.26, .27, .23], hide, { seg: 18, deform: d => 1 + .16 * Math.max(0, -d.y) });
  R.tube('torso', [[-.2, .315, .16], [-.1, .34, .225], [0, .345, .24], [.1, .34, .225], [.2, .315, .16]], [.02, .03, .032, .03, .02], (p) => mul(umber, grain(p)), { seg: 6, steps: 8 });
  R.bone('jaw', 'torso', [0, .27, .15]).blob('jaw', [0, .255, .2], [.17, .038, .07], (p) => mul(umber, grain(p)), { seg: 12 });
  sprout(R, 'torso', [.2, .46, -.08], [.8, 1, -.3], .13, .1, stem, cap); sprout(R, 'torso', [-.2, .44, -.1], [-1, .8, -.4], .1, .085, stem, cap);
  sprout(R, 'torso', [-.06, .48, -.2], [-.2, .8, -1], .12, .09, stem, cap); sprout(R, 'torso', [.12, .3, -.2], [.5, .3, -1], .09, .07, stem, cap);
  for (const [x, w] of [[-.07, .0], [.02, .6], [.09, 1.3]]) R.tube('torso', [[x, .1, -.16], [x * 1.6 + Math.sin(w) * .05, .03, -.36], [x * 2 - Math.sin(w) * .06, .012, -.56]], [.022, .012, .005], () => mix(glow, lilac, .4), { seg: 5, steps: 5 }); // mycelium threads
  R.bone('head', 'torso', [0, .56, 0]);
  R.tube('head', [[0, .54, 0], [0, .62, 0]], [.12, .11], stem, { seg: 9, steps: 2 });
  R.blob('head', [0, .64, 0], [.36, .2, .34], cap, { seg: 24, deform: capCut(.2, .05) });
  R.blob('head', [.3, .61, .08], [.14, .1, .14], cap, { seg: 12, rot: [0, 0, -.5], deform: capCut(.1, .03) });
  R.blob('head', [-.29, .63, -.1], [.12, .09, .12], cap, { seg: 12, rot: [0, 0, .45], deform: capCut(.09, .03) });
  R.blob('head', [.08, .83, -.08], [.11, .08, .11], cap, { seg: 12, rot: [-.2, 0, -.15], deform: capCut(.08, .025) });
  R.bone('eyes', 'head', [0, .7, .3]);
  R.eyes([[-.1, .715, .3]], .055, [0, .35, .9], 14); R.eyes([[.11, .7, .297]], .036, [0, .35, .9]); R.eyes([[.36, .66, .16]], .028, [.5, .3, .8]);
  for (const sx of [-1, 1]) {
    const a = sx < 0 ? 'al' : 'ar', l = sx < 0 ? 'll' : 'lr';
    R.bone(a, 'torso', [sx * .22, .42, 0]).bone(a + '2', a, [sx * .42, .42, 0]);
    R.tube(a, [[sx * .2, .42, 0], [sx * .43, .42, 0]], [.062, .05], hide, { seg: 8, steps: 3 });
    R.tube(a + '2', [[sx * .41, .42, 0], [sx * .62, .42, 0]], [.05, .046], hide, { seg: 8, steps: 3 });
    R.blob(a + '2', [sx * .66, .42, 0], [.085, .07, .08], (p) => mul(honey, grain(p)), { seg: 10 });
    R.bone(l, 'torso', [sx * .11, .15, 0]);
    R.tube(l, [[sx * .11, .17, 0], [sx * .11, .05, 0]], [.078, .07], hide, { seg: 8, steps: 2 });
    R.blob(l, [sx * .11, .032, .04], [.09, .032, .12], (p) => mul(honey, grain(p)), { seg: 10 });
  }
}

/** Nesselqualle (29.11.2026, Basti): a jellyfish made of fungus flesh. A broad flat ochre to green-grey cap, asymmetric,
 *  deeply notched at the rim, some lobes hanging lower than others; clusters of orange glowing bubbles grow out of it like
 *  foam or fish roe (the spine mesh: they flash when it stings). Underneath an eggshell bulb, five tentacles: three are
 *  legs, two are arms. Two eyes sit on the lobes either side of the front notch. Role: hedgehog (a pack that stings in
 *  a pulse). */
// incisions sit exactly on a vertex column of the cap (seg 40 -> 24 columns at azimuth pi - k * 15 deg): [column, half width rad, depth]
const QUALLE_NOTCH: [number, number, number][] = [[6, .3, .58], [1, .27, .36], [11, .4, .3], [15, .3, .5], [20, .45, .42]].map(([k, w, d]) => [Math.PI - k * Math.PI / 12, w, d]);
const qualleR = (az: number, dy: number) => {
  let f = 1 + (.07 * Math.sin(az * 3 + 1.2) + .05 * Math.sin(az * 5 - .4) + .06 * Math.cos(az - .6)) * (1 - dy * dy); // lopsided (not at the top: the pole stays closed)
  const rim = 1 - Math.abs(dy) ** 3;
  for (const [a, wd, dp] of QUALLE_NOTCH) { let da = Math.abs(az - a) % (Math.PI * 2); if (da > Math.PI) da = Math.PI * 2 - da; f -= dp * Math.max(0, 1 - da / wd) ** 1.4 * rim; }
  return f;
};
const QC: V3 = [.015, .4, -.02], QR: V3 = [.34, .1, .31];
/** point on the cap top at azimuth az and polar fraction rho (0 = top, 1 = rim) */
function qualleTop(az: number, rho: number): V3 {
  const th = rho * Math.PI / 2, d = new THREE.Vector3(Math.cos(az) * Math.sin(th), Math.cos(th), Math.sin(az) * Math.sin(th)), f = qualleR(az, d.y) * (1 + .05 * Math.max(0, d.y) ** 3);
  return [QC[0] + d.x * QR[0] * f, QC[1] + d.y * QR[1] * f, QC[2] + d.z * QR[2] * f];
}
function nesselqualle(R: RigLike) {
  const ochre = C(0xd8920e), dochre = C(0x8c4e08), sage = C(0x6c8058), slate = C(0x3a4a36), shell = C(0xf4ecda), cream = C(0xe6d6b8);
  const capTop: Col = (p, d) => {
    const az = Math.atan2(d.z, d.x), n = vn(p.x * 7 + 2, p.y * 7, p.z * 7), k = Math.hypot(d.x, d.z);
    let c = mix(ochre, sage, sst(n + k * .6, .55, .85)); // ochre in the middle, grey-green patches spreading from the rim
    c = mix(c, dochre, sst(vn(p.x * 22, p.y * 22, p.z * 22), .62, .72) * .5); // darker freckles
    c = mix(c, slate, sst(k, .78, 1) * .7); // the rim goes grey-green
    c = mul(c, .95 + .05 * Math.sin(az * 34 + n * 6)); // fine radial streaks like wet jelly
    return mul(c, grain(p, 60, .06));
  };
  const under: Col = (p, d) => mul(mix(shell, C(0xd8c8a4), sst(Math.sin(Math.atan2(d.z, d.x) * 30), -.2, .6) * sst(Math.hypot(d.x, d.z), .2, .6) * .7), grain(p, 40, .05));
  const flesh: Col = (p, _d, t) => mul(mix(shell, cream, .35 + .35 * Math.sin(t * 38)), grain(p, 60, .06));
  R.bone('torso', null, [0, .2, 0]);
  // eggshell bulb under the cap, with a frilly lower edge
  R.blob('torso', [0, .27, .02], [.13, .12, .13], (p, d) => mul(mix(shell, C(0xe2d2b4), sst(-d.y, -.2, .9)), .94 + .1 * vn(p.x * 60, p.y * 14, p.z * 60)), { seg: 12, deform: d => 1 + .1 * Math.max(0, -d.y) * Math.sin(Math.atan2(d.z, d.x) * 7) });
  // the cap
  R.bone('puff', 'torso', [0, .37, 0]);
  R.blob('puff', QC, QR, capCol(capTop, under), { seg: R.lod === 'full' ? 40 : 26, deform: d => { const az = Math.atan2(d.z, d.x); return capCut(QR[1], .04, () => qualleR(az, d.y) * (1 + .05 * Math.max(0, d.y) ** 3))(d); } });
  // lobes that hang lower than the rest (left back, right back, right)
  if (R.lod === 'full') for (const [az, rad, tilt, sz] of [[-2.6, .27, .85, 1], [-1.15, .29, .6, .8], [.25, .3, 1.05, .9], [2.15, .27, .45, .7]] as [number, number, number, number][]) {
    const t = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az)), q = new THREE.Quaternion().setFromAxisAngle(t, -tilt).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -az));
    const e = new THREE.Euler().setFromQuaternion(q), r0 = rad * qualleR(az, 0) + .03;
    R.blob('puff', [QC[0] + Math.cos(az) * r0, .385 - .02 * tilt, QC[2] + Math.sin(az) * r0], [.12 * sz, .026, .1 * sz], capCol(capTop, under), { rot: [e.x, e.y, e.z], seg: 10, deform: d => 1 + .12 * Math.sin(Math.atan2(d.z, d.x) * 4 + az) * (1 - Math.abs(d.y)) });
  }
  // eyes on the two lobes either side of the front notch
  const eL = qualleTop(Math.PI / 2 + .55, .8), eR = qualleTop(Math.PI / 2 - .5, .78);
  if (R.lod === 'full') for (const e of [eL, eR]) R.blob('puff', [e[0], e[1] - .005, e[2]], [.045, .036, .045], capTop, { seg: 9 });
  R.bone('eyes', 'puff', [0, eL[1] + .02, (eL[2] + eR[2]) / 2]).eyes([[eL[0], eL[1] + .022, eL[2] + .012], [eR[0], eR[1] + .018, eR[2] + .012]], .032, [0, .5, 1]);
  // clusters of orange glowing bubbles (foam / fish roe) on the cap = the "spines": they flash when it stings
  if (R.lod === 'full') {
    const piv = R.pivot('puff'); let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [az, rho, n, sp] of [[2.5, .38, 11, .075], [-.75, .52, 10, .07], [.55, .22, 6, .05], [-2.45, .66, 7, .055], [1.25, .7, 4, .035], [-1.55, .25, 5, .045], [3.05, .72, 4, .032]] as [number, number, number, number][]) {
      const c = qualleTop(az, rho);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, rr = Math.sqrt((i + rnd()) / n) * sp, x = c[0] + Math.cos(a) * rr, z = c[2] + Math.sin(a) * rr;
        const r = (.018 + rnd() * .013) * (1.15 - .5 * rr / sp), g = r > .025 ? new THREE.IcosahedronGeometry(r, 0) : new THREE.OctahedronGeometry(r, 0);
        g.rotateY(rnd() * 3); g.rotateX(rnd() * 3);
        const az2 = Math.atan2(z - QC[2], x - QC[0]), rho2 = Math.min(.95, Math.hypot(x - QC[0], z - QC[2]) / (QR[0] * .95)), top = qualleTop(az2, rho2);
        const y = top[1] + r * .35 + (1 - rr / sp) * r * 1.3; // piled up in the middle of the cluster
        const col: number[] = [], v = .75 + rnd() * .25; for (let k = 0; k < g.attributes.position.count; k++) col.push(v, v, v);
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.translate(x - piv[0], y - piv[1], z - piv[2]); R.spineGeos.push(g);
      }
    }
  }
  // tentacles: three legs (back, left, right) curling out at the ground, two arms hanging forward.
  // The thin lower halves are left out of the shadow stand-in.
  const tip = (t0: number): Col => (p, d, t) => mix(flesh(p, d, t), sage, sst(t, t0, 1) * .6);
  for (const [n, az] of [['tb', -Math.PI / 2 - .15], ['tl', -2.8], ['tr', -.3]] as [string, number][]) {
    const cx = Math.cos(az), cz = Math.sin(az), P = (r: number, y: number): V3 => [cx * r, y, cz * r + .02];
    const hip = P(.07, .2), knee = P(.2, .11);
    R.bone(n, 'torso', hip).bone(n + '2', n, knee);
    R.tube(n, [hip, P(.13, .19), P(.18, .155), knee], [.042, .036, .031, .027], flesh, { seg: 7, steps: 5 });
    if (R.lod === 'full') R.tube(n + '2', [knee, P(.21, .05), P(.26, .014), P(.32, .016), P(.35, .05), P(.33, .075)], [.027, .022, .017, .012, .008, .005], tip(.45), { seg: 6, steps: 8 });
  }
  for (const sx of [-1, 1]) {
    const a = sx < 0 ? 'al' : 'ar', az = Math.PI / 2 - sx * .7, cx = Math.cos(az), cz = Math.sin(az), P = (r: number, y: number, f = 0): V3 => [cx * r, y, cz * r + f];
    const sh = P(.1, .29), el = P(.2, .25, .06);
    R.bone(a, 'torso', sh).bone(a + '2', a, el);
    R.tube(a, [sh, P(.15, .285, .02), el], [.034, .029, .025], flesh, { seg: 7, steps: 4 });
    if (R.lod === 'full') R.tube(a + '2', [el, P(.26, .2, .11), P(.26, .14, .16), P(.21, .11, .2), P(.18, .14, .21), P(.2, .17, .2)], [.025, .02, .015, .011, .007, .005], tip(.4), { seg: 6, steps: 9 });
  }
}


/** Stelzstumpf (29.11.2026, Basti): a hollowed out, rotten tree stump with thick furrowed bark and a wavy, jagged rim,
 *  filled with a lilac-grey fungus mass that bulges out at the bottom in beads and threads and stands on five pointed root
 *  stilts with root branches. Out of three cracks in the bark grow clusters of 4-6 mushrooms (first slanting out, then
 *  curving up towards the light), their saturated lilac caps glow a little. Two yellow eyes look out of holes in the bark.
 *  About twice as tall as the player. Body space: trunk axis = y, front = +z (u = .25 on the sheet). */
export const STUMP = {
  /** trunk: bottom, mean rim height, outer radius; eye holes (height, half angle), the three cracks [angle, height, mushrooms] */
  y0: .98, top: 2.42, R: .45, wall: .085, eyeY: 1.9, eyeA: .29,
  cracks: [[Math.PI / 2 + 1.2, 2.02, 6], [Math.PI / 2 - 1.55, 1.56, 4], [Math.PI * 1.5 + .35, 1.82, 5]] as [number, number, number][],
  /** root stilts: angles (0 = front), hip / knee / tip [radius, height] */
  legs: 5, hip: [.24, .86], knee: [.53, .5], tip: [.7, 0],
};
const stumpRim = (az: number): number => {
  const k = az / (Math.PI * 2) * 10 + .35 * Math.sin(az * 2), i = Math.floor(k), f = k - i, amp = .35 + .65 * h3(i * 1.7, 3, 9);
  const tooth = (1 - Math.abs(f * 2 - 1)) ** 1.6 * amp; // saw teeth of different heights
  return STUMP.top + .07 * Math.sin(3 * az + .7) + .045 * Math.sin(5 * az + 2) + .1 * tooth - .04;
};
/** 0..1 how much of an eye hole / crack lies at (az, y) on the bark */
const azd = (a: number, b: number) => { let d = a - b; d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return d; };
function stumpHole(az: number, y: number) {
  let h = 0; for (const s of [-1, 1]) { const d = Math.hypot(azd(az, Math.PI / 2 + s * STUMP.eyeA) * STUMP.R, (y - STUMP.eyeY) * 1.15); h = Math.max(h, 1 - sst(d, .045, .085)); }
  return h;
}
function stumpCrack(az: number, y: number) {
  let c = 0; for (const [a, cy] of STUMP.cracks) { const dx = azd(az, a) * STUMP.R + .025 * Math.sin(y * 31), dy = Math.abs(y - cy); c = Math.max(c, (1 - sst(Math.abs(dx), .018, .05)) * (1 - sst(dy, .16, .26))); }
  return c;
}
/** outer bark radius: furrowed plates, a little flare at the foot, dents at holes and cracks */
function stumpR(az: number, y: number) {
  const wob = Math.sin(az * 8 + vn(Math.cos(az) * 2, y * 2.2, Math.sin(az) * 2) * 3.4);
  const plate = sst(Math.abs(wob), .05, .75); // thick bark plates with deep furrows between
  const lump = (vn(Math.cos(az) * 1.3 + 5, y * 1.4, Math.sin(az) * 1.3) - .5) * .1; // the trunk is not round: bulges and hollows
  return STUMP.R + .06 * (1 - sst(y, STUMP.y0, STUMP.y0 + .5)) - .015 * (y - 1.6) + .06 * plate + lump - .07 * stumpHole(az, y) - .035 * stumpCrack(az, y);
}
function stelzstumpf(R: RigLike) {
  const S = STUMP, bark = C(0x45362c), ridge = C(0x6a5544), furrow = C(0x140d0a), rot = C(0x7a5636), wood = C(0xb08e66), dwood = C(0x4e3a2c);
  const fg = C(0x76688a), fgL = C(0x9c8cb2), fgD = C(0x43384f), lil = C(0x9a4ae0), hole = C(0x160c1c);
  const fungus: Col = (p) => { const n = vn(p.x * 14, p.y * 14, p.z * 14), m = vn(p.x * 40, p.y * 40, p.z * 40); return mul(mix(mix(fgD, fg, sst(n, .25, .55)), fgL, sst(n, .62, .8) * .8 + sst(m, .7, .8) * .3), 1); };
  R.bone('torso', null, [0, 1.1, 0]);
  // ---- the trunk: one sheet, outer bark up, over the jagged lip, down the inside to the fungus filling
  const OUT = .62, LIP = .78;
  const P = (u: number, v: number): V3 => {
    const az = u * Math.PI * 2, c = Math.cos(az), s = Math.sin(az), top = stumpRim(az);
    if (v <= OUT) { const y = S.y0 + (top - .02 - S.y0) * (v / OUT), r = stumpR(az, y); return [c * r, y, s * r]; }
    const Ro = stumpR(az, top - .02), Ri = S.R - S.wall + .01 * Math.sin(az * 5);
    if (v <= LIP) { const th = (v - OUT) / (LIP - OUT) * Math.PI, rm = (Ro + Ri) / 2, hw = (Ro - Ri) / 2, r = rm + hw * Math.cos(th); return [c * r, top - .02 + .035 * Math.sin(th), s * r]; }
    const k = (v - LIP) / (1 - LIP), y = top - .02 - (top - .02 - 2.16) * k, r = Ri - .012 * k; return [c * r, y, s * r];
  };
  const trunk: Col = (p, n, v) => {
    const az = Math.atan2(p.z, p.x), y = p.y;
    if (v > OUT + .01) { // rotten wood: pale on the lip with growth rings, dark and lilac-veined inside
      const ring = .5 + .5 * Math.sin(Math.hypot(p.x, p.z) * 140 + vn(p.x * 9, 0, p.z * 9) * 3), vein = 1 - sst(Math.abs(vn(p.x * 18, p.y * 18, p.z * 18) - .5), .015, .04);
      let c = v < LIP ? mix(mix(rot, wood, .4 + .5 * ring), dwood, sst(v, LIP - .04, LIP)) : mix(dwood, C(0x2c2026), sst(v, LIP, 1));
      c = mix(c, lil, vein * .7); return mul(c, grain(p, 60, .08));
    }
    const wob = Math.sin(az * 8 + vn(Math.cos(az) * 2, y * 2.2, Math.sin(az) * 2) * 3.4), aw = Math.abs(wob);
    const pl = sst(aw, .1, .38), edge = sst(aw, .38, .6) * (1 - sst(aw, .9, 1)); // deep furrow, plate edge (lit), plate middle
    const fib = vn(Math.cos(az) * 40, y * 5, Math.sin(az) * 40), cross = 1 - sst(Math.abs(Math.sin(y * 7 + vn(Math.cos(az) * 3, 0, Math.sin(az) * 3) * 4)), .0, .06); // fibres, a few cross cracks
    let c = mix(bark, ridge, sst(fib, .3, .85) * .8 + edge * .35);
    c = mix(c, C(0x2a1f18), sst(vn(p.x * 7, y * 7, p.z * 7), .55, .75) * .55); // dark weathered streaks
    c = mix(furrow, c, pl * (1 - cross * .7 * pl));
    c = mix(c, C(0x6e7262), sst(vn(p.x * 16 + 7, y * 16, p.z * 16), .8, .84) * pl * .6); // rare grey-green lichen dots
    c = mix(c, rot, sst(vn(p.x * 4 + 2, y * 3, p.z * 4), .76, .86) * .35); // soft rotten patches
    c = mix(c, mix(fgD, fg, .5), sst(1 - sst(y, S.y0, S.y0 + .16), .2, 1) * .8); // fungus creeping up from the bottom
    const cr = stumpCrack(az, y); c = mix(c, mix(lil, fgL, .35), sst(cr, .05, .6)); c = mix(c, hole, sst(cr, .75, 1) * .7);
    const ho = stumpHole(az, y); c = mix(c, C(0x050304), sst(ho, .02, .3)); // 29.11.2026 Basti: eye holes rimmed black
    void n; return mul(c, grain(p, 70, .1));
  };
  R.sheet('torso', P, R.lod === 'full' ? 48 : 18, R.lod === 'full' ? 14 : 8, trunk);
  // ---- the filling, a lumpy lilac-grey mass just under the rim
  R.blob('torso', [0, 2.24, 0], [.385, .13, .385], fungus, { seg: 14, deform: d => 1 + .14 * (vn(d.x * 4 + 3, d.y * 4, d.z * 4) - .5) * 2 });
  // ---- eyes in the two holes (a lilac glowing ring round each, see the caps)
  R.bone('eyes', 'torso', [0, S.eyeY, .39]);
  const ep = (sx: number): V3 => { const a = Math.PI / 2 - sx * S.eyeA, r = stumpR(a, S.eyeY) + .006; return [Math.cos(a) * r, S.eyeY, Math.sin(a) * r]; };
  R.eyes([ep(-1), ep(1)], .046, [0, .05, 1], 8);
  // ---- the mass at the bottom: bulges out under the bark, beads round the edge, threads hanging down
  R.bone('mass', 'torso', [0, 1.0, 0]);
  R.blob('mass', [0, .95, 0], [.57, .24, .57], fungus, { seg: 16, deform: d => 1 + .18 * (vn(d.x * 3 + 1, d.y * 3, d.z * 3) - .5) * 2 + .08 * Math.max(0, -d.y) });
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 7; i++) { // beads (Wülste): sagging sausages along the lower edge
    const a0 = i / 7 * Math.PI * 2 + rnd() * .3, a1 = a0 + .6 + rnd() * .3, am = (a0 + a1) / 2, r = .54 + rnd() * .05, y = .93 + rnd() * .06, sag = .06 + rnd() * .06;
    R.tube('mass', [[Math.cos(a0) * r, y, Math.sin(a0) * r], [Math.cos(am) * (r + .04), y - sag, Math.sin(am) * (r + .04)], [Math.cos(a1) * r, y, Math.sin(a1) * r]],
      [.05, .085 + rnd() * .025, .05], (p) => mul(mix(fg, fgL, sst(p.y, .86, 1) * .6), grain(p, 50, .1)), { seg: 7, steps: 4 });
  }
  for (let i = 0; i < 7; i++) { // slimy threads
    const a = i / 7 * Math.PI * 2 + .4 + rnd() * .4, r = .2 + rnd() * .22, L = .2 + rnd() * .25, x = Math.cos(a) * r, z = Math.sin(a) * r, dx = (rnd() - .5) * .08, dz = (rnd() - .5) * .08;
    R.tube('mass', [[x, .86, z], [x + dx * .5, .86 - L * .55, z + dz * .5], [x + dx, .86 - L, z + dz]], [.028, .011, .02], (p) => mul(mix(fg, fgL, sst(p.y, .5, .85)), grain(p)), { seg: 5, steps: 3 });
  }
  // ---- five pointed root stilts with root branches
  const legCol: Col = (p, _d, t) => mul(mix(mix(mix(fg, C(0x6e6478), .45), fgD, sst(p.y, .55, 0) * .8), fgL, .18 * (.5 + .5 * Math.sin(t * 40 + p.x * 30))), grain(p, 60, .12));
  for (let i = 0; i < S.legs; i++) {
    const az = Math.PI / 2 + i / S.legs * Math.PI * 2, c = Math.cos(az), s = Math.sin(az), o = (r: number, y: number, ex = 0): V3 => [Math.cos(az + ex) * r, y, Math.sin(az + ex) * r];
    const hip = o(S.hip[0], S.hip[1]), knee = o(S.knee[0], S.knee[1]), tip = o(S.tip[0], S.tip[1]), n = 'r' + i;
    R.bone(n, 'mass', hip).bone(n + '2', n, knee);
    R.tube(n, [hip, o(.4, .72, .05), knee], [.085, .068, .056], legCol, { seg: 7, steps: 3 });
    R.tube(n + '2', [knee, o(.64, .26, -.04), tip], [.056, .032, .006], legCol, { seg: 7, steps: 3 });
    const sd = i % 2 ? 1 : -1, b0: V3 = [knee[0] + (tip[0] - knee[0]) * .35, knee[1] + (tip[1] - knee[1]) * .35, knee[2] + (tip[2] - knee[2]) * .35];
    R.tube(n + '2', [b0, o(.72, .16, sd * .16), o(.8, .02, sd * .26)], [.026, .014, .004], legCol, { seg: 5, steps: 2 }); // root branch down to the ground
    R.tube(n, [o(.36, .76), o(.47, .62, -sd * .2), o(.52, .5, -sd * .3)], [.03, .015, .004], legCol, { seg: 5, steps: 2 }); // little side root
    void c; void s;
  }
  // ---- three clusters of mushrooms out of the cracks: stem slants out, then curves up; caps (glowing) go to the 'puff' mesh
  R.bone('puff', 'torso', [0, 1.8, 0]);
  const piv = R.pivot('puff'), stemCol: Col = (p, _d, t) => mul(mix(mix(fgD, fg, sst(t, 0, .25)), fgL, sst(t, .3, 1) * .7), grain(p, 60, .08));
  for (const [ca, cy, cnt] of S.cracks) {
    for (let j = 0; j < cnt; j++) {
      const q = (j + .5) / cnt - .5, az = ca + q * .32 / S.R + (rnd() - .5) * .04, y = cy + (rnd() - .5) * .24 + Math.abs(q) * -.06;
      const r0 = stumpR(az, y) - .015, out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)), tan = new THREE.Vector3(-Math.sin(az), 0, Math.cos(az));
      const L = .17 + (1 - Math.abs(q) * 1.6) * .2 + rnd() * .08, sr = .018 + L * .045, cr = .045 + L * .11 + rnd() * .012, lean = (rnd() - .5) * .5 + q * .5;
      const d0 = out.clone().addScaledVector(tan, lean).normalize(), up = new THREE.Vector3(0, 1, 0);
      const p0 = new THREE.Vector3(Math.cos(az) * r0, y, Math.sin(az) * r0);
      const p1 = p0.clone().addScaledVector(d0, L * .34).addScaledVector(up, L * .12), p2 = p1.clone().addScaledVector(d0, L * .14).addScaledVector(up, L * .3), p3 = p2.clone().addScaledVector(d0, .02 * L).addScaledVector(up, L * .42);
      R.tube('torso', [p0, p1, p2, p3].map(v => [v.x, v.y, v.z] as V3), [sr * 1.25, sr, sr * .92, sr * .85], stemCol, { seg: 6, steps: 4 });
      if (R.lod !== 'full') continue;
      const tilt = new THREE.Euler((rnd() - .5) * .2, rnd() * 6, (rnd() - .5) * .2), cap = stumpCap(cr, .55 + rnd() * .2);
      cap.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p3.x - piv[0], p3.y + cr * .05 - piv[1], p3.z - piv[2]), new THREE.Quaternion().setFromEuler(tilt), new THREE.Vector3(1, 1, 1)));
      R.spineGeos.push(cap);
    }
  }
  // 29.11.2026 Basti: lots of the lilac mushrooms grow out of the top, out of the filling: a dense crown, taller in the middle,
  // the outer ones lean out over the rim first and then curve up towards the light
  for (let j = 0; j < 18; j++) {
    const ga = j * 2.39996 + rnd() * .5, rr = Math.sqrt((j + .5) / 18) * .31, x = Math.cos(ga) * rr, z = Math.sin(ga) * rr;
    const y = 2.24 + .13 * Math.sqrt(Math.max(0, 1 - (rr / .385) ** 2)) - .02, k = rr / .31;
    const L = .2 + (1 - k) * .26 + rnd() * .12, sr = .016 + L * .04, cr = .04 + L * .1 + rnd() * .015;
    const out = new THREE.Vector3(Math.cos(ga), 0, Math.sin(ga)), up = new THREE.Vector3(0, 1, 0), lean = .15 + k * .85;
    const p0 = new THREE.Vector3(x, y, z), p1 = p0.clone().addScaledVector(out, L * .3 * lean).addScaledVector(up, L * (.35 - .2 * lean));
    const p2 = p1.clone().addScaledVector(out, L * .12 * lean).addScaledVector(up, L * .3), p3 = p2.clone().addScaledVector(up, L * .38);
    R.tube('torso', [p0, p1, p2, p3].map(v => [v.x, v.y, v.z] as V3), [sr * 1.2, sr, sr * .9, sr * .85], stemCol, { seg: 5, steps: 3 });
    if (R.lod !== 'full') continue;
    const cap = stumpCap(cr, .55 + rnd() * .2), tilt = new THREE.Euler((rnd() - .5) * .22, rnd() * 6, (rnd() - .5) * .22);
    cap.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p3.x - piv[0], p3.y + cr * .05 - piv[1], p3.z - piv[2]), new THREE.Quaternion().setFromEuler(tilt), new THREE.Vector3(1, 1, 1)));
    R.spineGeos.push(cap);
  }
}
/** one mushroom cap of the Stelzstumpf: a dome (deep lilac in the middle, brighter towards the rim) with a pale gill underside */
function stumpCap(r: number, h: number) {
  const dome = new THREE.SphereGeometry(1, 9, 3, 0, Math.PI * 2, 0, 1.3), bot = new THREE.CircleGeometry(.964, 9, 0);
  const yb = Math.cos(1.3); bot.rotateX(Math.PI / 2); bot.translate(0, yb, 0);
  const out: THREE.BufferGeometry[] = [];
  for (const [g, under] of [[dome, false], [bot, true]] as [THREE.BufferGeometry, boolean][]) {
    g.scale(r, r * h, r); g.translate(0, -yb * r * h, 0);
    const p = g.attributes.position, col: number[] = [], A = new THREE.Color(0x3a0896), B = new THREE.Color(0x5e12d6), Cr = new THREE.Color(0x8a46f0), G = new THREE.Color(0xd8c2ec), c = new THREE.Color();
    for (let k = 0; k < p.count; k++) { const rr = Math.hypot(p.getX(k), p.getZ(k)) / r; if (under) c.copy(G).lerp(new THREE.Color(0x9a7ab8), 1 - rr); else c.copy(A).lerp(B, sst(rr, .1, .6)).lerp(Cr, sst(rr, .75, 1)); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.push(g);
  }
  const m = mergeGeos(out); return m;
}
/** small merge (fungi.ts has no BufferGeometryUtils import; both parts have position, normal, uv, color, index) */
function mergeGeos(gs: THREE.BufferGeometry[]) {
  const keys = ['position', 'normal', 'uv', 'color'], o = new THREE.BufferGeometry(), idx: number[] = []; let base = 0;
  const arr: Record<string, number[]> = { position: [], normal: [], uv: [], color: [] };
  for (const g of gs) { for (const k of keys) arr[k].push(...Array.from(g.attributes[k].array as ArrayLike<number>)); for (const i of Array.from(g.index!.array as ArrayLike<number>)) idx.push(i + base); base += g.attributes.position.count; }
  o.setAttribute('position', new THREE.Float32BufferAttribute(arr.position, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(arr.normal, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(arr.uv, 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(arr.color, 3)); o.setIndex(idx); return o;
}


// ---------------- 29.11.2026 (Basti) bosses: a big Pilzwesen of the role in a colour of its own ----------------
/** the same builder, every colour passed through tf (skin atlas + vertex colours of the extra meshes) */
function tinted(build: (R: RigLike) => void, tf: (c: RGB) => RGB, extra?: (R: RigLike) => void) {
  return (R: RigLike) => {
    const W: RigLike = Object.create(R);
    const wrap = (col: Col): Col => (p, d, t) => tf(col(p, d, t));
    W.blob = (b, c, r, col, o) => R.blob(b, c, r, wrap(col), o);
    W.tube = (b, pts, radii, col, o) => R.tube(b, pts, radii, wrap(col), o);
    W.sheet = (b, P, nu, nv, col) => R.sheet(b, P, nu, nv, wrap(col));
    W.bone = (n, par, piv) => { R.bone(n, par, piv); return W; };
    W.eyes = (at, r, look, seg) => R.eyes(at, r, look, seg); W.pivot = n => R.pivot(n);
    const n0 = R.spineGeos.length; build(W);
    for (let i = n0; i < R.spineGeos.length; i++) { const a = R.spineGeos[i].getAttribute('color') as THREE.BufferAttribute | undefined; if (!a) continue; for (let k = 0; k < a.count; k++) { const c = tf([a.getX(k), a.getY(k), a.getZ(k)]); a.setXYZ(k, c[0], c[1], c[2]); } }
    extra?.(R);
  };
}
const lum = (c: RGB) => c[0] * .3 + c[1] * .55 + c[2] * .15;
/** cold ice blue: deep blue in the dark parts, cyan in the middle, frosty white on top */
const frostTf = (c: RGB): RGB => { const l = Math.min(1, lum(c) * .95); return mix(l < .55 ? mix([.02, .08, .26], [.12, .42, .86], l / .55) : mix([.12, .42, .86], [.82, .95, 1], (l - .55) / .45), c, .06); };
/** earth: dark brown bark, ochre fungus, pale sand highlights */
const earthTf = (c: RGB): RGB => { const l = Math.min(1, lum(c) * 1.05); return mix(l < .45 ? mix([.06, .035, .015], [.36, .2, .06], l / .45) : mix([.36, .2, .06], [.88, .6, .2], (l - .45) / .55), c, .14); };
/** frost boss: ice crystals sticking out of the cap, icicles round the rim (glowing 'puff' mesh) */
function frostCrystals(R: RigLike) {
  if (R.lod !== 'full') return;
  R.bone('puff', 'head', [0, .62, 0]); const piv = R.pivot('puff'), up = new THREE.Vector3(0, 1, 0);
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const add = (at: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, col: RGB) => {
    const g = new THREE.ConeGeometry(r, len, 5, 1); g.translate(0, len / 2, 0);
    const cs: number[] = []; for (let k = 0; k < g.attributes.position.count; k++) { const y = g.attributes.position.getY(k) / len; cs.push(...mix(col, [1, 1, 1], y * .7)); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(at.x - piv[0], at.y - piv[1], at.z - piv[2]), new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()), new THREE.Vector3(1, 1, 1)));
    R.spineGeos.push(g);
  };
  for (let i = 0; i < 9; i++) { // crown of crystals on top of the cap
    const a = i / 9 * Math.PI * 2 + rnd() * .4, r = i === 0 ? 0 : .06 + rnd() * .1, at = new THREE.Vector3(Math.cos(a) * r, .74 - r * .5, Math.sin(a) * r - .04);
    add(at, new THREE.Vector3(Math.cos(a) * r * 2.4, 1, Math.sin(a) * r * 2.4), (i === 0 ? .26 : .12 + rnd() * .1), i === 0 ? .045 : .022 + rnd() * .014, [.55, .85, 1]);
  }
  for (let i = 0; i < 14; i++) { // icicles hanging down from the cap rim
    const a = i / 14 * Math.PI * 2 + rnd() * .2; if (Math.sin(a) > .75) continue; // leave the face free
    add(new THREE.Vector3(Math.cos(a) * .232, .43, Math.sin(a) * .222), new THREE.Vector3(0, -1, 0), .06 + rnd() * .08, .016 + rnd() * .01, [.7, .92, 1]);
  }
}
export const FUNGI: Record<string, (R: RigLike) => void> = {
  f_stump: stelzstumpf, f_boss_raccoon: tinted(umaermling, frostTf, frostCrystals), f_boss_stump: tinted(stelzstumpf, earthTf),
  f_raccoon: umaermling, f_panda: hexenringler, f_toad: huepfbovist, f_sheep: rammporling, f_hedgehog: igelstaeubling, f_squirrel: huepfmorchel, f_boss: hallimasch, f_qualle: nesselqualle,
};
/** German names (preview page, test room) */
export const FUNGUS_NAMES: Record<string, string> = {
  f_raccoon: 'Umärmling', f_panda: 'Hexenringler', f_toad: 'Hüpfbovist', f_sheep: 'Rammporling', f_hedgehog: 'Igelstäubling', f_squirrel: 'Hüpfmorchel', f_boss: 'Der Hallimasch', f_stump: 'Stelzstumpf', f_qualle: 'Nesselqualle', f_boss_raccoon: 'Frost-Umärmling (Boss)', f_boss_stump: 'Erdpilz (Boss)',
};
/** glowing eye colour, the complement of the body colour */
export const FUNGUS_EYE: Record<string, number> = { f_raccoon: 0x7dfff2, f_panda: 0xfff27a, f_toad: 0xff62cc, f_sheep: 0xfff3c4, f_hedgehog: 0xffa42e, f_squirrel: 0x9cffc8, f_boss: 0xe2a6ff, f_stump: 0xffe15a, f_qualle: 0x9cc8ff, f_boss_raccoon: 0xe8fbff, f_boss_stump: 0xffb030 };
/** colour of the spore puff when one collapses */
export const FUNGUS_SPORE: Record<string, number> = { f_raccoon: 0xff5cb0, f_panda: 0x3fe0cc, f_toad: 0xd6ee22, f_sheep: 0xff8a1e, f_hedgehog: 0x8f86ff, f_squirrel: 0xffb840, f_boss: 0xc86aff, f_stump: 0xb48ad8, f_qualle: 0xffa040, f_boss_raccoon: 0xbfeaff, f_boss_stump: 0xc08a40 };
/** species whose 'puff' mesh glows by itself (emissive colour): the Stelzstumpf's mushroom caps */
export const FUNGUS_GLOW: Record<string, number> = { f_stump: 0x2a0c9a, f_boss_stump: 0xa87410 };
/** plain white map for glow meshes coloured by their vertices */
export const WHITE_TEX = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; })();
/** walk: one phase turn = stride m (two steps of a biped, one hop of the morel) */
export const FUNGUS_GAIT: Record<string, { stride: number; ref: number }> = {
  f_raccoon: { stride: .8, ref: 2.6 }, f_boss: { stride: 1.1, ref: 2.6 }, f_panda: { stride: .7, ref: 2.2 }, f_sheep: { stride: .9, ref: 1.7 },
  f_hedgehog: { stride: .3, ref: 1.8 }, f_squirrel: { stride: .9, ref: 3 }, f_toad: { stride: 1, ref: 2 }, f_stump: { stride: 1.2, ref: .8 }, f_qualle: { stride: .55, ref: 1.8 }, f_boss_raccoon: { stride: 1.1, ref: 2.6 }, f_boss_stump: { stride: 1.2, ref: 1.6 },
};
/** extra Pilzwesen that play an existing ROLE next to its own being (29.11.2026). balancing.yaml enemies.variants
 *  says which share of that role's packs shows up as this one. Behaviour + values = the role's. */
export const FUNGUS_ROLE: Record<string, EnemyType> = { f_qualle: 'hedgehog', f_boss_raccoon: 'raccoon', f_boss_stump: 'stump' };
/** glow of the "spine" mesh on its own (the Nesselqualle's bubbles shine at night), 0 = only the sting flash */
export const FUNGUS_SPINE_GLOW: Record<string, number> = { f_qualle: .45, f_boss_raccoon: .55 };
/** colour of the sting flash of the spines (default warm white) */
export const FUNGUS_SPINE_FLASH: Record<string, [number, number, number]> = { f_qualle: [1, .62, .16] };
/** spine bands of the Igelstäubling: indigo root, white, cyan tip */
export const FUNGUS_SPINE_TEX = (() => {
  const H = 32, d = new Uint8Array(H * 4), cs = (h: number) => new THREE.Color(h);
  for (let j = 0; j < H; j++) { const t = (j + .5) / H, c = cs(t < .3 ? 0x2c2690 : t < .8 ? 0xb9b0e6 : 0x4fd8f0); d.set([c.r * 255, c.g * 255, c.b * 255, 255].map(Math.round), j * 4); }
  const tx = new THREE.DataTexture(d, 1, H, THREE.RGBAFormat); tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.LinearFilter; tx.needsUpdate = true; return tx;
})();
/** Nesselqualle bubbles: deep orange below, bright yellow-orange on top */
const QUALLE_BUBBLE_TEX = (() => {
  const H = 16, d = new Uint8Array(H * 4), a = [214, 62, 0], b = [255, 146, 16]; // sRGB bytes (the texture is sRGB)
  for (let j = 0; j < H; j++) { const t = sst((j + .5) / H, .25, .9); d.set([0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t)).concat(255), j * 4); }
  const tx = new THREE.DataTexture(d, 1, H, THREE.RGBAFormat); tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.LinearFilter; tx.needsUpdate = true; return tx;
})();
export const FUNGUS_SPINE_TEXS: Record<string, THREE.Texture> = { f_qualle: QUALLE_BUBBLE_TEX, f_boss_raccoon: WHITE_TEX };

// ---------------- animation ----------------
// Called from animals.ts animate() after the shared part (speed, one-shot triggers, blink, look). Rest pose = all bones
// unrotated. Loop lengths of the baked clips (animals.ts bakeAnimal): idle 8.2 s, stun 9 s (toad role: 2pi/7 s, 2pi s),
// so idle motion only uses whole multiples of WI, stun of WS.
const WI = Math.PI * 2 / 8.2, WS = Math.PI * 2 / 9;
export interface FungusIn { w: number; run: number; ph: number; stun: boolean }
type B = Record<string, THREE.Bone>;
const set = (o: THREE.Object3D | undefined, x: number, y = 0, z = 0) => { if (o) o.rotation.set(x, y, z); };

export function animFungus(a: Animal, I: AnimIn, F: FungusIn) {
  const b = a.b; for (const k in b) b[k].scale.set(1, 1, 1);
  switch (a.key) {
    case 'f_raccoon': return biped(a, I, F, false);
    case 'f_boss': case 'f_boss_raccoon': return biped(a, I, F, true);
    case 'f_panda': return plate(a, I, F);
    case 'f_toad': return ball(a, I);
    case 'f_sheep': return ram(a, I, F);
    case 'f_hedgehog': return crawler(a, I, F);
    case 'f_qualle': return jelly(a, I, F);
    case 'f_stump': case 'f_boss_stump': return stilts(a, I, F);
    default: return hopper(a, I, F);
  }
}

/** Umärmling / Hallimasch: waddles on stub legs, the cap lags behind like jelly, the arms tell the story:
 *  hanging while it stands, wide open towards you while it walks, reaching while it runs, clapping shut to hug */
function biped(a: Animal, I: AnimIn, F: FungusIn, boss: boolean) {
  const b = a.b, m = a.m, now = I.now, s = m.seed, { w, run, ph } = F, st = F.stun, heavy = boss ? .6 : 1;
  const sw = Math.sin(ph), step = Math.abs(sw);
  b.ll.rotation.x = sw * .75 * w; b.lr.rotation.x = -sw * .75 * w;
  a.body.position.y = step * (.035 + .05 * run) * w * (boss ? 1.4 : 1);
  b.torso.rotation.set(.1 * w + .22 * run, 0, Math.sin(ph) * .17 * w * heavy);
  b.torso.scale.set(1 + Math.sin(now * WI * 3 + s) * .015, 1 - Math.sin(now * WI * 3 + s) * .02 - step * .03 * w, 1);
  const idle = 1 - w;
  b.head.rotation.set(-.12 * w - .12 * run + Math.sin(ph * 2 + .9) * .08 * w + Math.sin(now * WI * 2 + s) * .05 * idle, m.look * .5 * idle, -Math.sin(ph - .7) * .22 * w * heavy + Math.sin(now * WI + s) * .06 * idle);
  // arms: droop (z), forward (y), elbow
  let droop = 1.05 * idle + .12 * w - .1 * run, fwd = .5 * w + .55 * run, elbow = .25 * w + .35 * run + .15 * idle;
  let wav = Math.sin(now * WI * 4 + s) * .06 * idle + Math.sin(ph * 2) * .1 * w, asym = Math.sin(ph) * .18 * w;
  if (boss && I.rear) { const k = I.rear; droop = droop * (1 - k) - .95 * k; fwd *= 1 - k; elbow = elbow * (1 - k) - .3 * k; wav += Math.sin(now * 12) * .12 * k;
    b.torso.scale.y += .1 * k; b.torso.rotation.x -= .22 * k; b.head.rotation.x -= .25 * k; if (b.jaw) b.jaw.rotation.x = .75 * k; a.body.position.y += .02 * k; }
  if (m.atk > 0) { const k = Math.sin((1 - m.atk) * Math.PI); droop *= 1 - k; fwd += (1.45 - fwd) * k; elbow += .5 * k; b.torso.rotation.x += .25 * k; a.body.position.z += .07 * k; b.head.rotation.x += .15 * k; if (b.jaw) b.jaw.rotation.x = Math.max(b.jaw.rotation.x, .6 * k); }
  if (st) { droop = 1.25; fwd = .1; elbow = .2; wav = Math.sin(now * WS * 3 + s) * .12;
    b.head.rotation.set(Math.cos(now * WS * 3 + s) * .22 + .15, 0, Math.sin(now * WS * 3 + s) * .3); b.torso.rotation.z += Math.sin(now * WS * 2 + s) * .1; }
  if (m.hit > 0) { const k = m.hit * m.hit; b.torso.rotation.x -= .35 * k; b.head.rotation.x -= .4 * k; droop -= 1.2 * k; a.body.position.z -= .05 * k; b.torso.scale.y -= .08 * k; }
  set(b.al, 0, fwd + asym, droop + wav); set(b.ar, 0, -fwd + asym, -droop - wav);
  set(b.al2, 0, elbow, .25 * (droop > .5 ? 1 : 0)); set(b.ar2, 0, -elbow, -.25 * (droop > .5 ? 1 : 0));
  if (b.jaw && !st && !m.atk && !(boss && I.rear)) b.jaw.rotation.x = .08 + Math.max(0, Math.sin(now * WI * 3 + s)) * .1;
}

/** Hexenringler: scuttles on four root legs, the disc wobbles on its stalk like a spinning plate; slams the rim down */
function plate(a: Animal, I: AnimIn, F: FungusIn) {
  const b = a.b, m = a.m, now = I.now, s = m.seed, { w, ph } = F;
  for (const n of ['fl', 'fr', 'bl', 'br']) {
    const sx = n[1] === 'l' ? -1 : 1, o = (n === 'fl' || n === 'br' ? 0 : Math.PI), sw = Math.sin(ph + o), lift = Math.max(0, Math.cos(ph + o));
    b[n].rotation.set(0, -sx * sw * .45 * w, sx * lift * .4 * w); b[n + '2'].rotation.set(0, 0, -sx * lift * .35 * w);
  }
  a.body.position.y = Math.abs(Math.sin(ph)) * .025 * w;
  b.torso.rotation.set(Math.sin(ph * 2) * .04 * w, 0, Math.sin(ph) * .07 * w);
  const ang = ph + now * WI * 3 + s, tilt = .07 + .09 * w; // precession: the rim dips once around
  b.head.rotation.set(Math.cos(ang) * tilt + .06 * w, m.look * .3 * (1 - w), Math.sin(ang) * tilt);
  b.head.scale.y = 1 + Math.sin(now * WI * 4 + s) * .04;
  if (m.atk > 0) { const k = Math.sin((1 - m.atk) * Math.PI); b.head.rotation.x += .95 * k; b.torso.rotation.x += .2 * k; a.body.position.z += .08 * k; }
  if (F.stun) { const t = now * WS * 2 + s; b.head.rotation.set(Math.cos(t) * .32, 0, Math.sin(t) * .32); for (const n of ['fl', 'fr', 'bl', 'br']) b[n].rotation.z = (n[1] === 'l' ? 1 : -1) * .25; a.body.position.y = -.03; }
  if (m.hit > 0) { const k = m.hit * m.hit; b.head.rotation.x -= .6 * k; b.torso.scale.y = 1 - .2 * k; a.body.position.z -= .05 * k; }
}

/** Hüpfbovist: pumps like a bellows while it sits, stretches into the jump, the eye stalk whips behind */
function ball(a: Animal, I: AnimIn) {
  const b = a.b, m = a.m, now = I.now, air = I.air ?? 0, k = Math.sin(air * Math.PI), s7 = Math.sin(now * 7 + m.seed);
  if (air > 0) {
    const str = Math.cos(air * Math.PI); // +1 take-off .. -1 landing
    b.torso.scale.set(1 - .12 * str, 1 + .24 * str, 1 - .12 * str); b.torso.rotation.x = -.3 * str;
    b.fl.rotation.x = .9 * k + .3; b.fr.rotation.x = .9 * k + .3;
    b.stalk.rotation.set(-.75 * str, 0, 0); b.jaw.rotation.x = .45 * k;
  } else {
    b.torso.scale.set(1 + s7 * .035, 1 - s7 * .05, 1 + s7 * .035);
    b.stalk.rotation.set(Math.sin(now * 14 + m.seed) * .06, 0, s7 * .16); b.eyes.rotation.y = m.look * .6;
    b.jaw.rotation.x = .05 + Math.max(0, s7) * .12;
  }
  if ((I.tongue ?? 0) > 0) { b.jaw.rotation.x = .6; b.torso.rotation.x = .08; b.stalk.rotation.x = -.25; }
  if (a.tongue) { a.tongue.visible = (I.tongue ?? 0) > 0; a.tongue.scale.z = Math.max(.01, I.tongue ?? 0); }
  if (I.stun) { b.stalk.rotation.set(.95 + Math.sin(now * 2) * .1, 0, Math.sin(now * 3) * .35); b.torso.rotation.z = Math.sin(now * 2) * .1; b.jaw.rotation.x = .3; }
  if (m.hit > 0) { b.torso.scale.y -= .22 * m.hit; b.torso.scale.x += .12 * m.hit; b.torso.rotation.x -= .2 * m.hit; b.stalk.rotation.x -= .6 * m.hit; a.body.position.z -= .04 * m.hit; }
}

/** Rammporling: stomping trot, lowers the shield and scrapes, charges in a bounding gallop, tosses the shield up to hit */
function ram(a: Animal, I: AnimIn, F: FungusIn) {
  const b = a.b, m = a.m, now = I.now, s = m.seed, { w, ph } = F, R = Math.max(F.run, I.charge ? 1 : 0);
  for (const n of ['fl', 'fr', 'bl', 'br']) {
    const front = n[0] === 'f', o = (n === 'fl' || n === 'br' ? 0 : Math.PI) + s, sw = Math.sin(ph + o), cw = Math.cos(ph + o);
    const wu = -sw * .5 * w, wl = (front ? 1 : -1) * Math.max(0, cw) * .6 * w;
    const g = ph + (front ? 0 : Math.PI * .9) + (n[1] === 'r' ? .2 : 0), ru = -Math.sin(g) * .85, rl = (front ? 1 : -1) * Math.max(0, Math.cos(g)) * .8;
    b[n].rotation.x = wu + (ru - wu) * R; b[n + '2'].rotation.x = wl + (rl - wl) * R;
  }
  const fl = Math.max(0, Math.sin(ph));
  a.body.position.y = Math.abs(Math.sin(ph)) * .03 * w * (1 - R) + R * fl * .16;
  b.torso.rotation.set(Math.sin(ph * 2) * .04 * w * (1 - R) - .16 * Math.cos(ph) * R, 0, Math.sin(ph) * .06 * w * (1 - R));
  b.torso.scale.set(1 + Math.sin(now * WI * 3 + s) * .012, 1 + Math.sin(now * WI * 3 + s) * .02, 1);
  b.neck.rotation.x = -Math.sin(ph * 2) * .05 * w + Math.sin(now * WI * 2 + s) * .04 * (1 - w);
  b.head.rotation.set(0, m.look * .5 * (1 - w), 0);
  if (I.windup) { const k = I.windup; b.neck.rotation.x += .5 * k; b.head.rotation.x += .3 * k; b.torso.rotation.x += .1 * k;
    b.fr.rotation.x = Math.sin(now * 14) * .55 * k - .2 * k; b.fr2.rotation.x = .5 * k; b.bl.rotation.x += .25 * k; b.br.rotation.x += .25 * k; }
  if (I.charge) { b.neck.rotation.x += .55; b.head.rotation.x += .3; }
  if (m.atk > 0) { const u = 1 - m.atk, k = Math.sin(u * Math.PI); b.neck.rotation.x += .5 * Math.cos(u * Math.PI) * 1.1 - .2 * k; b.head.rotation.x -= .3 * k; a.body.position.z += .08 * k; b.torso.rotation.x -= .08 * k; }
  if (F.stun) { b.neck.rotation.x += .45; b.head.rotation.z += Math.sin(now * WS * 4 + s) * .3; b.torso.rotation.z += Math.sin(now * WS * 3 + s) * .09; }
  if (m.hit > 0) { const k = m.hit * m.hit; b.torso.rotation.x -= .18 * k; b.neck.rotation.x -= .3 * k; a.body.position.z -= .05 * k; }
}

/** Igelstäubling: six little feet run in a wave, the dome jiggles; puffing: feet and face pull in; attack: a kiss */
function crawler(a: Animal, I: AnimIn, F: FungusIn) {
  const b = a.b, m = a.m, now = I.now, s = m.seed, { w, ph } = F, pf = I.puff ?? 0;
  for (let i = 0; i < 3; i++) for (const sd of ['l', 'r']) {
    const o = i * 2.1 + (sd === 'l' ? 0 : Math.PI), bn = b['p' + i + sd];
    bn.rotation.set(Math.sin(ph + o) * .7 * w, 0, (sd === 'l' ? 1 : -1) * (Math.max(0, Math.cos(ph + o)) * .3 * w - .5 * pf));
    bn.scale.setScalar(1 - .35 * pf);
  }
  a.body.position.y = Math.abs(Math.sin(ph * 1.5)) * .01 * w - .02 * pf;
  b.torso.rotation.set(Math.sin(ph) * .035 * w, 0, Math.sin(ph * .5) * .07 * w);
  const br = Math.sin(now * WI * 4 + s);
  b.puff.rotation.set(Math.sin(ph * .5 + 1) * .05 * w, 0, -Math.sin(ph * .5) * .09 * w); b.puff.scale.set(1 + br * .012, 1 + br * .03, 1 + br * .012);
  b.head.rotation.set(Math.sin(now * WI * 2 + s) * .05 * (1 - w) + .3 * pf, m.look * .5 * (1 - w), 0);
  b.head.scale.setScalar(1 - .3 * pf);
  if (m.atk > 0) { const k = Math.sin((1 - m.atk) * Math.PI); b.head.scale.set(1 - .15 * k, 1 - .15 * k, 1 + .9 * k); a.body.position.z += .05 * k; }
  if (F.stun) { b.head.rotation.x += .35; b.head.rotation.z = Math.sin(now * WS * 4 + s) * .3; b.puff.rotation.z += Math.sin(now * WS * 3 + s) * .12; }
  if (m.hit > 0) { const k = m.hit * m.hit; b.torso.rotation.x -= .2 * k; b.puff.scale.y -= .15 * k; a.body.position.z -= .04 * k; }
}

/** Nesselqualle: the cap pulses like a swimming jelly (twice per stride while it walks), three tentacle legs step one
 *  after another and curl, the arms drift as if under water; stinging (puff): the cap balloons, all tentacles flare out
 *  and the bubbles flash; attack: both arms lash forward */
const QL: [string, number][] = [['tb', -Math.PI / 2 - .15], ['tl', -2.8], ['tr', -.3]];
const QA = new THREE.Vector3(), QQ = new THREE.Quaternion(), QX = new THREE.Vector3(1, 0, 0);
/** bone pose = swing about x (forward / back) then lift about the tangent of azimuth az (+ = the tip rises outward) */
function swingLift(o: THREE.Object3D, swing: number, lift: number, az: number) {
  QA.set(-Math.sin(az), 0, Math.cos(az)); o.quaternion.setFromAxisAngle(QA, lift).multiply(QQ.setFromAxisAngle(QX, swing));
}
function jelly(a: Animal, I: AnimIn, F: FungusIn) {
  const b = a.b, m = a.m, now = I.now, s = m.seed, { w, ph } = F, idle = 1 - w, pf = I.puff ?? 0, st = F.stun;
  const pulse = Math.sin(now * WI * 6 + s) * idle + Math.sin(ph * 2 - .6) * w * .8;
  b.puff.scale.set(1 + .05 * pulse, 1 - .1 * pulse, 1 + .05 * pulse);
  b.puff.rotation.set(-.07 * w + Math.sin(ph + .9) * .07 * w + Math.sin(now * WI * 2 + s) * .05 * idle, m.look * .35 * idle, Math.sin(ph - .9) * .09 * w + Math.cos(now * WI + s) * .05 * idle);
  b.torso.rotation.set(.06 * w, 0, Math.sin(ph) * .05 * w);
  b.torso.scale.set(1 - .03 * pulse, 1 + .04 * pulse - .12 * pf, 1 - .03 * pulse);
  a.body.position.y = (.5 + .5 * Math.sin(ph * 2 - 1.2)) * .025 * w + Math.max(0, pulse) * .008 * idle;
  QL.forEach(([n, az], i) => {
    const o = i * Math.PI * 2 / 3, sw = Math.sin(ph + o), lift = Math.max(0, Math.cos(ph + o));
    let up = -sw * .55 * w, li = lift * .45 * w + Math.sin(now * WI * 3 + s + i * 2) * .05 * idle + .3 * pf, lo = -lift * .5 * w + Math.sin(ph + o - 1.3) * .2 * w + Math.sin(now * WI * 4 + s + i) * .08 * idle - .35 * pf;
    if (st) { up = 0; li = -.2; lo = .25 + Math.sin(now * WS * 3 + s + i) * .1; }
    swingLift(b[n], up, li, az); swingLift(b[n + '2'], 0, lo, az);
  });
  for (const sx of [-1, 1]) {
    const n = sx < 0 ? 'al' : 'ar', az = Math.PI / 2 - sx * .7, ph2 = sx < 0 ? 0 : Math.PI;
    let up = Math.sin(ph + ph2) * .3 * w - .15 * w + Math.sin(now * WI * 3 + s + sx) * .12 * idle - .5 * pf, li = .1 * w + Math.sin(now * WI * 2 + s + sx * 1.3) * .14 * idle + .45 * pf, lo = Math.sin(ph + ph2 - 1.1) * .35 * w + Math.sin(now * WI * 4 + s + sx * 2) * .25 * idle - .4 * pf;
    if (m.atk > 0) { const k = Math.sin((1 - m.atk) * Math.PI), u = 1 - m.atk; up = up * (1 - k) - 1.3 * k; lo = lo * (1 - k) + (u < .5 ? .6 : -.9) * k; li *= 1 - k; }
    if (st) { up = .1; li = -.35; lo = .2 + Math.sin(now * WS * 2 + s + sx) * .15; }
    swingLift(b[n], up, li, az); swingLift(b[n + '2'], 0, lo, az);
  }
  if (m.atk > 0) { const k = Math.sin((1 - m.atk) * Math.PI); b.torso.rotation.x += .2 * k; b.puff.rotation.x += .15 * k; a.body.position.z += .06 * k; }
  if (st) { const t = now * WS * 2 + s; b.puff.rotation.set(Math.cos(t) * .28 + .1, 0, Math.sin(t) * .3); b.puff.scale.set(1.04, .9, 1.04); b.torso.rotation.z = Math.sin(now * WS * 3 + s) * .12; a.body.position.y = -.025; }
  if (m.hit > 0) { const k = m.hit * m.hit; b.puff.rotation.x -= .4 * k; b.torso.rotation.x -= .2 * k; b.puff.scale.y -= .15 * k; a.body.position.z -= .05 * k; }
}

/** Hüpfmorchel: the stalk is a spring (squashes on the ground, stretches in the air), the cone nods after it */
function hopper(a: Animal, I: AnimIn, F: FungusIn) {
  const b = a.b, m = a.m, now = I.now, s = m.seed, { w, ph } = F;
  if (I.climb) { a.body.rotation.x = -1.3; b.torso.scale.y = 1 + Math.sin(now * 20) * .15; b.al.rotation.z = 1; b.ar.rotation.z = -1; return; }
  const sp = Math.sin(ph), idle = 1 - w;
  b.torso.scale.set(1 - .12 * sp * w, 1 + .34 * sp * w + Math.sin(now * WI * 4 + s) * .04 * idle, 1 - .12 * sp * w);
  a.body.position.y = Math.max(0, sp) * .1 * w;
  b.torso.rotation.set(.18 * w, 0, Math.sin(now * WI * 2 + s) * .08 * idle);
  b.head.rotation.set(-Math.cos(ph) * .32 * w + Math.sin(now * WI * 3 + s) * .06 * idle, m.look * .6 * idle, Math.sin(now * WI + s) * .1 * idle);
  b.al.rotation.z = .5 * idle - sp * .9 * w; b.ar.rotation.z = -.5 * idle + sp * .9 * w;
  if (m.atk > 0) { const k = Math.sin((1 - m.atk) * Math.PI); b.head.rotation.x += .9 * k; b.torso.rotation.x += .3 * k; }
  if (F.stun) { b.head.rotation.set(.3 + Math.cos(now * WS * 4 + s) * .25, 0, Math.sin(now * WS * 4 + s) * .35); b.torso.scale.y = .85; }
  if (m.hit > 0) { const k = m.hit * m.hit; b.torso.rotation.x -= .5 * k; b.torso.scale.y -= .2 * k; }
}

/** Stelzstumpf: moves in surges. Over one surge (ph 0..2pi = the simulation's surge phase) the root stilts first reach
 *  forward one after another, each foot on a circle (lift outwards, swing forward, plant), then all five push back together
 *  slowly and strongly and the stump glides forward. Only the bottom moves: the trunk just rises a little on the push.
 *  Attack: rears back and slams the trunk down. */
const STUMP_ORDER = [0, 2, 4, 1, 3], qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3();
function stilts(a: Animal, I: AnimIn, F: FungusIn) {
  const b = a.b, m = a.m, now = I.now, s = m.seed, N = STUMP.legs, u = ((F.ph / (Math.PI * 2)) % 1 + 1) % 1;
  // walking weight: smoothed (surges!), in the bake (dt 0) straight from the clip
  if (I.dt > 0) m.tail += (F.w - m.tail) * Math.min(1, I.dt * 2.5); const w = I.dt > 0 ? m.tail : F.w, idle = 1 - w;
  const A = .6, push = u > .5 ? (u - .5) / .5 : 0, pe = push * push * (3 - 2 * push), pk = Math.sin(push * Math.PI);
  let rollZ = 0;
  for (let i = 0; i < N; i++) {
    const az = Math.PI / 2 + i / N * Math.PI * 2, c = Math.cos(az), sn = Math.sin(az), st = .02 + STUMP_ORDER.indexOf(i) * .075, k = clamp((u - st) / .18, 0, 1);
    let sw: number, lift = 0, fold = 0;
    if (u > .5) { sw = -A + 2 * A * pe; lift = -.06 * pk; } // all push back together
    else if (k <= 0) sw = A; else if (k >= 1) sw = -A;
    else { const e = k * k * (3 - 2 * k); sw = A - 2 * A * e; lift = Math.sin(k * Math.PI) * .42; fold = Math.sin(k * Math.PI) * .55; rollZ += Math.sin(k * Math.PI) * c * .025; }
    // idle: roots settle, now and then one lifts a little and feels the ground
    const tw = Math.max(0, Math.sin(now * WI * 2 + i * 1.9 + s)) ** 6 * .18;
    sw = sw * w + Math.sin(now * WI + i) * .03 * idle; lift = lift * w + tw * idle; fold = fold * w + tw * .8 * idle;
    if (F.stun) { sw = Math.sin(now * WS * 2 + i) * .08; lift = .28 + Math.sin(now * WS * 3 + i * 2) * .06; fold = -.15; }
    // hip: swing about x (negative = foot forward), lift outwards about the axis down x outward
    ax.set(-sn, 0, c); qa.setFromAxisAngle(new THREE.Vector3(1, 0, 0), sw); qb.setFromAxisAngle(ax, lift); b['r' + i].quaternion.multiplyQuaternions(qa, qb);
    b['r' + i + '2'].quaternion.setFromAxisAngle(ax, -fold);
  }
  // body: sinks a little while the roots reach, rises and leans into the push; the mass jiggles behind
  a.body.position.y = (.07 * pk - .03 * (1 - pe) * (u <= .5 ? Math.sin(u / .5 * Math.PI) : 0)) * w;
  b.torso.rotation.set(.06 * pk * w - .02 * Math.sin(u * Math.PI * 2) * w + Math.sin(now * WI + s) * .012 * idle, 0, rollZ * w);
  const br = Math.sin(now * WI * 3 + s);
  b.mass.scale.set(1 + .03 * br * idle + .05 * pk * w, 1 - .05 * br * idle - .08 * pk * w, 1 + .03 * br * idle + .05 * pk * w);
  b.mass.rotation.set(-.05 * pk * w, 0, -rollZ * .6 * w);
  if (m.atk > 0) { // rears back, then slams the trunk down in front of it
    const t = 1 - m.atk, back = sst(t, 0, .45), down = sst(t, .45, .68), rec = sst(t, .7, 1);
    b.torso.rotation.x += -.28 * back + .62 * down - .34 * rec; a.body.position.y += .12 * back - .2 * down + .08 * rec; a.body.position.z += .1 * down * (1 - rec);
    for (const i of [0, 1, 4]) b['r' + i].rotation.x -= .35 * back * (1 - down);
  }
  if (F.stun) { const t = now * WS * 2 + s; b.torso.rotation.set(Math.cos(t) * .09, 0, Math.sin(t) * .09); a.body.position.y = -.14; }
  if (m.hit > 0) { const k = m.hit * m.hit; b.torso.rotation.x -= .14 * k; b.mass.scale.y -= .1 * k; a.body.position.z -= .05 * k; }
}

/** Stelzstumpf death: the stilts buckle outwards, the trunk sits down on its mass, tips over a little and sinks */
function deathStump(a: Animal, t: number, T: number) {
  const b = a.b, side = a.m.seed % 2 > 1 ? 1 : -1, sag = sst(t, .1, .75), tip = sst(t, .45, 1.15);
  for (let i = 0; i < STUMP.legs; i++) {
    const az = Math.PI / 2 + i / STUMP.legs * Math.PI * 2; ax.set(-Math.sin(az), 0, Math.cos(az));
    b['r' + i].quaternion.setFromAxisAngle(ax, 1.05 * sag); b['r' + i + '2'].quaternion.setFromAxisAngle(ax, -.5 * sag + .25 * Math.sin(t * 9) * (1 - sag));
  }
  b.mass.scale.set(1 + .35 * sag, 1 - .45 * sag, 1 + .35 * sag);
  a.body.position.y = -.72 * sag; a.body.rotation.set(.12 * tip, 0, side * .3 * tip);
  a.eyes.scale.y = t > .2 ? .1 : 1;
  const sink = sst(t, 1.0, T); a.g.position.y = -sink * 2.2 * a.g.scale.x;
  return t < T;
}

/** collapse like an old puffball: a last puff up, then everything sags, the cap sinks onto the body and tips,
 *  limbs go limp; then it sinks into the ground. Returns false when done. */
export function deathFungus(a: Animal, t: number, now: number, T: number) {
  const b = a.b, side = a.m.seed % 2 > 1 ? 1 : -1;
  for (const k in b) { b[k].rotation.set(0, 0, 0); b[k].scale.set(1, 1, 1); }
  if (a.tongue) a.tongue.visible = false;
  a.body.rotation.set(0, 0, 0); a.body.position.set(0, 0, 0);
  if (a.key === 'f_stump' || a.key === 'f_boss_stump') return deathStump(a, t, T);
  const puff = Math.sin(clamp(t / .18, 0, 1) * Math.PI), sag = sst(t, .14, .7), jig = Math.max(0, 1 - t / 1) * Math.sin(now * 30 + a.m.seed) * .03;
  const sy = 1 + .18 * puff - .68 * sag, sxz = 1 - .06 * puff + .3 * sag + jig;
  b.torso.scale.set(sxz, Math.max(.2, sy), sxz); b.torso.rotation.z = side * .22 * sag;
  // children would be flattened with the body: give the cap back some height, let it slide off to one side
  const inv = 1 / Math.max(.2, sy);
  const top = b.neck ? undefined : b.head ?? b.puff; if (top) { top.scale.set(1, top === b.puff ? .55 + .45 * (1 - sag) : inv * (.6 + .4 * (1 - sag)), 1); top.rotation.set(.2 * sag, 0, side * .5 * sag); }
  if (b.neck) b.neck.rotation.x = .5 * sag; if (b.stalk) b.stalk.rotation.set(1.3 * sag, 0, side * .4 * sag); if (b.jaw) b.jaw.rotation.x = .35 * sag;
  set(b.al, 0, 0, 1.3 * sag); set(b.ar, 0, 0, -1.3 * sag); set(b.ll, -.8 * sag, 0, .3 * sag); set(b.lr, -.8 * sag, 0, -.3 * sag);
  for (const n of ['fl', 'fr', 'bl', 'br']) if (b[n] && b[n + '2']) b[n].rotation.z = (n[1] === 'l' ? 1 : -1) * .5 * sag;
  a.eyes.scale.y = t > .2 ? .1 : 1;
  const sink = sst(t, 1.0, T); a.g.position.y = -sink * (a.h + .3) * a.g.scale.x;
  return t < T;
}
