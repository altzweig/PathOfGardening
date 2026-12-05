// Waschbär Stufe 1: Sculpt (03.12.2026). Der Körper wird wie in einer Sculpting-Software aus Volumen modelliert
// (Signed Distance Fields mit knappen, weichen Übergängen), orientiert an echten Waschbären: schmaler Schultergürtel,
// birnenförmiger Rumpf mit kräftigen Keulen, breiter flacher Schädel mit Wangenfell, kurze spitze Schnauze, kleine
// dunkle Augen, runde Ohren, lange Sohlengänger-Füße, schlanke Hände. Symmetrisch, T-Pose, ohne Zubehör.
// Der Sculpt ist die Formvorlage: die Retopologie (topo.ts) legt ein sauberes Quad-Netz darauf.
import { J, V3, add, sub, mul, norm, cross, dot, clamp, sst, EYE_R, TAIL_LEN, TAIL_DIR, tailPoint, tailRadius, PALM, FINGERS, TOES, SOLE, EAR, earW, mirror, len, HEAD0, HEAD_S, hd, hdInv, HL } from './anatomy';

type F3 = (x: number, y: number, z: number) => number;
/** Teile (Bitmaske): die Retopologie tastet einzelne Teile ab (z. B. Rumpf ohne Arme) */
export const P = { TRUNK: 1, NECK: 2, HEAD: 4, EAR: 8, ARM: 16, HAND: 32, FINGER: 64, LEG: 128, FOOT: 256, TOE: 512, TAIL: 1024, ALL: 4095 };
/** Regionen für Fellfarbe und Fell-Länge */
export const enum R { BODY, HEAD, MUZZLE, NOSE, RUFF, EAR, ARM, HAND, LEG, FOOT, TAIL, CLAW, N }
interface Prim { d: F3; k: number; part: number; reg: R; sub: boolean; c: V3; rad: number }

export const smin = (a: number, b: number, k: number) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

function basisInv(ax: V3, ay: V3, az: V3) { return [ax[0], ax[1], ax[2], ay[0], ay[1], ay[2], az[0], az[1], az[2]]; } // rows = local axes -> world->local
function eulerInv(rx: number, ry: number, rz: number) { // world -> local for an XYZ euler rotation
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rx*Ry*Rz (three.js XYZ); columns of R = local axes in world
  const m = [cy * cz, -cy * sz, sy, cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy, sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy];
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]; // transpose
}
export function ellD(c: V3, r: V3, m?: number[]): F3 {
  return (x, y, z) => {
    let px = x - c[0], py = y - c[1], pz = z - c[2];
    if (m) { const a = m[0] * px + m[1] * py + m[2] * pz, b = m[3] * px + m[4] * py + m[5] * pz, cc = m[6] * px + m[7] * py + m[8] * pz; px = a; py = b; pz = cc; }
    const ax = px / r[0], ay = py / r[1], az = pz / r[2], k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / r[0], by = ay / r[1], bz = az / r[2], k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1;
  };
}
export function coneD(a: V3, b: V3, r1: number, r2: number): F3 { // round cone (iq)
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
export const segDist = (p: V3, a: V3, b: V3): [number, number] => { // [parameter 0..1, distance]
  const ba = sub(b, a), t = clamp(dot(sub(p, a), ba) / dot(ba, ba), 0, 1); return [t, len(sub(p, add(a, mul(ba, t))))];
};
/** Abstand zu einer Polylinie mit Radius je Punkt: gibt (Abstand - Radius) zurück */
export const chainD = (p: V3, pts: V3[], rad: number[]) => {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) { const [t, d] = segDist(p, pts[i], pts[i + 1]); best = Math.min(best, d - (rad[i] + (rad[i + 1] - rad[i]) * t)); }
  return best;
};

const prims: Prim[] = [];
function push(d: F3, k: number, part: number, reg: R, c: V3, rad: number, sub = false) { prims.push({ d, k, part, reg, sub, c, rad }); }
const E = (c: V3, r: V3, k: number, part: number, reg: R, m?: number[]) => push(ellD(c, r, m), k, part, reg, c, Math.max(r[0], r[1], r[2]));
const C = (a: V3, b: V3, r1: number, r2: number, k: number, part: number, reg: R) => push(coneD(a, b, r1, r2), k, part, reg, mul(add(a, b), .5), len(sub(b, a)) / 2 + Math.max(r1, r2));
const both = (f: (s: number) => void) => { f(1); f(-1); };
const M = mirror;

