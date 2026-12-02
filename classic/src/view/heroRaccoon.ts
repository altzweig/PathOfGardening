// Waschbär im Animationsfilm-Look (02.12.2026, Vorschau /classic/waschbaer.html).
// Eigene Figur im Stil stilisierter 3D-Animationsfilme: der Körper wird wie in einer Sculpting-Software aus weichen Formen
// (Signed Distance Fields mit weichen Übergängen) modelliert und per Surface Nets in ein Mesh verwandelt. Jede Ecke bekommt
// Fellfarbe, Fell-Länge, Strichrichtung, Ambient Occlusion und Knochengewichte direkt aus denselben Formen.
// Fell = Shell-Fur (viele leicht nach außen versetzte Kopien mit Haar-Muster), Licht mit Wrap-Diffuse und Rimlight.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// ---------- SDF-Grundformen ----------
type F3 = (x: number, y: number, z: number) => number;
const enum G { BODY, BELLY, HEAD, SNOUT, NOSE, TUFT, EAR, BROW, ARM, HAND, LEG, FOOT, TAIL, CHEEK, N }
interface Prim { d: F3; k: number; g: G; b: number; sub?: boolean; c: [number, number, number]; R: number }

const smin = (a: number, b: number, k: number) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
const sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function rotM(rx = 0, ry = 0, rz = 0) { // inverse rotation (world -> local) as row-major 3x3
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).invert().elements;
  return [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
}
function ellD(c: number[], r: number[], rot?: number[]): F3 {
  const m = rot ? rotM(rot[0], rot[1], rot[2]) : null;
  return (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (m) { const a = m[0] * px + m[1] * py + m[2] * pz, b = m[3] * px + m[4] * py + m[5] * pz, cc = m[6] * px + m[7] * py + m[8] * pz; px = a; py = b; pz = cc; }
    const ax = px / r[0], ay = py / r[1], az = pz / r[2], k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / r[0], by = ay / r[1], bz = az / r[2], k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1;
  };
}
function coneD(a: number[], b: number[], r1: number, r2: number): F3 { // iq sdRoundCone
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2], l2 = bax * bax + bay * bay + baz * baz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  return (x, y, z) => {
    const pax = x - a[0], pay = y - a[1], paz = z - a[2], yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
    const qx = pax * l2 - bax * yy, qy = pay * l2 - bay * yy, qz = paz * l2 - baz * yy, x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  };
}
const segT = (p: number[], a: number[], b: number[]) => { // projection parameter + distance to a segment
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], t = clamp(((p[0] - a[0]) * bx + (p[1] - a[1]) * by + (p[2] - a[2]) * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  const dx = p[0] - a[0] - bx * t, dy = p[1] - a[1] - by * t, dz = p[2] - a[2] - bz * t; return [t, Math.sqrt(dx * dx + dy * dy + dz * dz)];
};

// ---------- Skelett ----------
export const BONES: { n: string; p: [number, number, number]; parent: number }[] = [
  { n: 'root', p: [0, 0, 0], parent: -1 },          // 0
  { n: 'hips', p: [0, .34, 0], parent: 0 },         // 1
  { n: 'spine', p: [0, .48, .01], parent: 1 },      // 2
  { n: 'chest', p: [0, .62, .02], parent: 2 },      // 3
  { n: 'neck', p: [0, .73, .03], parent: 3 },       // 4
  { n: 'head', p: [0, .83, .05], parent: 4 },       // 5
  { n: 'earL', p: [.115, .975, 0], parent: 5 },     // 6
  { n: 'earR', p: [-.115, .975, 0], parent: 5 },    // 7
  { n: 'armL', p: [.165, .655, 0], parent: 3 },     // 8  (Stab-Arm, Figur-links = +x)
  { n: 'foreL', p: [.29, .525, .03], parent: 8 },   // 9
  { n: 'handL', p: [.355, .625, .12], parent: 9 },  // 10
  { n: 'armR', p: [-.165, .655, 0], parent: 3 },    // 11 (Taschen-Arm)
  { n: 'foreR', p: [-.245, .5, -.01], parent: 11 }, // 12
  { n: 'handR', p: [-.255, .4, .07], parent: 12 },  // 13
  { n: 'tail0', p: [0, .27, -.17], parent: 1 },     // 14
  { n: 'tail1', p: [.02, .15, -.31], parent: 14 }, // 15
  { n: 'tail2', p: [.15, .1, -.39], parent: 15 },  // 16
  { n: 'tail3', p: [.3, .13, -.36], parent: 16 },  // 17
];
const NB = BONES.length;
const TAIL: number[][] = [[0, .3, -.15], [.01, .17, -.3], [.13, .1, -.39], [.28, .11, -.38], [.38, .19, -.29], [.42, .31, -.2]];
const TAIL_R = [.065, .085, .092, .088, .072, .03];
export const EYE: [number, number, number] = [.071, .872, .158];
export const EYE_R = .041;
const NOSE_P = [0, .81, .302];

// ---------- Figur aus weichen Formen ----------
const prims: Prim[] = [];
function add(d: F3, k: number, g: G, b: number, c: number[], R: number, sub = false) { prims.push({ d, k, g, b, sub, c: c as any, R }); }
const E = (c: number[], r: number[], k: number, g: G, b: number, rot?: number[]) => add(ellD(c, r, rot), k, g, b, c, Math.max(...r));
const C = (a: number[], bb: number[], r1: number, r2: number, k: number, g: G, b: number) =>
  add(coneD(a, bb, r1, r2), k, g, b, [(a[0] + bb[0]) / 2, (a[1] + bb[1]) / 2, (a[2] + bb[2]) / 2], Math.hypot(bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]) / 2 + Math.max(r1, r2));
const both = (f: (s: number) => void) => { f(1); f(-1); };

