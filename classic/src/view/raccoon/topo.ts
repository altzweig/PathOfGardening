// Waschbär Stufe 2: Retopologie (03.12.2026). Ein sauberes, symmetrisches Quad-Netz für den Subdivision-Workflow,
// gebaut wie beim Box-Modelling und auf den Sculpt gelegt (Shrinkwrap):
//  - Rumpf/Hals/Kopf: ein durchgehender Schlauch aus Ringen (16 Seiten), der sich am Kopf wie ein Fächer nach vorn in die
//    Schnauze dreht -> Loops laufen um Hals, Kiefer und Schnauze; Mittellinie als durchgehender Edge-Loop.
//  - Arme, Beine, Schwanz, Ohren: aus 2x2-Flächen extrudiert (8 Seiten), mit je drei Loops an Ellbogen/Knie.
//  - Augen: konzentrische Loops (Augenhöhle, Lid, Lidrand) mit geschlossener Höhle; Mund: Schnitt entlang der Lippenlinie
//    mit eingezogenen Lippen und geschlossenem Mundraum; Nase: eigenes Flächenfeld.
//  - Hände/Füße: fünf Finger/Zehen mit Gelenk-Loops und Krallen.
// Erst wird die linke Hälfte gebaut und gespiegelt (exakte Symmetrie), dann kommen Schwanz und Mund auf der Mitte dazu.
// Gewichte (Skinning) und Kanäle liegen auf dem Käfig und werden mit unterteilt.
import { Cage } from '../subdiv';
import { J, V3, add, sub, mul, norm, cross, dot, len, lerp3, mirror, clamp, hd, hdInv, HL, HEAD_S, EYE_R, EAR, PALM, FINGERS, TOES, Digit, TAIL_DIR, TAIL_N, tailPoint, BI, NB } from './anatomy';
import { P, raycast, project, earFrame } from './sculpt';

/** Zusatzkanäle je Ecke */
export const CH = { proj: 0, jaw: 1, lidU: 2, lidL: 3, mouth: 4, socket: 5, N: 6 };
type Wt = Record<string, number>;
type Xc = Record<number, number>;
const D2R = Math.PI / 180;
const mixW = (a: Wt, b: Wt, t: number): Wt => { const o: Wt = {}; for (const k in a) o[k] = (o[k] ?? 0) + a[k] * (1 - t); for (const k in b) o[k] = (o[k] ?? 0) + b[k] * t; return o; };

class Build {
  P: V3[] = []; W: Wt[] = []; X: Float64Array[] = []; F: (number[] | null)[] = []; T: number[] = [];
  v(p: V3, w: Wt, x: Xc = {}) { const X = new Float64Array(CH.N); X[CH.proj] = 1; for (const k in x) X[+k] = x[k]; this.P.push([p[0], p[1], p[2]]); this.W.push({ ...w }); this.X.push(X); return this.P.length - 1; }
  f(v: number[], tag = 0) { this.F.push(v); this.T.push(tag); return this.F.length - 1; }
  remove(fs: number[]) { for (const f of fs) this.F[f] = null; }
  /** Randschleife einer Flächengruppe, in Umlaufrichtung der Flächen */
  loop(fs: number[]) {
    const dir = new Set<string>(), nxt = new Map<number, number>();
    for (const fi of fs) { const v = this.F[fi]!; for (let k = 0; k < v.length; k++) dir.add(v[k] + ',' + v[(k + 1) % v.length]); }
    for (const fi of fs) { const v = this.F[fi]!; for (let k = 0; k < v.length; k++) { const a = v[k], b = v[(k + 1) % v.length]; if (!dir.has(b + ',' + a)) nxt.set(a, b); } }
    const start = nxt.keys().next().value as number, out = [start];
    for (let c = nxt.get(start)!; c !== start && out.length <= nxt.size; c = nxt.get(c)!) out.push(c);
    return out;
  }
  /** nächster Ring eines Schlauchs: neue Ecken + Seitenflächen */
  tube(L: number[], fn: (i: number, base: number) => { p: V3; w: Wt; x?: Xc }, tag = 0) {
    const n = L.length, L2 = L.map((b, i) => { const r = fn(i, b); return this.v(r.p, r.w, r.x); }), faces: number[] = [];
    for (let i = 0; i < n; i++) faces.push(this.f([L[i], L[(i + 1) % n], L2[(i + 1) % n], L2[i]], tag));
    return { loop: L2, faces };
  }
  /** 8er-Schleife mit 2x2 Flächen schließen; corner0 = Index einer Eck-Ecke (gerade/ungerade) */
  cap2x2(L: number[], corner0: number, c: { p: V3; w: Wt; x?: Xc }, tag = 0) {
    const m = this.v(c.p, c.w, c.x), n = L.length, out: number[] = [];
    for (let k = corner0 % 2; k < n; k += 2) out.push(this.f([L[(k + n - 1) % n], L[k], L[(k + 1) % n], m], tag));
    return { faces: out, centre: m };
  }
  /** 8er-Schleife mit 3 Flächen in einer Reihe schließen; s = erster Index der oberen Reihe */
  capStrip(L: number[], s: number, tag = 0) { const n = L.length, q = (i: number) => L[((s + i) % n + n) % n], out: number[] = []; for (let i = 0; i < 3; i++) out.push(this.f([q(i), q(i + 1), q(6 - i), q(7 - i)], tag)); return out; }
}