// ---- Rumpf: Rumpf birnenförmig, Kruppe nach hinten, runder Rücken, schmaler Brustkorb ----
E([0, .318, -.04], [.152, .122, .134], 0, P.TRUNK, R.BODY);
E([0, .405, -.004], [.143, .135, .124], .05, P.TRUNK, R.BODY);
E([0, .53, -.012], [.113, .115, .106], .05, P.TRUNK, R.BODY);
E([0, .5, -.07], [.1, .13, .07], .05, P.TRUNK, R.BODY);                     // Rückenlinie (Buckel)
E([0, .598, -.04], [.098, .068, .084], .04, P.TRUNK, R.BODY);
C([0, .6, -.012], add(HEAD0, [0, -.004, -.004]), .082, .069, .04, P.NECK, R.BODY);
// ---- Kopf (in Kopf-Koordinaten, Maßstab HEAD_S) ----
const HS = HEAD_S, h3 = (r: V3): V3 => [r[0] * HS, r[1] * HS, r[2] * HS];
const HE = (c: V3, r: V3, k: number, reg: R) => E(hd(c), h3(r), k * HS, P.HEAD, reg);
const HC = (a: V3, b: V3, r1: number, r2: number, k: number, reg: R) => C(hd(a), hd(b), r1 * HS, r2 * HS, k * HS, P.HEAD, reg);
HE([0, .063, .008], [.058, .05, .06], .03, R.HEAD);                        // Hirnschädel, breit und flach
HE([0, .068, .038], [.048, .042, .04], .024, R.HEAD);                      // Stirn mit deutlichem Stopp zur Schnauze
both(s => HE(M([.044, .042, .036], s), [.034, .03, .042], .02, R.HEAD));   // Jochbögen
both(s => HE(M([.03, .0775, .062], s), [.022, .009, .016], .014, R.HEAD)); // Überaugenwulst (flach)
both(s => {                                                                // Wangenfell: breit auf Augen-/Nasenhöhe, läuft nach hinten-unten aus
  HE(M([.058, .036, .004], s), [.038, .045, .04], .026, R.RUFF);
  HC(M([.066, .03, 0], s), M([.084, .012, -.014], s), .028, .012, .022, R.RUFF);
});
HC([0, .037, .066], [0, .0265, .124], .039, .0215, .022, R.MUZZLE);        // Schnauze: kurz, kräftig, spitz zulaufend
HC([0, .013, .052], [0, .0105, .113], .03, .013, .012, R.MUZZLE);          // Unterkiefer
HE(HL.nose, [.014, .0115, .0105], .005, R.NOSE);                           // Nasenspiegel
both(s => push(ellD(M(J.eye, s), [EYE_R * 1.12, EYE_R * 1.12, EYE_R * 1.12]), .004, P.HEAD, R.HEAD, M(J.eye, s), .014));
// ---- Ohren: klein, rundlich-dreieckig, weit auseinander ----
export function earFrame(s: number) { const up = M(EAR.up, s), w = M(earW(), s), n = norm(cross(w, up)); return { up, w, n: n[2] < 0 ? mul(n, -1) as V3 : n, base: M(J.earBase, s) }; }
both(s => {
  const f = earFrame(s), tip = add(f.base, mul(f.up, EAR.h - EAR.w * .66)), cone = coneD(add(f.base, mul(f.up, -.004)), tip, EAR.w, EAR.w * .66);
  const c = add(f.base, mul(f.up, EAR.h * .5));
  push((x, y, z) => smax(cone(x, y, z), Math.abs((x - c[0]) * f.n[0] + (y - c[1]) * f.n[1] + (z - c[2]) * f.n[2]) - EAR.t, .008), .014, P.EAR, R.EAR, c, EAR.h * .75);
  const hc = add(add(f.base, mul(f.up, EAR.h * .5)), mul(f.n, EAR.t * 1.3)), m = basisInv(f.w, f.up, f.n);
  push(ellD(hc, [EAR.w * .62, EAR.h * .36, EAR.t * 1.0], m), .007, P.EAR, R.EAR, hc, EAR.h * .5, true);
});
// ---- Arme (T-Pose) ----
both(s => {
  E(add(M(J.shoulder, s), [0, .002, -.004]), [.044, .043, .046], .03, P.ARM, R.ARM);
  C(M(J.shoulder, s), M(J.elbow, s), .039, .031, .035, P.ARM, R.ARM);
  C(M(J.elbow, s), M(J.wrist, s), .031, .0195, .02, P.ARM, R.ARM);
  E(M(PALM.c, s), PALM.half, .012, P.HAND, R.HAND);
  for (const f of FINGERS) {
    const a = M(f.base, s), d = M(f.dir, s), b = add(a, mul(d, f.len - f.claw));
    C(a, b, f.r, f.r * .82, .006, P.FINGER, R.HAND);
    C(b, add(add(b, mul(d, f.claw)), [0, -.004, 0]), f.r * .5, .0012, .003, P.FINGER, R.CLAW);
  }
});
// ---- Beine: kräftige Keule, Knie nach vorn gebeugt, schlanker Unterschenkel, langer Sohlengänger-Fuß ----
both(s => {
  E(M([.08, .262, .006], s), [.061, .105, .088], .055, P.LEG, R.LEG, eulerInv(-.45, 0, 0));
  C(M(J.hip, s), M(J.knee, s), .064, .045, .03, P.LEG, R.LEG);
  C(M(J.knee, s), M([.085, .058, -.032], s), .044, .0265, .028, P.LEG, R.LEG);
  C(M(SOLE.heel, s), M(SOLE.ball, s), .0265, .02, .02, P.FOOT, R.FOOT);
  E(M([.089, .017, .052], s), [.033, .0165, .028], .014, P.FOOT, R.FOOT);
  for (const t of TOES) {
    const a = M(t.base, s), d = M(t.dir, s), b = add(a, mul(d, t.len - t.claw));
    C(a, b, t.r, t.r * .85, .007, P.TOE, R.FOOT);
    C(b, add(add(b, mul(d, t.claw)), [0, -.003, 0]), t.r * .5, .0013, .003, P.TOE, R.CLAW);
  }
});
// ---- Schwanz: dick, buschig, gerade nach hinten ----
for (let i = 0; i < 10; i++) { const t0 = i / 10, t1 = (i + 1) / 10; C(tailPoint(t0), tailPoint(t1), tailRadius(t0), tailRadius(t1), i === 0 ? .03 : .01, P.TAIL, R.TAIL); }
// ---- Feinheiten: Nasenlöcher, Lippenspalt ----
both(s => { const c = hd(M([.0064, .0275, .152], s)); push(ellD(c, h3([.0034, .0029, .0045])), .003, P.HEAD, R.NOSE, c, .008, true); });