// Rumpf (Birnenform, kräftige Brust)
E([0, .34, -.02], [.205, .195, .18], 0, G.BODY, 1);
E([0, .46, .03], [.215, .235, .19], .06, G.BELLY, 2);
E([0, .615, .03], [.178, .16, .152], .07, G.BELLY, 3);
E([0, .655, -.035], [.19, .12, .13], .06, G.BODY, 3);
C([0, .66, .02], [0, .78, .055], .1, .095, .06, G.BODY, 4);
// Kopf
E([0, .862, .035], [.165, .148, .148], .05, G.HEAD, 5);
both(s => E([s * .1, .812, .07], [.1, .085, .1], .05, G.CHEEK, 5));
both(s => { C([s * .14, .8, .04], [s * .275, .728, -.005], .055, .007, .035, G.TUFT, 5); C([s * .12, .765, .055], [s * .225, .688, .02], .04, .006, .03, G.TUFT, 5); C([s * .16, .86, -.0], [s * .245, .835, -.06], .04, .006, .03, G.TUFT, 5); });
C([0, .835, .12], [0, .8, .258], .08, .042, .04, G.SNOUT, 5);
both(s => E([s * .03, .788, .222], [.04, .03, .045], .02, G.SNOUT, 5));
E([0, .762, .16], [.064, .036, .062], .03, G.SNOUT, 5);
E(NOSE_P, [.04, .028, .03], .014, G.NOSE, 5);
both(s => E([s * .074, .918, .135], [.068, .028, .05], .03, G.BROW, 5, [0, 0, s * .38]));
// Ohren (abgeflachte, abgerundete Dreiecke)
both(s => {
  const cone = coneD([s * .11, .965, 0], [s * .17, 1.095, -.025], .062, .016);
  const sl = (x: number, y: number, z: number) => smax(cone(x, y, z), Math.abs(z + .005 + (y - .96) * .15) - .026, .012);
  add(sl, .03, G.EAR, s > 0 ? 6 : 7, [s * .14, 1.03, -.01], .1);
});
// Arme
C([.165, .655, 0], [.29, .525, .03], .064, .052, .05, G.ARM, 8);
C([.29, .525, .03], [.355, .625, .12], .052, .043, .025, G.ARM, 9);
E([.37, .645, .142], [.046, .052, .045], .025, G.HAND, 10);
for (let i = 0; i < 3; i++) E([.372 + (i - 1) * .004, .625 + i * .021, .182], [.022, .012, .016], .012, G.HAND, 10);
E([.395, .672, .13], [.018, .014, .03], .012, G.HAND, 10, [0, .6, 0]);
C([-.165, .655, 0], [-.245, .5, -.01], .064, .052, .05, G.ARM, 11);
C([-.245, .5, -.01], [-.255, .4, .07], .052, .044, .025, G.ARM, 12);
E([-.26, .37, .095], [.046, .05, .042], .025, G.HAND, 13, [-.5, 0, 0]);
for (let i = 0; i < 4; i++) C([-.278 + i * .013, .36, .115], [-.282 + i * .016, .33, .135], .011, .01, .01, G.HAND, 13);
// Beine
both(s => {
  E([s * .12, .2, .035], [.098, .12, .11], .05, G.LEG, 1);
  C([s * .12, .16, .03], [s * .128, .055, .005], .066, .046, .04, G.LEG, 0);
  E([s * .135, .033, .075], [.058, .034, .105], .03, G.FOOT, 0, [0, s * .25, 0]);
  for (let i = 0; i < 4; i++) { const a = s * .25 + (i - 1.5) * .3; E([s * .135 + Math.sin(a) * .1, .022, .075 + Math.cos(a) * .1], [.018, .018, .022], .012, G.FOOT, 0); }
});
// Schwanz (dick, buschig)
for (let i = 0; i < TAIL.length - 1; i++) C(TAIL[i], TAIL[i + 1], TAIL_R[i], TAIL_R[i + 1], i === 0 ? .06 : .03, G.TAIL, 14 + Math.min(3, i));
// Ausschnitte: Augenhöhlen, Ohrmuscheln, Mundwinkel
both(s => add(ellD([s * EYE[0], EYE[1], EYE[2] + .01], [.048, .046, .046]), .016, G.HEAD, 5, [s * EYE[0], EYE[1], EYE[2]], .05, true));
both(s => add(ellD([s * .14, 1.025, .028], [.03, .05, .02], [0, 0, -s * .3]), .01, G.EAR, s > 0 ? 6 : 7, [s * .14, 1.025, .03], .05, true));
both(s => add(coneD([0, .776, .246], [s * .055, .772, .19], .006, .004), .008, G.SNOUT, 5, [s * .03, .775, .22], .05, true));

export function sdf(x: number, y: number, z: number) {
  let d = 1e9;
  for (const p of prims) {
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2], lb = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.R;
    if (p.sub) { if (lb > p.k) continue; d = smax(d, -p.d(x, y, z), p.k); continue; }
    if (lb > d + p.k) continue;
    d = smin(d, p.d(x, y, z), p.k);
  }
  return d;
}
function info(x: number, y: number, z: number, gd: Float64Array, bd: Float64Array) {
  gd.fill(1e9); bd.fill(1e9);
  for (const p of prims) { if (p.sub) continue; const v = p.d(x, y, z); if (v < gd[p.g]) gd[p.g] = v; if (v < bd[p.b]) bd[p.b] = v; }
}
const grad = (x: number, y: number, z: number, e = .0015) => { // Tetraeder-Gradient
  const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e);
  const gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.hypot(gx, gy, gz) || 1; return [gx / l, gy / l, gz / l];
};
export function project(p: number[], off = 0) { for (let i = 0; i < 3; i++) { const d = sdf(p[0], p[1], p[2]) - off, n = grad(p[0], p[1], p[2]); p[0] -= n[0] * d; p[1] -= n[1] * d; p[2] -= n[2] * d; } return p; }
export const normalAt = (p: number[]) => grad(p[0], p[1], p[2]);