interface Frame { c: V3; n: V3; u: V3 }
const fv = (f: Frame) => cross(f.n, f.u);
const dirAt = (f: Frame, a: number): V3 => add(mul(f.u, Math.cos(a)), mul(fv(f), Math.sin(a)));
const hit = (f: Frame, a: number, mask: number) => raycast(f.c, dirAt(f, a), mask);
const angleOf = (f: Frame, p: V3) => { const r = sub(p, f.c); return Math.atan2(dot(r, fv(f)), dot(r, f.u)); };
const frameFrom = (c: V3, n: V3, hint: V3): Frame => { const nn = norm(n); return { c, n: nn, u: norm(sub(hint, mul(nn, dot(hint, nn)))) }; };
/** Ring quer zur Körperachse, um t nach vorn gekippt (Rumpf: t = 0 waagerecht; Kopf-Fächer bis 95°) */
const tilt = (c: V3, t: number): Frame => ({ c, n: [0, Math.cos(t), Math.sin(t)], u: [0, -Math.sin(t), Math.cos(t)] });
/** Winkel der Schleifenecken im Rahmen f: gleichmäßig verteilt, Drehsinn und Versatz aus den vorhandenen Ecken */
function loopAngles(b: Build, L: number[], f: Frame, canon0: number) {
  const n = L.length, act = L.map(i => angleOf(f, b.P[i])), wrap = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
  let tot = 0; for (let i = 0; i < n; i++) tot += wrap(act[(i + 1) % n] - act[i]);
  const s = tot > 0 ? 1 : -1, step = 2 * Math.PI / n; let best = 0, bestE = 1e9;
  for (let m = 0; m < n; m++) { let e = 0; for (let i = 0; i < n; i++) { const d = wrap(canon0 + m * step + s * i * step - act[i]); e += d * d; } if (e < bestE - 1e-9) { bestE = e; best = m; } }
  return L.map((_, i) => canon0 + best * step + s * i * step);
}

// ---------- Maße der Ringe ----------
const TRUNK: { y: number; z: number; t?: number }[] = [
  { y: .24, z: -.035 }, { y: .285, z: -.03 }, { y: .325, z: -.027 }, { y: .365, z: -.022 }, { y: .41, z: -.014 },
  { y: .455, z: -.012 }, { y: .505, z: -.015 }, { y: .555, z: -.018 }, { y: .605, z: -.016 }, { y: .648, z: -.006, t: 8 },
];
const NT = TRUNK.length;
const PIV: V3 = [0, -.082, .117];                      // Drehpunkt des Kopf-Fächers (Kopf-Koordinaten, unter dem Kinn)
const fanDeg = (l: V3) => Math.atan2(l[1] - PIV[1], PIV[2] - l[2]) / D2R;   // Fächerwinkel, dessen Ring durch den Punkt l läuft
const A_EAR = fanDeg(add(HL.earBase, mul(EAR.up, .004 / HEAD_S))), A_COR = fanDeg(HL.mouthCorner), A_EYE = fanDeg(HL.eye), A_END = 95;
const FAN: [number, number][] = [[18, .16], [30, .15], [41, .15], [A_EAR - 6.6, .15], [A_EAR, .145], [(A_EAR + A_COR) / 2, .14], [A_COR, .13], [A_EYE, .125],
  [A_EYE + (A_END - A_EYE) * .26, .115], [A_EYE + (A_END - A_EYE) * .52, .11], [A_EYE + (A_END - A_EYE) * .77, .108], [A_END, .107]];
const NR = NT + FAN.length, K_EARB = NT + 3, K_EAR = NT + 4, K_EARF = NT + 5, K_CORNER = NT + 6, K_EYE = NT + 7, K_EYEF = NT + 8, K_LAST = NR - 1;
const LIP: V3[] = [HL.mouthCorner, [.025, .0148, .1], [.014, .0168, .1245], [.0075, .0175, .1285], HL.lipFront];
const EYE_F: V3 = norm([.34, .1, .93]);

const spineJ: [string, number][] = [['hips', J.hips[1]], ['spine1', J.spine1[1]], ['spine2', J.spine2[1]], ['chest', J.chest[1]], ['neck', J.neck[1]]];
function spineW(y: number): Wt {
  const w: Wt = {};
  for (let i = 0; i < spineJ.length; i++) {
    const y0 = spineJ[i][1], y1 = i + 1 < spineJ.length ? spineJ[i + 1][1] : 9, bl = .045;
    const lo = i === 0 ? 1 : clamp((y - y0) / bl * .5 + .5, 0, 1), hi = i + 1 < spineJ.length ? clamp((y1 - y) / bl * .5 + .5, 0, 1) : 1, v = Math.min(lo, hi);
    if (v > 0) w[spineJ[i][0]] = v;
  }
  return w;
}
const FAN_W: Wt[] = [{ neck: .7, chest: .3 }, { neck: .8, head: .2 }, { neck: .4, head: .6 }, { neck: .15, head: .85 }, { head: 1 }, { head: 1 }, { head: 1 }, { head: 1 }, { head: 1 }, { head: 1 }, { head: 1 }, { head: 1 }];