export function sdf(x: number, y: number, z: number, mask = P.ALL) {
  let d = 1e9;
  for (const p of prims) {
    if (!(p.part & mask)) continue;
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2], lb = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.rad;
    if (p.sub) { if (lb > p.k) continue; d = smax(d, -p.d(x, y, z), p.k); continue; }
    if (lb > d + p.k) continue;
    d = smin(d, p.d(x, y, z), p.k);
  }
  return (mask & (P.FOOT | P.TOE | P.LEG)) ? smax(d, -y, .007) : d; // Sohle steht flach auf dem Boden
}
export function grad(x: number, y: number, z: number, mask = P.ALL, e = .0012): V3 {
  const a = sdf(x + e, y - e, z - e, mask), b = sdf(x - e, y - e, z + e, mask), c = sdf(x - e, y + e, z - e, mask), d = sdf(x + e, y + e, z + e, mask);
  return norm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
}
/** Punkt auf die Sculpt-Oberfläche ziehen (Gewicht w: 1 = ganz) */
export function project(p: V3, w = 1, mask = P.ALL, it = 3): V3 {
  let q: V3 = [p[0], p[1], p[2]];
  for (let i = 0; i < it; i++) { const d = sdf(q[0], q[1], q[2], mask); if (Math.abs(d) < 2e-5) break; const n = grad(q[0], q[1], q[2], mask); q = [q[0] - n[0] * d, q[1] - n[1] * d, q[2] - n[2] * d]; }
  return [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, p[2] + (q[2] - p[2]) * w];
}
/** Strahl von innen nach außen: erster Austritt aus dem Volumen der gewählten Teile */
export function raycast(c: V3, dir: V3, mask: number, maxT = .4): V3 {
  let t = 0, d = sdf(c[0], c[1], c[2], mask);
  if (d > 0) { // Start außerhalb: erst hinein
    for (let i = 0; i < 60 && d > 0 && t < maxT; i++) { t += Math.max(d, .001); d = sdf(c[0] + dir[0] * t, c[1] + dir[1] * t, c[2] + dir[2] * t, mask); }
    if (d > 0) return c;
  }
  let lo = t;
  for (let i = 0; i < 200 && t < maxT; i++) { lo = t; t += Math.max(-d * .7, .0015); d = sdf(c[0] + dir[0] * t, c[1] + dir[1] * t, c[2] + dir[2] * t, mask); if (d >= 0) break; }
  let hi = t; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (sdf(c[0] + dir[0] * m, c[1] + dir[1] * m, c[2] + dir[2] * m, mask) < 0) lo = m; else hi = m; }
  const m = (lo + hi) / 2; return [c[0] + dir[0] * m, c[1] + dir[1] * m, c[2] + dir[2] * m];
}
export function regions(x: number, y: number, z: number, out: Float64Array) {
  out.fill(1e9);
  for (const p of prims) { if (p.sub) continue; const v = p.d(x, y, z); if (v < out[p.reg]) out[p.reg] = v; }
}