/** Knochengewichte (max. 4) an einem Punkt */
const _gd = new Float64Array(G.N), _bd = new Float64Array(NB);
export function weightsAt(x: number, y: number, z: number) {
  info(x, y, z, _gd, _bd);
  let m = 1e9; for (let b = 0; b < NB; b++) m = Math.min(m, _bd[b]);
  const w = Array.from(_bd, (d, b) => [b, d >= 1e8 ? 0 : Math.exp(-(d - m) / .018)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const s = w.reduce((a, v) => a + v[1], 0); return w.map(v => [v[0], v[1] / s]);
}

// ---------- Fellfarben ----------
const lin = (hex: number) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const COL = {
  fur: lin(0x776d63), back: lin(0x564e47), cream: lin(0xd2c4ab), white: lin(0xeee8de), mask: lin(0x1c1817), stripe: lin(0x3b342f),
  dark: lin(0x2b2523), nose: lin(0x141010), earBack: lin(0x4c443d), ring: lin(0x262120), tailLight: lin(0x9b9082), head: lin(0x7c7268), tip: lin(0x9a9088),
};
const mix3 = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ellN = (p: number[], c: number[], r: number[]) => Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]);
const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x: number, y: number, z: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t, h = (a: number, b: number, c: number) => hash(ix + a, iy + b, iz + c);
  return l(l(l(h(0, 0, 0), h(1, 0, 0), ux), l(h(0, 1, 0), h(1, 1, 0), ux), uy), l(l(h(0, 0, 1), h(1, 0, 1), ux), l(h(0, 1, 1), h(1, 1, 1), ux), uy), uz);
}
function tailParam(p: number[]) {
  let best = 1e9, s = 0, acc = 0; const L: number[] = []; let tot = 0;
  for (let i = 0; i < TAIL.length - 1; i++) { const l = Math.hypot(TAIL[i + 1][0] - TAIL[i][0], TAIL[i + 1][1] - TAIL[i][1], TAIL[i + 1][2] - TAIL[i][2]); L.push(l); tot += l; }
  for (let i = 0; i < TAIL.length - 1; i++) { const [t, d] = segT(p, TAIL[i], TAIL[i + 1]); if (d < best) { best = d; s = (acc + t * L[i]) / tot; } acc += L[i]; }
  return s;
}
const tailTangent = (s: number) => { const i = Math.min(TAIL.length - 2, Math.floor(s * (TAIL.length - 1))); const a = TAIL[i], b = TAIL[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; };

/** Farbe, Fell-Länge und Strich-Richtung einer Gruppe an Punkt p mit Normale n */
function groupLook(g: G, p: number[], n: number[]): [number[], number, number[]] {
  const [x, y, z] = p, sx = Math.sign(x) || 1, ax = Math.abs(x);
  const down = [0, -1, -.25];
  const fromNose = [x - NOSE_P[0], y - NOSE_P[1] + .05, z - NOSE_P[2] - .05];
  const nz = .8 + .4 * vnoise(x * 18, y * 18, z * 18);
  const bodyCol = () => {
    let c = mix3(COL.fur, COL.back, sst(.02, -.16, z) * .8);
    c = c.map(v => v * nz);
    const cream = Math.max(sst(1.02, .82, ellN(p, [0, .5, .16], [.16, .3, .19])), sst(1.02, .8, ellN(p, [0, .7, .15], [.115, .12, .12])));
    return mix3(c, COL.cream, cream * sst(-.02, .08, z));
  };
  const faceCol = (base: number[]) => {
    let c = base;
    const w1 = sst(1.05, .85, ellN([ax, y, z], [.075, .925, .15], [.075, .04, .07]));
    const w2 = sst(1.05, .85, ellN([ax, y, z], [.095, .775, .12], [.1, .05, .09]));
    const w3 = sst(1.05, .85, ellN([ax, y, z], [0, .8, .2], [.07, .055, .1]));
    c = mix3(c, COL.white, Math.max(w1, w2, w3));
    const md = Math.min(ellN([ax, y, z], [.08, .866, .155], [.082, .05, .09]) - 1, coneD([.11, .855, .14], [.175, .805, .085], .05, .034)(ax, y, z) / .04);
    c = mix3(c, COL.mask, sst(.12, -.05, md) * sst(.008, .03, ax));
    const st = segT(p, [0, .83, .27], [0, 1.0, .07]); c = mix3(c, COL.stripe, sst(.026, .016, st[1]) * sst(.0, .06, st[0]) * .9);
    return c;
  };
  switch (g) {
    case G.BODY: case G.BELLY: return [bodyCol(), g === G.BELLY ? .028 : .024, down];
    case G.LEG: return [mix3(bodyCol(), COL.dark, sst(.1, .03, y)), .022, [0, -1, .1]];
    case G.FOOT: return [COL.dark, .005, [0, 0, 1]];
    case G.HEAD: return [faceCol(COL.head.map(v => v * nz)), .015, fromNose];
    case G.CHEEK: return [faceCol(COL.head), .022, fromNose];
    case G.BROW: return [faceCol(COL.white), .016, [sx * .6, .4, -.3]];
    case G.SNOUT: {
      let c = faceCol(COL.white);
      const m1 = segT(p, [0, .79, .27], [0, .772, .245])[1], m2 = segT([ax, y, z], [0, .773, .245], [.055, .771, .19])[1];
      c = mix3(c, COL.mask, sst(.008, .003, Math.min(m1, m2)));
      return [c, Math.min(m1, m2) < .012 ? 0 : .007, fromNose];
    }
    case G.NOSE: return [COL.nose, 0, [0, 1, 0]];
    case G.TUFT: { const t = clamp((ax - .13) / .14, 0, 1); return [mix3(COL.white, COL.tip, sst(.4, 1, t)), .03, [sx * .85, -.45, -.2]]; }
    case G.EAR: {
      const front = n[2] > .15;
      const hol = ellN([ax, y, z], [.14, 1.025, .028], [.034, .055, .04]);
      return [front ? (hol < 1 ? COL.dark : COL.white) : COL.earBack, front && hol < 1 ? .006 : .011, [sx * .2, 1, -.2]];
    }
    case G.ARM: { const hand = x > 0 ? [.37, .645, .14] : [-.26, .37, .095]; const dh = Math.hypot(x - hand[0], y - hand[1], z - hand[2]); return [mix3(bodyCol(), COL.dark, sst(.13, .06, dh)), .02, [x > 0 ? .5 : -.1, -1, x > 0 ? .5 : .2]]; }
    case G.HAND: return [COL.dark, .004, [0, -1, 0]];
    case G.TAIL: {
      const s = tailParam(p), r = Math.sin((s * 6.2 - .15) * Math.PI * 2), band = sst(-.25, .25, r);
      return [s > .9 ? COL.ring : mix3(COL.tailLight.map(v => v * nz), COL.ring, s < .06 ? 0 : band), .045, tailTangent(s)];
    }
  }
  return [COL.fur, .02, down];
}

// ---------- Surface Nets ----------
interface Built { pos: Float32Array; nor: Float32Array; col: Float32Array; fur: Float32Array; comb: Float32Array; ao: Float32Array; si: Uint16Array; sw: Float32Array; idx: Uint32Array }
function surfaceNets(h: number): { P: number[][]; Q: number[] } {
  const x0 = -.36, y0 = -.02, z0 = -.51, nx = Math.ceil((.53 - x0) / h) + 1, ny = Math.ceil((1.15 - y0) / h) + 1, nz = Math.ceil((.35 - z0) / h) + 1;
  const F = new Float32Array(nx * ny * nz).fill(NaN), I = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const S = 4, cs = S * h;
  for (let ck = 0; ck * S < nz - 1; ck++) for (let cj = 0; cj * S < ny - 1; cj++) for (let ci = 0; ci * S < nx - 1; ci++) {
    const d = sdf(x0 + (ci + .5) * cs, y0 + (cj + .5) * cs, z0 + (ck + .5) * cs);
    if (Math.abs(d) > cs * 1.4) continue;
    for (let k = ck * S; k <= Math.min(nz - 1, ck * S + S); k++) for (let j = cj * S; j <= Math.min(ny - 1, cj * S + S); j++) for (let i = ci * S; i <= Math.min(nx - 1, ci * S + S); i++) {
      const id = I(i, j, k); if (F[id] === F[id]) continue; F[id] = sdf(x0 + i * h, y0 + j * h, z0 + k * h);
    }
  }
  const V = new Int32Array(nx * ny * nz).fill(-1), P: number[][] = [], Q: number[] = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0, ok = true;
    for (let c = 0; c < 8; c++) { const v = F[I(i + corner[c][0], j + corner[c][1], k + corner[c][2])]; if (v !== v) { ok = false; break; } cv[c] = v; if (v < 0) neg++; }
    if (!ok || neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue; const t = cv[a] / (cv[a] - cv[b]);
      sx += corner[a][0] + (corner[b][0] - corner[a][0]) * t; sy += corner[a][1] + (corner[b][1] - corner[a][1]) * t; sz += corner[a][2] + (corner[b][2] - corner[a][2]) * t; n++;
    }
    V[I(i, j, k)] = P.length; P.push([x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h]);
  }
  // Quads um jede Kante mit Vorzeichenwechsel
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[I(i, j, k)]; if (a !== a) continue;
    const tri = (b: number, c0: number, c1: number, c2: number, c3: number) => {
      if (b !== b || (a < 0) === (b < 0)) return; const q = [V[c0], V[c1], V[c2], V[c3]]; if (q.some(v => v < 0)) return;
      if (a < 0) Q.push(q[0], q[1], q[2], q[3]); else Q.push(q[0], q[3], q[2], q[1]);
    };
    tri(F[I(i + 1, j, k)], I(i, j - 1, k - 1), I(i, j, k - 1), I(i, j, k), I(i, j - 1, k));
    tri(F[I(i, j + 1, k)], I(i - 1, j, k - 1), I(i - 1, j, k), I(i, j, k), I(i, j, k - 1));
    tri(F[I(i, j, k + 1)], I(i - 1, j - 1, k), I(i, j - 1, k), I(i, j, k), I(i - 1, j, k));
  }
  return { P, Q };
}