export interface Topology { cage: Cage; stats: Record<string, number>; mirrorOf: Int32Array }

export function buildCage(): Topology {
  const b = new Build();
  // ===== 1. linke Hälfte: Rumpf + Kopf als Ringe (j = 0 vorn/unten Mitte .. 8 hinten/oben Mitte) =====
  const frames: Frame[] = [], ringW: Wt[] = [], piv = hd(PIV);
  TRUNK.forEach(r => { frames.push(tilt([0, r.y, r.z], (r.t ?? 0) * D2R)); ringW.push(spineW(r.y)); });
  FAN.forEach(([deg, rho], i) => { const t = deg * D2R, w: V3 = [0, Math.sin(t), -Math.cos(t)]; frames.push(tilt(add(piv, mul(w, rho * HEAD_S)), t)); ringW.push(FAN_W[i]); });
  // Punkt der Lippenlinie in der Ebene eines Rings
  const lipOn = (f: Frame): V3 => {
    const pts = LIP.map(hd); let best = pts[0], bd = 1e9;
    for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s <= 40; s++) { const p = lerp3(pts[i], pts[i + 1], s / 40), d = Math.abs(dot(sub(p, f.c), f.n)); if (d < bd) { bd = d; best = p; } }
    return project(best);
  };
  const ringV: number[][] = [], lipA: number[] = [];
  for (let k = 0; k < NR; k++) {
    const f = frames[k], fix: [number, number][] = [[0, 0], [8, Math.PI]];
    if (k >= K_CORNER) { lipA[k] = angleOf(f, lipOn(f)); fix.push([3, lipA[k]]); }
    if (k >= K_CORNER && k <= K_EYEF) fix.push([6, angleOf(f, J.eye)]);
    if (k >= K_EARB && k <= K_EARF) fix.push([6, angleOf(f, add(J.earBase, mul(EAR.up, .004)))]);
    ringV.push([]);
    frames[k] = f; (frames[k] as any).fix = fix;
  }
  for (let k = K_EARB; k < K_CORNER; k++) { const t = (k - K_EARB + 1) / (K_CORNER - K_EARB + 1); ((frames[k] as any).fix as [number, number][]).push([3, 67.5 * D2R + (lipA[K_CORNER] - 67.5 * D2R) * t]); }
  for (let k = 0; k < NR; k++) {
    const f = frames[k], fix = ((f as any).fix as [number, number][]).sort((a, c) => a[0] - c[0]);
    const mask = k < NT - 2 ? P.TRUNK : k < NT ? P.TRUNK | P.NECK : P.TRUNK | P.NECK | P.HEAD;
    for (let j = 0; j <= 8; j++) {
      let a = 0; for (let i = 0; i < fix.length - 1; i++) if (j >= fix[i][0] && j <= fix[i + 1][0]) a = fix[i][1] + (fix[i + 1][1] - fix[i][1]) * (j - fix[i][0]) / (fix[i + 1][0] - fix[i][0]);
      const p = hit(f, a, mask); if (j === 0 || j === 8) p[0] = 0;
      let w = ringW[k];
      if (k <= 2 && j >= 1 && j <= 7) w = mixW(w, { thighL: 1 }, [.5, .32, .15][k] * (j === 1 || j === 7 ? .6 : 1));
      if (k >= NT - 2 && k < NT && j >= 2 && j <= 6) w = mixW(w, { clavL: 1 }, .3);
      ringV[k].push(b.v(p, w));
    }
  }
  const ringQ: number[][] = [];
  for (let k = 0; k < NR - 1; k++) { ringQ.push([]); for (let j = 0; j < 8; j++) ringQ[k].push(b.f([ringV[k][j], ringV[k][j + 1], ringV[k + 1][j + 1], ringV[k + 1][j]])); }
  // Beckenboden (Hosen-Topologie): Raster 4x3, Beinfläche 2x2, Schrittstreifen in der Mitte
  const g: number[][] = [[ringV[0][0], -1, ringV[0][8]], [ringV[0][1], -1, ringV[0][7]], [ringV[0][2], -1, ringV[0][6]], [ringV[0][3], ringV[0][4], ringV[0][5]]];
  for (let xi = 0; xi < 3; xi++) {
    const a = b.P[g[xi][0]], c = b.P[g[xi][2]], x = (a[0] + c[0]) / 2, z = (a[2] + c[2]) / 2;
    const p = raycast([x, .3, z], [0, -1, 0], P.TRUNK); if (xi === 0) p[0] = 0;
    g[xi][1] = b.v(p, xi === 0 ? { hips: 1 } : { hips: .6, thighL: .4 });
  }
  const floorQ: number[][] = [];
  for (let xi = 0; xi < 3; xi++) { floorQ.push([]); for (let r = 0; r < 2; r++) floorQ[xi].push(b.f([g[xi][r], g[xi][r + 1], g[xi + 1][r + 1], g[xi + 1][r]])); }
  // Schnauzenspitze: Raster 3x5 (halbe Kappe) -> Nasenspiegel oben, Lippenlinie in Reihe 3
  const KL = ringV[K_LAST], capV: number[][] = [];
  const capT: Record<string, V3> = { '1,2': [0, .04, .151], '2,2': [0, .024, .1505], '3,2': HL.lipFront, '1,3': [.0115, .0365, .147], '2,3': [.0115, .0245, .1445], '3,3': LIP[3] };
  for (let r = 0; r <= 4; r++) {
    capV.push([]);
    for (let c = 2; c <= 4; c++) {
      let id: number;
      if (c === 4) id = KL[6 - r]; else if (r === 0) id = KL[c === 2 ? 8 : 7]; else if (r === 4) id = KL[c === 2 ? 0 : 1];
      else { const p = project(hd(capT[r + ',' + c])); if (c === 2) p[0] = 0; id = b.v(p, { head: 1 }); }
      capV[r].push(id);
    }
  }
  const capQ: number[][] = [];
  for (let r = 0; r < 4; r++) { capQ.push([]); for (let c = 0; c < 2; c++) capQ[r].push(b.f([capV[r][c], capV[r + 1][c], capV[r + 1][c + 1], capV[r][c + 1]])); }

  // ===== 2. Gliedmaßen der linken Seite =====
  const openPatch = (faces: number[]) => { const cnt = new Map<number, number>(); for (const f of faces) for (const v of b.F[f]!) cnt.set(v, (cnt.get(v) ?? 0) + 1); const L = b.loop(faces); b.remove(faces); return { L, corner0: L.findIndex(v => cnt.get(v) === 1) }; };
  const rayRing = (L: number[], f: Frame, mask: number, canon0: number, w: Wt, x?: Xc) => { const A = loopAngles(b, L, f, canon0); return b.tube(L, i => ({ p: hit(f, A[i], mask), w, x })); };

  /** Finger/Zehe aus einer Fläche: Ringe um die Achse, Gelenk-Loop, Kralle */
  function digit(face: number, d: Digit, wA: string, wB: string, wBase: Wt, ts: number[]) {
    const L = b.F[face]!.slice(); b.remove([face]);
    const qc = mul(L.reduce((s, i) => add(s, b.P[i]), [0, 0, 0] as V3), .25), sideA = norm(cross([0, 1, 0], d.dir)), up = norm(cross(d.dir, sideA));
    const sg = L.map(i => { const r = sub(b.P[i], qc); return [dot(r, sideA) > 0 ? 1 : -1, dot(r, up) > 0 ? 1 : -1]; });
    if (new Set(sg.map(s => s.join())).size !== 4) throw new Error('Finger: Grundfläche nicht eindeutig');
    const body = d.len - d.claw; let cur = L;
    const ring = (dist: number, r: number, drop: number, w: Wt) => { const c = add(add(d.base, mul(d.dir, dist)), [0, -drop, 0]); cur = b.tube(cur, i => ({ p: add(add(c, mul(sideA, sg[i][0] * r)), mul(up, sg[i][1] * r)), w })).loop; };
    ts.forEach((t, k) => {
      const r = d.r * 1.09 * (1 - .18 * t), w: Wt = k === 0 ? mixW(wBase, { [wA]: 1 }, .6) : t < .44 ? { [wA]: 1 } : t < .56 ? { [wA]: .5, [wB]: .5 } : { [wB]: 1 };
      ring(body * t, r, 0, w);
    });
    ring(body, d.r * .62, 0, { [wB]: 1 }); ring(body + d.claw * .55, d.r * .34, .0012, { [wB]: 1 }); ring(body + d.claw, d.r * .1, .0042, { [wB]: 1 });
    b.f(cur);
  }
  /** Pfote: flache Ringe (4 Ecken oben, 4 unten); mittlere Finger aus der Stirnfläche, äußere aus den Seitenflächen des Rings sideRing */
  function paw(L: number[], f: Frame, rings: { off: number; hw: number; hwIn?: number; ht: number; cy: number; w: Wt }[], sideRing: number, digits: Digit[], names: (i: number) => [string, string], wBase: Wt, ts: number[]) {
    const A = loopAngles(b, L, f, 22.5 * D2R), v = fv(f), segF: number[][] = []; let cur = L;
    for (const r of rings) {
      const c = add(f.c, mul(f.n, r.off)), hin = r.hwIn ?? r.hw / 3;
      const t = b.tube(cur, i => { const s = Math.sin(A[i]), outer = Math.abs(s) > .7, top = Math.cos(A[i]) > 0; return { p: add(add(c, mul(f.u, r.cy + (top ? 1 : -1) * r.ht * (outer ? .62 : 1))), mul(v, Math.sign(s) * (outer ? r.hw : hin))), w: r.w }; });
      cur = t.loop; segF.push(t.faces);
    }
    const n = 8, isTop = (i: number) => Math.cos(A[((i % n) + n) % n]) > 0, s = [0, 1, 2, 3, 4, 5, 6, 7].find(i => isTop(i) && !isTop(i - 1))!;
    const strip = b.capStrip(cur, s), sideF = [segF[sideRing][(s + 3) % n], segF[sideRing][(s + 7) % n]];
    const centre = (fi: number) => mul(b.F[fi]!.reduce((q, i) => add(q, b.P[i]), [0, 0, 0] as V3), .25);
    const used = new Set<number>();
    for (const fi of [...sideF, ...strip]) {
      const c = centre(fi); let best = -1, bd = 1e9; digits.forEach((d, i) => { const dd = len(sub(d.base, c)); if (!used.has(i) && dd < bd) { bd = dd; best = i; } });
      used.add(best); const [wa, wb] = names(best); digit(fi, digits[best], wa, wb, wBase, ts);
    }
  }
  // --- Arm: Schulter, drei Loops am Ellbogen, Handgelenk, Hand ---
  {
    const { L } = openPatch([ringQ[NT - 3][3], ringQ[NT - 3][4], ringQ[NT - 2][3], ringQ[NT - 2][4]]);
    for (const i of L) b.W[i] = mixW(b.W[i], { armL: 1 }, .22);
    const az = (x: number) => x < J.elbow[0] ? J.elbow[2] * (x - J.shoulder[0]) / (J.elbow[0] - J.shoulder[0]) : J.elbow[2] * (1 - (x - J.elbow[0]) / (J.wrist[0] - J.elbow[0]));
    const st: [number, Wt, number][] = [[.105, { armL: .7, clavL: .2, chest: .1 }, P.ARM], [.135, { armL: 1 }, P.ARM], [.17, { armL: 1 }, P.ARM], [.195, { armL: .8, foreL: .2 }, P.ARM], [.21, { armL: .5, foreL: .5 }, P.ARM],
      [.225, { armL: .2, foreL: .8 }, P.ARM], [.26, { foreL: .6, foreTwL: .4 }, P.ARM], [.3, { foreTwL: 1 }, P.ARM], [.328, { foreTwL: .7, handL: .3 }, P.ARM | P.HAND]];
    let cur = L;
    for (const [x, w, mask] of st) cur = rayRing(cur, { c: [x, J.shoulder[1], az(x)], n: [1, 0, 0], u: [0, 1, 0] }, mask, 22.5 * D2R, w).loop;
    paw(cur, { c: J.wrist, n: [1, 0, 0], u: [0, 1, 0] }, [{ off: .012, hw: .021, ht: .012, cy: -.002, w: { foreTwL: .3, handL: .7 } }, { off: .037, hw: .0262, ht: .0105, cy: -.002, w: { handL: 1 } }, { off: .0475, hw: .024, hwIn: .008, ht: .0092, cy: -.002, w: { handL: 1 } }],
      1, FINGERS, i => ['f' + i + 'aL', 'f' + i + 'bL'], { handL: 1 }, [.12, .32, .5, .7]);
  }
  // --- Bein: Keule, drei Loops am Knie, Unterschenkel, Ferse als Fächer, Fuß ---
  {
    const { L } = openPatch([floorQ[1][0], floorQ[1][1], floorQ[2][0], floorQ[2][1]]);
    const shA = J.knee, shB: V3 = [.085, .058, -.032], shDir = norm(sub(shB, shA)), sh = (t: number) => lerp3(shA, shB, t);
    let cur = L;
    cur = rayRing(cur, frameFrom([.083, .207, .02], [0, -1, 0], [0, 0, 1]), P.LEG, 22.5 * D2R, { thighL: .8, hips: .2 }).loop;
    cur = rayRing(cur, frameFrom([.087, .172, .045], [0, -1, -.15], [0, 0, 1]), P.LEG, 22.5 * D2R, { thighL: .5, shinL: .5 }).loop;
    cur = rayRing(cur, frameFrom(sh(.22), shDir, [0, 0, 1]), P.LEG, 22.5 * D2R, { thighL: .15, shinL: .85 }).loop;
    cur = rayRing(cur, frameFrom(sh(.48), shDir, [0, 0, 1]), P.LEG, 22.5 * D2R, { shinL: 1 }).loop;
    const pv: V3 = [.0855, .0603, .034];
    const fan: [number, number, Wt][] = [[-36, .05, { shinL: 1 }], [-8, .058, { shinL: .7, footL: .3 }], [18, .068, { shinL: .3, footL: .7 }], [42, .06, { footL: 1 }], [66, .046, { footL: 1 }], [90, .04, { footL: 1 }]];
    for (const [deg, rho, w] of fan) { const t = deg * D2R, wv: V3 = [0, -Math.sin(t), -Math.cos(t)]; cur = rayRing(cur, { c: add(pv, mul(wv, rho)), n: [0, -Math.cos(t), Math.sin(t)], u: [0, Math.sin(t), Math.cos(t)] }, P.LEG | P.FOOT, 22.5 * D2R, w).loop; }
    paw(cur, { c: [.089, 0, 0], n: [0, 0, 1], u: [0, 1, 0] }, [{ off: .056, hw: .033, hwIn: .011, ht: .0165, cy: .019, w: { footL: .7, toeL: .3 } }, { off: .076, hw: .02025, hwIn: .00675, ht: .0105, cy: .0135, w: { footL: .3, toeL: .7 } }],
      1, TOES, () => ['toeL', 'toeL'], { toeL: 1 }, [.2, .55]);
  }
  // --- Ohr: flacher Schlauch mit runder Spitze ---
  {
    const { L, corner0 } = openPatch([ringQ[K_EARB][5], ringQ[K_EARB][6], ringQ[K_EAR][5], ringQ[K_EAR][6]]);
    for (const i of L) b.W[i] = mixW(b.W[i], { earL: 1 }, .25);
    const e = earFrame(1), f: Frame = { c: e.base, n: e.up, u: e.w }, A = loopAngles(b, L, f, 0), v = fv(f);
    const rings: [number, number, number, Wt, number][] = [[.06, 1.02, 1.7, { earL: .7, head: .3 }, 1], [.33, .97, 1.05, { earL: 1 }, .85], [.62, .82, .9, { earL: .5, earTipL: .5 }, .85], [.86, .5, .75, { earTipL: 1 }, .85]];
    let cur = L;
    for (const [hh, ww, tt, w, pr] of rings) cur = b.tube(cur, i => ({ p: add(add(add(e.base, mul(e.up, hh * EAR.h)), mul(e.w, Math.cos(A[i]) * ww * EAR.w)), mul(v, Math.sin(A[i]) * tt * EAR.t)), w, x: { [CH.proj]: pr } })).loop;
    b.cap2x2(cur, corner0, { p: add(e.base, mul(e.up, EAR.h * .99)), w: { earTipL: 1 }, x: { [CH.proj]: .85 } });
  }
  // --- Auge: Augenhöhlen-Loop, Lid, Lidrand, Innenkante, Höhle ---
  {
    const { L, corner0 } = openPatch([ringQ[K_CORNER][5], ringQ[K_CORNER][6], ringQ[K_EYE][5], ringQ[K_EYE][6]]);
    const E = J.eye, re = norm(cross([0, 1, 0], EYE_F)), ue = norm(cross(EYE_F, re)), f: Frame = { c: E, n: EYE_F, u: re }, A = loopAngles(b, L, f, 0), R = EYE_R;
    const lid = (a: number, ah: number, av: number, rad: number): V3 => { const dx = Math.cos(a) * Math.sin(ah * D2R), dy = Math.sin(a) * Math.sin(av * D2R), dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy)); return add(E, mul(add(add(mul(re, dx), mul(ue, dy)), mul(EYE_F, dz)), rad)); };
    const lw = (a: number, k: number): Xc => ({ [CH.lidU]: k * Math.pow(Math.max(0, Math.sin(a)), .7), [CH.lidL]: k * Math.pow(Math.max(0, -Math.sin(a)), .7) });
    const h: Wt = { head: 1 }; let cur = L;
    cur = b.tube(cur, i => ({ p: add(add(add(E, mul(re, Math.cos(A[i]) * 2.05 * R)), mul(ue, Math.sin(A[i]) * 1.8 * R)), mul(EYE_F, .3 * R)), w: h, x: { ...lw(A[i], .12) } })).loop;
    cur = b.tube(cur, i => ({ p: lid(A[i], 80, 62, 1.16 * R), w: h, x: { [CH.proj]: .5, ...lw(A[i], .55) } })).loop;
    cur = b.tube(cur, i => ({ p: lid(A[i], 60, 40, 1.07 * R), w: h, x: { [CH.proj]: 0, ...lw(A[i], 1) } })).loop;
    cur = b.tube(cur, i => ({ p: lid(A[i], 64, 44, 1.012 * R), w: h, x: { [CH.proj]: 0, [CH.socket]: .6, ...lw(A[i], 1) } })).loop;
    cur = b.tube(cur, i => ({ p: add(add(add(E, mul(re, Math.cos(A[i]) * 1.14 * R)), mul(ue, Math.sin(A[i]) * 1.14 * R)), mul(EYE_F, -.3 * R)), w: h, x: { [CH.proj]: 0, [CH.socket]: 1 } })).loop;
    b.cap2x2(cur, corner0, { p: add(E, mul(EYE_F, -1.35 * R)), w: h, x: { [CH.proj]: 0, [CH.socket]: 1 } });
  }

  // ===== 3. spiegeln =====
  const nHalf = b.P.length, mir = new Int32Array(nHalf);
  const swap = (w: Wt): Wt => { const o: Wt = {}; for (const k in w) o[k.endsWith('L') ? k.slice(0, -1) + 'R' : k] = w[k]; return o; };
  for (let i = 0; i < nHalf; i++) {
    if (Math.abs(b.P[i][0]) < 1e-7) { b.P[i][0] = 0; mir[i] = i; const w = b.W[i], o: Wt = {}; for (const k in w) { if (k.endsWith('L')) { o[k] = (o[k] ?? 0) + w[k] / 2; const r = k.slice(0, -1) + 'R'; o[r] = (o[r] ?? 0) + w[k] / 2; } else o[k] = (o[k] ?? 0) + w[k]; } b.W[i] = o; }
    else { mir[i] = b.v(mirror(b.P[i], -1), swap(b.W[i])); b.X[mir[i]].set(b.X[i]); }
  }
  const nF = b.F.length, mirF = new Int32Array(nF).fill(-1);
  for (let fi = 0; fi < nF; fi++) { const f = b.F[fi]; if (f) mirF[fi] = b.f(f.map(v => mir[v]).reverse(), b.T[fi]); }
  const M = (i: number) => mir[i];

  // ===== 4. Schwanz (auf der Mitte) =====
  {
    const { L, corner0 } = openPatch([ringQ[1][7], ringQ[2][7], mirF[ringQ[1][7]], mirF[ringQ[2][7]]]);
    for (const i of L) b.W[i] = mixW(b.W[i], { tail0: 1 }, .3);
    const up0: V3 = [0, 1, 0];
    const tw = (t: number): Wt => { const x = clamp(t * TAIL_N, 0, TAIL_N - 1e-6), i = Math.floor(x), fr = x - i, w: Wt = {}; w['tail' + i] = 1; if (fr < .3 && i > 0) { const k = .5 - fr / .6; w['tail' + (i - 1)] = k; w['tail' + i] = 1 - k; } else if (fr > .7 && i < TAIL_N - 1) { const k = .5 - (1 - fr) / .6; w['tail' + (i + 1)] = k; w['tail' + i] = 1 - k; } return w; };
    let cur = L;
    for (const t of [.035, .11, .22, .36, .5, .64, .78, .9, .97]) { cur = rayRing(cur, frameFrom(tailPoint(t), TAIL_DIR, up0), P.TAIL, 0, t < .05 ? mixW(tw(t), { hips: 1 }, .35) : tw(t)).loop; for (const i of cur) if (Math.abs(b.P[i][0]) < 1e-6) b.P[i][0] = 0; }
    b.cap2x2(cur, corner0, { p: add(tailPoint(1), mul(TAIL_DIR, .022)), w: { ['tail' + (TAIL_N - 1)]: 1 } });
  }
  // ===== 5. Mund: Schnitt entlang der Lippenlinie, Lippen nach innen, Mundraum =====
  {
    const leftUp: number[] = []; for (let k = K_CORNER + 1; k <= K_LAST; k++) leftUp.push(ringV[k][3]);
    leftUp.push(capV[3][1]);
    const cL = ringV[K_CORNER][3], cR = M(cL), mid = capV[3][0];
    const upper = [...leftUp, mid, ...leftUp.map(M).reverse()];
    const lowMap = new Map<number, number>();
    for (const u of upper) { const l = b.v(b.P[u], b.W[u]); b.X[l].set(b.X[u]); lowMap.set(u, l); }
    const lowFaces: number[] = []; for (let k = K_CORNER; k < K_LAST; k++) lowFaces.push(ringQ[k][2]); lowFaces.push(capQ[3][0], capQ[3][1]);
    for (const fi of [...lowFaces, ...lowFaces.map(f => mirF[f])]) b.F[fi] = b.F[fi]!.map(v => lowMap.get(v) ?? v);
    const lower = upper.map(u => lowMap.get(u)!);
    for (const l of lower) { const q = hdInv(b.P[l]); b.P[l] = hd([q[0] * .955, q[1] + .0011, q[2] - .0022]); b.X[l][CH.proj] = 0; }   // Unterlippe liegt knapp hinter der Oberlippe: Mund schließt dicht
    // Kiefer-Kanal: Unterlippe, Kinn, Unterkiefer; nach hinten zur Kehle auslaufend
    const setJaw = (i: number, v: number) => { b.X[i][CH.jaw] = v; b.X[M(i)] && (b.X[M(i)][CH.jaw] = v); };
    for (let k = K_EARB - 1; k <= K_LAST; k++) { const s = k >= K_CORNER ? 1 : [.12, .28, .5, .75][k - (K_EARB - 1)]; for (let j = 0; j <= 2; j++) setJaw(ringV[k][j], s * (k < K_CORNER && j === 2 ? .5 : 1)); }
    for (let c = 0; c < 2; c++) b.X[capV[4][c]][CH.jaw] = 1;
    for (const l of lower) b.X[l][CH.jaw] = 1;
    for (const c of [cL, cR]) b.X[c][CH.jaw] = .5;
    // Mundhöhle: von der Lippenschleife (Mundwinkel -> Oberlippe -> Mundwinkel -> Unterlippe) nach innen: Lippe, Zahnfleisch, Gaumen/Mundboden,
    // die sich auf der Mittellinie treffen; hinten schließt der Rachen. Alles Quads.
    const loop = [cL, ...upper, cR, ...lower.slice().reverse()], n = upper.length, hN = (n - 1) / 2, kind = (i: number) => i === 0 || i === n + 1 ? 0 : i <= n ? 1 : -1;
    const lipQ = loop.map(i => hdInv(b.P[i])), RISE = .0095, DROP = .0075;
    const inner = (sx: number, back: number, up: number, mouth: number) => (i: number, base: number) => {
      const q = lipQ[i], k = kind(i);
      const p: V3 = [q[0] * sx, q[1] + (k > 0 ? RISE : k < 0 ? -DROP : 0) * up, q[2] - back * (k === 0 ? 2 : 1)];
      return { p: hd(p), w: b.W[base], x: { [CH.proj]: 0, [CH.jaw]: k < 0 ? 1 : k > 0 ? 0 : .5, [CH.mouth]: mouth } };
    };
    let cur = b.tube(loop, inner(.965, .002, .12, .5), 1).loop;
    cur = b.tube(cur, inner(.72, .007, .62, 1), 1).loop;
    cur = b.tube(cur, inner(.4, .013, .95, 1), 1).loop;
    const U = (i: number) => cur[i], Lw = (i: number) => cur[2 * n + 2 - i], hw: Wt = { head: 1 };
    const m: number[] = [], f: number[] = [];   // Mittellinie von Gaumen (m) und Mundboden (f), Index 1..hN
    for (let i = 1; i <= hN; i++) {
      const q = lipQ[i];
      m[i] = b.v(hd([0, q[1] + RISE, q[2] - .018]), hw, { [CH.proj]: 0, [CH.mouth]: 1 });
      f[i] = b.v(hd([0, q[1] - DROP, q[2] - .018]), hw, { [CH.proj]: 0, [CH.jaw]: 1, [CH.mouth]: 1 });
    }
    const mm = (i: number) => m[i <= hN ? i : n + 1 - i], ff = (i: number) => f[i <= hN ? i : n + 1 - i];
    for (let i = 1; i < n; i++) {
      if (i === hN) { b.f([U(i), U(i + 1), U(i + 2), m[hN]], 1); b.f([Lw(i + 2), Lw(i + 1), Lw(i), f[hN]], 1); i++; continue; }
      b.f([U(i), U(i + 1), mm(i + 1), mm(i)], 1); b.f([Lw(i + 1), Lw(i), ff(i), ff(i + 1)], 1);
    }
    const qc = lipQ[0], t = b.v(hd([0, qc[1] - .001, qc[2] - .04]), hw, { [CH.proj]: 0, [CH.jaw]: .5, [CH.mouth]: 1 });
    b.f([cur[0], U(1), m[1], t], 1); b.f([m[1], U(n), cur[n + 1], t], 1); b.f([cur[n + 1], Lw(n), f[1], t], 1); b.f([f[1], Lw(1), cur[0], t], 1);
  }

  // ===== 6. aufräumen, prüfen, als Subdivision-Käfig ausgeben =====
  const used = new Int32Array(b.P.length).fill(-1); let nv = 0;
  for (const f of b.F) if (f) for (const v of f) if (used[v] < 0) used[v] = nv++;
  const cage = new Cage(NB, CH.N), mirrorOf = new Int32Array(nv).fill(-1);
  const order: number[] = []; used.forEach((u, i) => { if (u >= 0) order[u] = i; });
  for (const i of order) {
    const w = b.W[i]; let s = 0; for (const k in w) { if (BI[k] === undefined) throw new Error('Knochen fehlt: ' + k); s += w[k]; }
    const wi: Record<number, number> = {}; for (const k in w) wi[BI[k]] = w[k] / s;
    const x: Record<number, number> = {}; b.X[i].forEach((v, c) => { x[c] = v; });
    cage.v(b.P[i], wi, x);
  }
  for (let fi = 0; fi < b.F.length; fi++) { const f = b.F[fi]; if (f) cage.f(f.map(v => used[v]), b.T[fi]); }
  // Symmetrie: zu jeder Ecke die gespiegelte suchen
  const key = (p: number[]) => Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5) + ',' + Math.round(p[2] * 1e5), pos = new Map<string, number[]>();
  cage.A.forEach((a, i) => { const k = key(a); if (!pos.has(k)) pos.set(k, []); pos.get(k)!.push(i); });
  let asym = 0; cage.A.forEach((a, i) => { const m = pos.get(key([-a[0], a[1], a[2]])); if (!m) asym++; else mirrorOf[i] = m[0]; });
  const val = new Int32Array(nv), es = new Set<string>(); let nonQuad = 0;
  for (const F of cage.F) { if (F.v.length !== 4) nonQuad++; for (let k = 0; k < F.v.length; k++) { const a = F.v[k], c = F.v[(k + 1) % F.v.length], e = a < c ? a + ',' + c : c + ',' + a; if (!es.has(e)) { es.add(e); val[a]++; val[c]++; } } }
  const stats: Record<string, number> = { verts: nv, quads: cage.F.length, nonQuad, openOrBadEdges: cage.check(), asymmetric: asym, edges: es.size, euler: nv - es.size + cage.F.length };
  for (let i = 0; i < nv; i++) stats['valence' + val[i]] = (stats['valence' + val[i]] ?? 0) + 1;
  return { cage, stats, mirrorOf };
}

/** Subdivision-Stufe: unterteilen und jede Stufe auf den Sculpt legen (Shrinkwrap mit Gewicht aus Kanal proj) */
export function subdivide(cage: Cage, levels: number): Cage {
  const wrap = (c: Cage) => { const o = 3 + c.nb + CH.proj; for (const a of c.A) { const w = a[o]; if (w > .02) { const p = project([a[0], a[1], a[2]], Math.min(1, w)); a[0] = Math.abs(a[0]) < 1e-9 ? 0 : p[0]; a[1] = p[1]; a[2] = p[2]; } } return c; };
  let c = wrap(cage); for (let i = 0; i < levels; i++) c = wrap(c.subdivide()); return c;
}