// ---------- Fellzeichnung (in der T-Pose definiert) ----------
const lin = (hex: number): V3 => { const f = (v: number) => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return [f(hex >> 16 & 255), f(hex >> 8 & 255), f(hex & 255)]; };
export const COL = {
  grey: lin(0x6f685f), back: lin(0x443f3a), belly: lin(0x7d7566), white: lin(0xe9e4d8), cream: lin(0xcfc6b2), mask: lin(0x141211), stripe: lin(0x2a2522),
  skin: lin(0x2b2826), nose: lin(0x100e0e), ring: lin(0x1d1a18), tailLight: lin(0xa39986), paw: lin(0x6c6861), claw: lin(0x3a3531), earIn: lin(0xb9a99a), lip: lin(0x181515),
};
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
export function vnoise(x: number, y: number, z: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t, h = (a: number, b: number, c: number) => hash(ix + a, iy + b, iz + c);
  return l(l(l(h(0, 0, 0), h(1, 0, 0), ux), l(h(0, 1, 0), h(1, 1, 0), ux), uy), l(l(h(0, 0, 1), h(1, 0, 1), ux), l(h(0, 1, 1), h(1, 1, 1), ux), uy), uz);
}
export interface Look { c: V3; fur: number; comb: V3; griz: number }
// Zeichnung des Gesichts in Kopf-Koordinaten.
// Maske: vom inneren Augenwinkel über das Auge schräg nach außen-unten bis in den Backenbart
const MASK_P: V3[] = [[.011, .057, .094], [.03, .064, .084], [.054, .05, .05], [.08, .028, .012]], MASK_R = [.012, .0175, .021, .021];
// helles Überaugenband bis vor die Ohren und seitlich hinunter
const BROW_P: V3[] = [[.013, .084, .074], [.04, .089, .05], [.064, .078, .02], [.085, .05, -.012]], BROW_R = [.0085, .011, .012, .012];
const STRIPE_P: V3[] = [[0, .04, .137], [0, .058, .095], [0, .09, .055], [0, .112, .02]], STRIPE_R = [.008, .011, .015, .019];