function build(h: number): Built {
  const { P, Q } = surfaceNets(h);
  const nv = P.length, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), fur = new Float32Array(nv), comb = new Float32Array(nv * 3), ao = new Float32Array(nv);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), gd = new Float64Array(G.N), bd = new Float64Array(NB), gw = new Float64Array(G.N);
  for (let v = 0; v < nv; v++) {
    const p = P[v]; { const d = sdf(p[0], p[1], p[2]), n = grad(p[0], p[1], p[2]); p[0] -= n[0] * d; p[1] -= n[1] * d; p[2] -= n[2] * d; }
    const n = grad(p[0], p[1], p[2]);
    pos.set(p, v * 3); nor.set(n, v * 3);
    // AO aus dem Distanzfeld
    let occ = 0; for (let s = 1; s <= 5; s++) { const dd = s * .022; occ += (dd - sdf(p[0] + n[0] * dd, p[1] + n[1] * dd, p[2] + n[2] * dd)) / Math.pow(1.7, s); }
    ao[v] = clamp(1 - occ * 4.2, .25, 1);
    info(p[0], p[1], p[2], gd, bd);
    let m = 1e9; for (let g = 0; g < G.N; g++) m = Math.min(m, gd[g]);
    let ws = 0; for (let g = 0; g < G.N; g++) { gw[g] = gd[g] > 1e8 ? 0 : Math.exp(-(gd[g] - m) / .006); ws += gw[g]; }
    let c = [0, 0, 0], f = 0, cb = [0, 0, 0];
    for (let g = 0; g < G.N; g++) {
      const w = gw[g] / ws; if (w < .01) continue; const [gc, gf, gcomb] = groupLook(g, p, n); const l = Math.hypot(gcomb[0], gcomb[1], gcomb[2]) || 1;
      for (let i = 0; i < 3; i++) { c[i] += gc[i] * w; cb[i] += gcomb[i] / l * w; } f += gf * w;
    }
    // kurzes Fell an den Augen
    const de = Math.hypot(Math.abs(p[0]) - EYE[0], p[1] - EYE[1], p[2] - EYE[2]); f *= sst(.045, .075, de) * .8 + .2 * sst(.045, .05, de);
    const dot = cb[0] * n[0] + cb[1] * n[1] + cb[2] * n[2]; cb = [cb[0] - n[0] * dot, cb[1] - n[1] * dot, cb[2] - n[2] * dot]; const cl = Math.hypot(cb[0], cb[1], cb[2]) || 1;
    col.set(c, v * 3); fur[v] = f; comb.set([cb[0] / cl, cb[1] / cl, cb[2] / cl], v * 3);
    let mb = 1e9; for (let b = 0; b < NB; b++) mb = Math.min(mb, bd[b]);
    const w = Array.from(bd, (d, b) => [b, d >= 1e8 ? 0 : Math.exp(-(d - mb) / .018)]).sort((a, b) => b[1] - a[1]).slice(0, 4), s = w.reduce((a, q) => a + q[1], 0);
    for (let i = 0; i < 4; i++) { si[v * 4 + i] = w[i][0]; sw[v * 4 + i] = w[i][1] / s; }
  }
  // Quads -> Dreiecke (kürzere Diagonale)
  const idx = new Uint32Array(Q.length / 4 * 6);
  for (let q = 0, o = 0; q < Q.length; q += 4) {
    const [a, b, c, d] = [Q[q], Q[q + 1], Q[q + 2], Q[q + 3]];
    const dac = Math.hypot(P[a][0] - P[c][0], P[a][1] - P[c][1], P[a][2] - P[c][2]), dbd = Math.hypot(P[b][0] - P[d][0], P[b][1] - P[d][1], P[b][2] - P[d][2]);
    if (dac < dbd) idx.set([a, b, c, a, c, d], o); else idx.set([a, b, d, b, c, d], o); o += 6;
  }
  return { pos, nor, col, fur, comb, ao, si, sw, idx };
}

// ---------- Fell-Material (Shell-Fur + Wrap-Diffuse + Rimlight) ----------
const LIGHT_WRAP = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\n\tvec3 irradiance = dotNL * directLight.color;',
  `float nl = dot( geometryNormal, directLight.direction );
	float dotNL = saturate( nl );
	float wrapNL = saturate( ( nl + uWrap ) / ( 1.0 + uWrap ) );
	vec3 irradiance = wrapNL * directLight.color + directLight.color * uScatter * smoothstep( -0.35, 0.15, nl ) * smoothstep( 0.6, 0.0, nl ) * vec3( 1.0, .45, .28 );`);

export interface FurUniforms { uH: { value: number }; uDensity: { value: number }; uTime: { value: number } }
export const furShared = { uWrap: { value: .45 }, uScatter: { value: .22 }, uRim: { value: new THREE.Color(1.0, .86, .7).multiplyScalar(.9) }, uRim2: { value: new THREE.Color(.55, .65, 1.0).multiplyScalar(.45) }, uDensity: { value: 290 }, uFurOn: { value: 1 } };

function furMaterial(h: number) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .82, metalness: 0, sheen: .3, sheenRoughness: .6, sheenColor: new THREE.Color(0xd8c4a8), envMapIntensity: .8 });
  if (h > 0) { m.alphaToCoverage = true; }
  m.userData.h = { value: h };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, furShared, { uH: m.userData.h });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aFur; attribute vec3 aComb; attribute float aAO;
uniform float uH; varying vec3 vRest; varying vec3 vRestN; varying float vFur; varying float vAO;`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vRest = position; vRestN = normal; vFur = aFur; vAO = aAO;
#ifdef USE_SKINNING
vec3 cbS = ( skinMatrix * vec4( aComb, 0.0 ) ).xyz;
#else
vec3 cbS = aComb;
#endif
float fl = aFur * uH;
transformed += normalize( objectNormal ) * fl * 0.85 + cbS * ( aFur * uH * uH * 0.75 ) + vec3( 0.0, -1.0, 0.0 ) * aFur * uH * uH * 0.12;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uH; uniform float uDensity; uniform float uWrap; uniform float uScatter; uniform vec3 uRim; uniform vec3 uRim2; uniform float uFurOn;
varying vec3 vRest; varying vec3 vRestN; varying float vFur; varying float vAO;
float hash13( vec3 p3 ) { p3 = fract( p3 * .1031 ); p3 += dot( p3, p3.zyx + 31.32 ); return fract( ( p3.x + p3.y ) * p3.z ); }`)
      .replace('#include <lights_physical_pars_fragment>', LIGHT_WRAP)
      .replace('#include <color_fragment>', `#include <color_fragment>
float furA = 1.0;
vec3 sq = vRest * uDensity; vec3 cell = floor( sq ); float rnd = hash13( cell );
${h > 0 ? `
if ( vFur < 0.0015 || uFurOn < 0.5 ) discard;
vec3 lc = fract( sq ) - 0.5; vec3 rn = normalize( vRestN ); lc -= rn * dot( lc, rn );
float len = 0.5 + 0.5 * rnd; float hh = uH / len; if ( hh > 1.0 ) discard;
float rad = 0.52 * ( 1.0 - hh * hh * 0.85 ) * ( 0.75 + 0.5 * hash13( cell + 17.0 ) );
float dd = length( lc ); float fw = fwidth( dd ) + 1e-4;
furA = 1.0 - smoothstep( rad - fw, rad + fw, dd ); if ( furA < 0.02 ) discard;` : ''}
float furK = smoothstep( 0.0, 0.012, vFur ) * uFurOn;
float rootDark = mix( 1.0, mix( 0.42, 1.08, pow( uH, 0.75 ) ) * ( 0.86 + 0.28 * rnd ), furK );
diffuseColor.rgb *= rootDark * mix( vAO, 1.0, uH * 0.55 );`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix( 0.32, roughnessFactor, smoothstep( 0.0, 0.004, vFur ) );`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ float ndv = saturate( dot( normal, normalize( vViewPosition ) ) ); float rimF = pow( 1.0 - ndv, 2.6 ) * mix( 0.35, 1.0, uH ) * vAO;
  vec3 rd = normalize( vec3( -0.75, 0.55, -0.1 ) ); vec3 rd2 = normalize( vec3( 0.85, 0.25, -0.1 ) );
  reflectedLight.directDiffuse += diffuseColor.rgb * 1.6 * rimF * ( uRim * saturate( dot( normal, rd ) + 0.15 ) + uRim2 * saturate( dot( normal, rd2 ) + 0.1 ) ); }`)
      .replace('#include <opaque_fragment>', `gl_FragColor = vec4( outgoingLight, ${h > 0 ? 'furA' : '1.0'} );`);
  };
  m.customProgramCacheKey = () => 'fur' + (h > 0 ? 's' : 'b');
  return m;
}