/** Farbe, Fell-Länge, Strichrichtung und Grannen-Anteil an Punkt p (Region aus dem Sculpt) */
const _rg = new Float64Array(R.N);
export function look(p: V3, n: V3): Look {
  regions(p[0], p[1], p[2], _rg);
  let m = 1e9; for (let i = 0; i < R.N; i++) m = Math.min(m, _rg[i]);
  let ws = 0; const w: number[] = []; for (let i = 0; i < R.N; i++) { w[i] = _rg[i] > 1e8 ? 0 : Math.exp(-(_rg[i] - m) / .004); ws += w[i]; }
  let c: V3 = [0, 0, 0], fur = 0, comb: V3 = [0, 0, 0], griz = 0;
  for (let i = 0; i < R.N; i++) { const k = w[i] / ws; if (k < .01) continue; const L = regionLook(i, p, n); c = add(c, mul(L.c, k)); fur += L.fur * k; comb = add(comb, mul(norm(L.comb), k)); griz += L.griz * k; }
  { const k = sst(.0035, -.0005, _rg[R.NOSE]); if (k > 0) { c = mix3(c, COL.nose, k); fur *= 1 - k; griz *= 1 - k; } }   // Nasenspiegel scharf abgegrenzt
  const dn = dot(comb, n); comb = norm(sub(comb, mul(n, dn)));
  const de = Math.hypot(Math.abs(p[0]) - J.eye[0], p[1] - J.eye[1], p[2] - J.eye[2]); fur *= sst(.012, .03, de);
  return { c, fur, comb, griz };
}
function regionLook(r: R, p: V3, n: V3): Look {
  const [x, y, z] = p, ax = Math.abs(x), sx = x < 0 ? -1 : 1;
  const hl = hdInv(p), q: V3 = [Math.abs(hl[0]), hl[1], hl[2]]; // Kopf-Koordinaten, gespiegelt
  const nz = .82 + .36 * vnoise(x * 26, y * 26, z * 26);
  const body = (): V3 => {
    let c = mix3(COL.grey, COL.back, sst(.0, -.11, z - (y - .4) * .1) * .85);
    c = mix3(c, COL.belly, sst(.03, .11, z) * sst(.68, .55, y) * .7);
    return mul(c, nz);
  };
  const face = (base: V3): V3 => {
    let c = base;
    const wb = sst(.006, -.004, chainD(q, BROW_P, BROW_R));
    const wm = Math.max(sst(1.08, .85, Math.hypot(q[0] / .034, (q[1] - .021) / .027, (q[2] - .104) / .064)), sst(1.08, .85, Math.hypot((q[0] - .04) / .036, (q[1] - .01) / .022, (q[2] - .05) / .045)));
    c = mix3(c, COL.white, Math.max(wb, wm));
    c = mix3(c, COL.mask, sst(.005, -.004, chainD(q, MASK_P, MASK_R)));
    c = mix3(c, COL.stripe, sst(.005, -.003, chainD([hl[0], hl[1], hl[2]], STRIPE_P, STRIPE_R)) * sst(.118, .093, q[1] + q[2] * .3));
    return c;
  };
  const fromNose: V3 = sub(p, add(J.nose, [0, -.01, .04]));
  switch (r) {
    case R.BODY: return { c: body(), fur: y > .64 ? .024 : .03, comb: [0, -1, -.3], griz: 1 };
    case R.HEAD: return { c: face(mul(mix3(COL.grey, COL.back, .25), nz)), fur: .013, comb: fromNose, griz: .8 };
    case R.RUFF: { const tip = sst(.07, .105, q[0]); return { c: face(mix3(COL.cream, mul(COL.grey, nz), tip * .8)), fur: .026, comb: [sx * .8, -.5, -.4], griz: .5 + .5 * tip }; }
    case R.MUZZLE: {
      let c = face(COL.white);
      const lip = Math.min(segDist(q, HL.lipFront, HL.mouthCorner)[1], segDist(q, HL.lipFront, [0, .024, .1445])[1]);
      c = mix3(c, COL.lip, sst(.0042, .0018, lip));
      return { c, fur: lip < .006 ? .001 : .0055, comb: fromNose, griz: 0 };
    }
    case R.NOSE: return { c: COL.nose, fur: 0, comb: [0, 1, 0], griz: 0 };
    case R.EAR: {
      const f = earFrame(sx), rel = sub(p, f.base), h = dot(rel, f.up) / EAR.h, front = dot(n, f.n) > .1, wq = Math.abs(dot(rel, f.w)) / EAR.w;
      const rim = Math.max(sst(.6, .9, h), sst(.5, .85, wq));
      const c = front ? mix3(COL.earIn, COL.white, rim) : mix3(COL.stripe, COL.white, sst(.45, .9, h) * .9 + rim * .1);
      return { c, fur: front ? .004 : .009, comb: f.up, griz: front ? 0 : .3 };
    }
    case R.ARM: { const t = sst(.19, .33, ax); return { c: mix3(body(), mul(COL.back, .8), t * .45), fur: .03 - .02 * sst(.1, .33, ax), comb: [sx, -.4, -.2], griz: 1 - t * .5 }; }
    case R.HAND: { const top = n[1] > .2 && ax < J.wrist[0] + .035; return { c: top ? mix3(COL.paw, COL.skin, .5) : COL.skin, fur: top ? .003 : .0006, comb: [sx, 0, 0], griz: 0 }; }
    case R.LEG: return { c: mix3(body(), mul(COL.grey, .8), sst(.16, .05, y) * .7), fur: .028 - .02 * sst(.2, .06, y), comb: [0, -1, -.15], griz: 1 };
    case R.FOOT: { const top = n[1] > .25; return { c: top ? mix3(COL.paw, COL.skin, sst(.05, .11, z) * .6) : COL.skin, fur: top ? .004 : .0006, comb: [0, -.1, 1], griz: 0 }; }
    case R.CLAW: return { c: COL.claw, fur: 0, comb: [0, 0, 1], griz: 0 };
    case R.TAIL: {
      const t = clamp(dot(sub(p, J.tail), TAIL_DIR) / TAIL_LEN, -.1, 1.1);
      const band = sst(-.3, .3, Math.sin((t * 5.6 + .32) * Math.PI * 2));
      const c = t > .9 ? COL.ring : mix3(mul(COL.tailLight, nz), COL.ring, t < .03 ? 0 : band);
      return { c, fur: .04, comb: TAIL_DIR, griz: .35 };
    }
  }
  return { c: COL.grey, fur: .02, comb: [0, -1, 0], griz: 1 };
}
/** Ambient Occlusion aus dem Distanzfeld */
export function aoAt(p: V3, n: V3) { let occ = 0; for (let s = 1; s <= 5; s++) { const dd = s * .016; occ += (dd - sdf(p[0] + n[0] * dd, p[1] + n[1] * dd, p[2] + n[2] * dd)) / Math.pow(1.7, s); } return clamp(1 - occ * 5, .3, 1); }