// ---------- Zubehör: Tasche, Riemen, Stab, Augen ----------
function ribbon(pts: THREE.Vector3[], nrm: THREE.Vector3[], w: number, t: number) {
  const P: number[] = [], I: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const tg = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize(), n = nrm[i], b = tg.clone().cross(n).normalize();
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) P.push(...pts[i].clone().addScaledVector(b, u * w / 2).addScaledVector(n, v * t).toArray());
  }
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < 4; s++) { const a = i * 4 + s, b = i * 4 + (s + 1) % 4, c = a + 4, d = b + 4; I.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function skinGeo(g: THREE.BufferGeometry, fixed?: number) {
  const p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const w = fixed !== undefined ? [[fixed, 1]] : weightsAt(p.getX(i), p.getY(i), p.getZ(i));
    w.forEach((q, k) => { si[i * 4 + k] = q[0]; sw[i * 4 + k] = q[1]; });
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); return g;
}
function woodTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 512; const x = c.getContext('2d')!;
  x.fillStyle = '#7a5434'; x.fillRect(0, 0, 64, 512);
  for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${Math.random() < .5 ? '40,24,12' : '170,130,90'},${.15 + Math.random() * .25})`; x.lineWidth = 1 + Math.random() * 2; const xx = Math.random() * 64; x.beginPath(); x.moveTo(xx, 0); x.bezierCurveTo(xx + 6, 170, xx - 6, 340, xx + Math.random() * 8 - 4, 512); x.stroke(); }
  for (let i = 0; i < 6; i++) { const y = Math.random() * 512, xx = Math.random() * 64; x.fillStyle = 'rgba(40,22,10,.6)'; x.beginPath(); x.ellipse(xx, y, 4, 7, 0, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function canvasTex() { // Taschenstoff: grober Canvas
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
  x.fillStyle = '#6f7046'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 3) { x.fillStyle = `rgba(0,0,0,${.05 + Math.random() * .06})`; x.fillRect(i, 0, 1, 256); x.fillStyle = `rgba(255,255,220,${.03 + Math.random() * .04})`; x.fillRect(0, i, 256, 1); }
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(40,30,10,${Math.random() * .08})`; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, 8 + Math.random() * 30, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function irisTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d')!;
  const v = (t: number) => 256 * (1 - t); // v=1 vorne (Pol)
  const gr = x.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#060504'); gr.addColorStop(.1, '#060504'); gr.addColorStop(.115, '#3b2a12'); gr.addColorStop(.13, '#a37a2c'); gr.addColorStop(.2, '#c9a54c');
  gr.addColorStop(.25, '#8c7a3c'); gr.addColorStop(.27, '#2a2214'); gr.addColorStop(.3, '#d8d0c0'); gr.addColorStop(.6, '#efe9dc'); gr.addColorStop(1, '#c9bba6');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 70; i++) { const u = Math.random() * 128; x.strokeStyle = `rgba(${Math.random() < .5 ? '255,220,140' : '60,40,10'},${.25 + Math.random() * .3})`; x.lineWidth = 1; x.beginPath(); x.moveTo(u, 256 - v(.915)); x.lineTo(u + Math.random() * 4 - 2, 256 - v(.745)); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export interface HeroRaccoon {
  root: THREE.Group; bones: THREE.Bone[]; shells: THREE.SkinnedMesh[]; base: THREE.SkinnedMesh;
  lids: { upper: THREE.Object3D[]; lower: THREE.Object3D[] }; eyes: THREE.Object3D[]; staff: THREE.Object3D; bag: THREE.Object3D; tris: number; buildMs: number;
  setShells(n: number): void; update(t: number, dt: number): void;
}

export function makeHeroRaccoon(opts: { cell?: number; shells?: number } = {}): HeroRaccoon {
  const t0 = performance.now();
  const B = build(opts.cell ?? .0055);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(B.pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(B.nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(B.col, 3)); geo.setAttribute('aFur', new THREE.BufferAttribute(B.fur, 1));
  geo.setAttribute('aComb', new THREE.BufferAttribute(B.comb, 3)); geo.setAttribute('aAO', new THREE.BufferAttribute(B.ao, 1));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(B.si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(B.sw, 4));
  geo.setIndex(new THREE.BufferAttribute(B.idx, 1)); geo.computeBoundingSphere();

  const root = new THREE.Group();
  const bones = BONES.map(b => { const o = new THREE.Bone(); o.name = b.n; return o; });
  BONES.forEach((b, i) => { const pp = b.parent >= 0 ? BONES[b.parent].p : [0, 0, 0]; bones[i].position.set(b.p[0] - pp[0], b.p[1] - pp[1], b.p[2] - pp[2]); if (b.parent >= 0) bones[b.parent].add(bones[i]); });
  root.add(bones[0]); root.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(bones);
  const base = new THREE.SkinnedMesh(geo, furMaterial(0)); base.bind(skel); base.castShadow = true; base.receiveShadow = true; base.frustumCulled = false; root.add(base);
  const shells: THREE.SkinnedMesh[] = [];
  const setShells = (n: number) => {
    for (const s of shells) { root.remove(s); (s.material as THREE.Material).dispose(); } shells.length = 0;
    for (let i = 1; i <= n; i++) { const s = new THREE.SkinnedMesh(geo, furMaterial(i / n)); s.bind(skel); s.receiveShadow = true; s.frustumCulled = false; s.renderOrder = i; root.add(s); shells.push(s); }
  };
  setShells(opts.shells ?? 20);
  const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);

  // Augen + Lider (am Kopfknochen)
  const head = bones[5], headW = v3(BONES[5].p);
  const eyeMat = new THREE.MeshPhysicalMaterial({ map: irisTex(), roughness: .12, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.4 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x1e1a18, roughness: .75 });
  const eyes: THREE.Object3D[] = [], upper: THREE.Object3D[] = [], lower: THREE.Object3D[] = [];
  for (const s of [1, -1]) {
    const piv = new THREE.Group(); piv.position.copy(v3([s * EYE[0], EYE[1], EYE[2]]).sub(headW)); head.add(piv);
    const eg = new THREE.SphereGeometry(EYE_R, 40, 24); eg.rotateX(Math.PI / 2);
    const eye = new THREE.Mesh(eg, eyeMat); eye.rotation.set(.08, s * .2, 0); piv.add(eye); eyes.push(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(.0055, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); glint.position.set(-.011, .013, EYE_R * .97); eye.add(glint);
    const ug = new THREE.SphereGeometry(EYE_R * 1.1, 36, 12, 0, Math.PI * 2, 0, 1.45);
    const up = new THREE.Mesh(ug, lidMat); up.userData.s = s; piv.add(up); upper.push(up);
    const lg = new THREE.SphereGeometry(EYE_R * 1.08, 36, 10, 0, Math.PI * 2, 0, 1.0); lg.rotateX(Math.PI);
    const lo = new THREE.Mesh(lg, lidMat); lo.rotation.x = -.1; piv.add(lo); lower.push(lo);
  }

  // Tasche (Hüfte rechts) mit Klappe, Schnalle und kleinem Pilz-Knopf
  const hips = bones[1], hipsW = v3(BONES[1].p);
  const bag = new THREE.Group(); bag.position.copy(v3([-.29, .29, .08]).sub(hipsW)); bag.rotation.set(.05, -.75, .08); hips.add(bag);
  const cloth = new THREE.MeshStandardMaterial({ map: canvasTex(), roughness: .95 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: .6 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc49a4a, roughness: .35, metalness: 1 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(.21, .17, .08, 4, .032), cloth); body.castShadow = true; bag.add(body);
  const flapG = new RoundedBoxGeometry(.215, .11, .012, 3, .005); flapG.translate(0, -.055, 0);
  const flap = new THREE.Mesh(flapG, leather); flap.position.set(0, .085, .043); flap.rotation.x = .08; flap.castShadow = true; bag.add(flap);
  const tab = new THREE.Mesh(new RoundedBoxGeometry(.03, .05, .008, 2, .004), leather); tab.position.set(0, -.03, .053); bag.add(tab);
  const buckle = new THREE.Mesh(new THREE.TorusGeometry(.012, .003, 6, 16), brass); buckle.position.set(0, -.05, .059); bag.add(buckle);
  const patch = new THREE.Mesh(new RoundedBoxGeometry(.05, .04, .004, 2, .002), new THREE.MeshStandardMaterial({ color: 0x8b5d3b, roughness: .9 })); patch.position.set(.06, -.05, .042); patch.rotation.z = .2; bag.add(patch);
  const capM = new THREE.MeshStandardMaterial({ color: 0xc86aff, emissive: 0x7a2fc0, emissiveIntensity: .6, roughness: .5 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(.011, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), capM); cap.position.set(-.065, -.03, .006); cap.rotation.x = 1.45; flap.add(cap);
  root.updateMatrixWorld(true);

  // Riemen: über die Brust zur linken Schulter, hinten zurück
  const bagTop = new THREE.Vector3(); body.localToWorld(bagTop.set(.085, .085, 0));
  const bagBack = new THREE.Vector3(); body.localToWorld(bagBack.set(-.085, .085, 0));
  const ctrl = [bagTop.toArray(), [-.2, .48, .14], [-.1, .56, .17], [.03, .65, .16], [.12, .72, .08], [.15, .74, -.03], [.1, .68, -.15], [-.02, .58, -.19], [-.14, .47, -.18], [-.22, .4, -.1], bagBack.toArray()];
  const curve = new THREE.CatmullRomCurve3(ctrl.map(v3)), sp = curve.getPoints(90), sn: THREE.Vector3[] = [];
  sp.forEach((p, i) => { if (i < 3 || i > sp.length - 4) { sn.push(new THREE.Vector3(0, 0, 1)); return; } const a = project(p.toArray(), .021); p.set(a[0], a[1], a[2]); sn.push(v3(normalAt(a))); });
  for (let i = 0; i < 3; i++) { sn[i].copy(sn[3]); sn[sn.length - 1 - i].copy(sn[sn.length - 4]); }
  const strap = new THREE.SkinnedMesh(skinGeo(ribbon(sp, sn, .034, .007)), leather); strap.bind(skel); strap.castShadow = true; strap.frustumCulled = false; root.add(strap);

  // Stab: knorriger Ast mit Blättern (an der linken Hand)
  const handL = bones[10], handW = v3(BONES[10].p);
  const staff = new THREE.Group(); handL.add(staff); staff.position.copy(handW).negate();
  const sc = new THREE.CatmullRomCurve3([[.405, -.005, .21], [.39, .3, .175], [.378, .645, .148], [.372, .95, .13], [.36, 1.22, .1], [.335, 1.33, .07]].map(v3));
  const sg = new THREE.TubeGeometry(sc, 80, .021, 12, false);
  { const p = sg.attributes.position, uv = sg.attributes.uv; for (let i = 0; i < p.count; i++) { const u = uv.getX(i), a = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)), c = sc.getPointAt(u), r = a.clone().sub(c); const k = 1 + .18 * Math.sin(u * 47) * Math.sin(u * 13) + (u > .92 ? -(u - .92) * 4 : 0) + .35 * Math.exp(-Math.pow((u - .62) / .015, 2)); a.copy(c).addScaledVector(r, k); p.setXYZ(i, a.x, a.y, a.z); } sg.computeVertexNormals(); }
  const wt = woodTex(); wt.repeat.set(1, 3);
  const wood = new THREE.MeshStandardMaterial({ map: wt, roughness: .8 });
  const sm = new THREE.Mesh(sg, wood); sm.castShadow = true; staff.add(sm);
  const twig = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[.362, 1.17, .105], [.31, 1.25, .12], [.28, 1.29, .15]].map(v3)), 16, .008, 8, false), wood); staff.add(twig);
  const leafG = new THREE.ShapeGeometry(new THREE.Shape().moveTo(0, 0).bezierCurveTo(.03, .02, .03, .06, 0, .09).bezierCurveTo(-.03, .06, -.03, .02, 0, 0), 8);
  const leafM = new THREE.MeshStandardMaterial({ color: 0x6f9a3a, roughness: .55, side: THREE.DoubleSide });
  for (const [p, r] of [[[.28, 1.29, .15], [.4, .3, -.6]], [[.31, 1.25, .12], [-.2, 1.4, .7]], [[.34, 1.32, .075], [.3, -.5, .3]]] as [number[], number[]][]) {
    const l = new THREE.Mesh(leafG, leafM); l.position.copy(v3(p)); l.rotation.set(r[0], r[1], r[2]); l.castShadow = true; staff.add(l);
  }
  const rope = new THREE.Mesh(new THREE.TorusGeometry(.026, .006, 6, 18), new THREE.MeshStandardMaterial({ color: 0xb59a68, roughness: 1 }));
  rope.position.set(.373, .9, .132); rope.rotation.x = Math.PI / 2; staff.add(rope);
  const rope2 = rope.clone(); rope2.position.y = .88; staff.add(rope2);

  const tris = B.idx.length / 3;
  const rest = bones.map(b => b.position.clone());
  let blinkT = 2.5, blink = 0, earT = 4, earF = 0, earSide = 1, lookT = 0, lookA = 0, lookB = 0, lookTA = 0, lookTB = 0;
  const update = (t: number, dt: number) => {
    const br = Math.sin(t * Math.PI * 2 / 3.6);
    const b = bones;
    b[1].rotation.set(.0, Math.sin(t * .35) * .03, Math.sin(t * .5) * .012); b[1].position.y = rest[1].y + br * .002;
    b[2].rotation.set(br * .01, 0, 0); b[3].rotation.set(br * .018 - .01, Math.sin(t * .35) * -.02, 0); b[3].scale.setScalar(1 + br * .012);
    // Blick: ab und zu neues Ziel, weich nachgeführt
    lookT -= dt; if (lookT <= 0) { lookT = 1.5 + Math.random() * 3; lookTA = (Math.random() - .5) * .7; lookTB = (Math.random() - .5) * .25 + .02; }
    const k = 1 - Math.exp(-dt * 3); lookA += (lookTA - lookA) * k; lookB += (lookTB - lookB) * k;
    b[4].rotation.set(lookB * .4, lookA * .4, 0); b[5].rotation.set(lookB * .6 - br * .01, lookA * .6, Math.sin(t * .6) * .05);
    for (const e of eyes) e.rotation.set(.08 + lookB * .4, (e.parent!.position.x > 0 ? .2 : -.2) * .0 + lookA * .5, 0);
    // Ohrenzucken
    earT -= dt; if (earT <= 0) { earT = 3 + Math.random() * 5; earF = 1; earSide = Math.random() < .5 ? 6 : 7; }
    earF = Math.max(0, earF - dt * 4);
    b[6].rotation.set(0, 0, -.05 - (earSide === 6 ? Math.sin(earF * Math.PI) * .35 : 0)); b[7].rotation.set(0, 0, .05 + (earSide === 7 ? Math.sin(earF * Math.PI) * .35 : 0));
    // Arme
    b[8].rotation.set(0, 0, br * .015 + Math.sin(t * .5) * .02); b[9].rotation.set(Math.sin(t * .5 + 1) * .03, 0, 0);
    b[11].rotation.set(0, 0, -br * .015); b[12].rotation.set(0, 0, 0);
    // Schwanz: Welle mit Verzögerung
    for (let i = 0; i < 4; i++) b[14 + i].rotation.set(Math.sin(t * 1.1 - i * .7) * .04, Math.sin(t * .9 - i * .8) * (.07 + i * .03), 0);
    // Blinzeln
    blinkT -= dt; if (blinkT <= 0) { blinkT = 2.2 + Math.random() * 3.5; blink = 1; }
    const bl = blink > 0 ? Math.sin((1 - blink) * Math.PI) : 0; blink = Math.max(0, blink - dt * 6);
    for (const u of upper) { const s = u.userData.s; u.rotation.set(-.33 + bl * 1.05, 0, s * -.2); }
    for (const l of lower) l.rotation.x = -.1 - bl * .25;
  };
  update(0, 0);
  return { root, bones, shells, base, lids: { upper, lower }, eyes, staff, bag, tris, buildMs: performance.now() - t0, setShells, update };
}