// ---------- dichtes Sculpt-Mesh (nur zur Ansicht der Stufe 1): Surface Nets ----------
export interface DenseMesh { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: Uint32Array }
export function denseMesh(h = .005): DenseMesh {
  const x0 = -.48, y0 = -.012, z0 = -.64, nx = Math.ceil(.96 / h) + 1, ny = Math.ceil(.96 / h) + 1, nz = Math.ceil(.9 / h) + 1;
  const F = new Float32Array(nx * ny * nz).fill(NaN), I = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const S = 4, cs = S * h;
  for (let ck = 0; ck * S < nz - 1; ck++) for (let cj = 0; cj * S < ny - 1; cj++) for (let ci = 0; ci * S < nx - 1; ci++) {
    const d = sdf(x0 + (ci + .5) * cs, y0 + (cj + .5) * cs, z0 + (ck + .5) * cs);
    if (Math.abs(d) > cs * 1.4) continue;
    for (let k = ck * S; k <= Math.min(nz - 1, ck * S + S); k++) for (let j = cj * S; j <= Math.min(ny - 1, cj * S + S); j++) for (let i = ci * S; i <= Math.min(nx - 1, ci * S + S); i++) {
      const id = I(i, j, k); if (F[id] === F[id]) continue; F[id] = sdf(x0 + i * h, y0 + j * h, z0 + k * h);
    }
  }
  const V = new Int32Array(nx * ny * nz).fill(-1), PP: V3[] = [], Q: number[] = [];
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
    V[I(i, j, k)] = PP.length; PP.push([x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h]);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[I(i, j, k)]; if (a !== a) continue;
    const quad = (b: number, c0: number, c1: number, c2: number, c3: number) => {
      if (b !== b || (a < 0) === (b < 0)) return; const q = [V[c0], V[c1], V[c2], V[c3]]; if (q.some(v => v < 0)) return;
      if (a < 0) Q.push(q[0], q[1], q[2], q[3]); else Q.push(q[0], q[3], q[2], q[1]);
    };
    quad(F[I(i + 1, j, k)], I(i, j - 1, k - 1), I(i, j, k - 1), I(i, j, k), I(i, j - 1, k));
    quad(F[I(i, j + 1, k)], I(i - 1, j, k - 1), I(i - 1, j, k), I(i, j, k), I(i, j, k - 1));
    quad(F[I(i, j, k + 1)], I(i - 1, j - 1, k), I(i, j - 1, k), I(i, j, k), I(i - 1, j, k));
  }
  const nv = PP.length, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    const p = project(PP[v], 1, P.ALL, 1), n = grad(p[0], p[1], p[2]); PP[v] = p;
    const L = look(p, n), ao = aoAt(p, n);
    pos.set(p, v * 3); nor.set(n, v * 3); col.set(mul(L.c, ao), v * 3);
  }
  const idx = new Uint32Array(Q.length / 4 * 6);
  for (let q = 0, o = 0; q < Q.length; q += 4, o += 6) idx.set([Q[q], Q[q + 1], Q[q + 2], Q[q], Q[q + 2], Q[q + 3]], o);
  return { pos, nor, col, idx };
}
