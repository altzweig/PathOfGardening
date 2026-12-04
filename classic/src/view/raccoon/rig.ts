// Waschbär Stufe 3b: Skelett + Kontroll-Rig (03.12.2026).
// Das Skelett kommt aus anatomy.BONES (alle Knochen in der Ruhepose achsparallel). Gesteuert wird nicht Knochen für Knochen,
// sondern über eine Pose aus Reglern wie in einem Animations-Rig:
//  - Becken/Wirbelsäule/Hals/Kopf: FK mit verteilter Biegung
//  - Arme/Beine: Zwei-Knochen-IK mit Polvektor (Ellbogen/Knie), Hand über Finger-/Handflächenrichtung, Fuß mit Abrollen über den Ballen
//  - Unterarm-Drehung über Twist-Knochen, Finger über Curl/Spreizen, Schwanz über Kurve + Welle
//  - Gesicht: Kiefer, Lippen, Mundwinkel, Nase, Brauen/Stirn, Lider, Augen, Wangen, Ohren, Zunge
// solve(Pose) liefert lokale Rotation/Position je Knochen; bake() macht daraus Animationsclips (30 fps).
import * as THREE from 'three';
import { BONES, BI, NB, J, V3, mirror, FINGERS, TAIL_N, HEAD_S, norm, cross, earW, EAR } from './anatomy';
import { EYE_F } from './mesh';

export type Pose = Record<string, number>;
const SIDES: [string, number][] = [['L', 1], ['R', -1]];
const V = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const restP = BONES.map(b => V(b.p)), parentI = BONES.map(b => b.parent ? BI[b.parent] : -1);
const restOff = BONES.map((_, i) => parentI[i] < 0 ? restP[i].clone() : restP[i].clone().sub(restP[parentI[i]]));
const perp = (v: THREE.Vector3, a: THREE.Vector3) => v.clone().addScaledVector(a, -v.dot(a) / a.lengthSq());
/** Polrichtung der Ruhepose: vom Sehnen-Mittelpunkt zum Gelenk */
const restPole = (a: string, m: string, c: string, fallback: V3) => { const A = restP[BI[a]], p = perp(restP[BI[m]].clone().sub(A), restP[BI[c]].clone().sub(A)); return p.length() < 1e-4 ? V(fallback) : p.normalize(); };

/** Ruhepose (T-Pose): alle Regler so, dass jede Knochenrotation die Identität ist */
export const REST: Pose = (() => {
  const P: Pose = { rootX: 0, rootY: 0, rootZ: 0, rootYaw: 0, hipX: 0, hipY: 0, hipZ: 0, hipRx: 0, hipRy: 0, hipRz: 0, spineRx: 0, spineRy: 0, spineRz: 0, chestRx: 0, chestRy: 0, chestRz: 0,
    neckRx: 0, neckRy: 0, neckRz: 0, headRx: 0, headRy: 0, headRz: 0, tailRx: 0, tailRy: 0, tailCurlX: 0, tailCurlY: 0, tailWave: 0, tailPhase: 0,
    jaw: 0, jawSide: 0, lipLow: 0, nosePitch: 0, noseYaw: 0, noseUp: 0, browMid: 0, eyeYaw: 0, eyePitch: 0, tongue: 0, tongueRx: 0 };
  for (const [S, s] of SIDES) {
    const w = mirror(J.wrist, s), b = mirror(J.ball, s), ap = restPole('arm' + S, 'fore' + S, 'hand' + S, [0, 0, -1]), kp = restPole('thigh' + S, 'shin' + S, 'foot' + S, [0, 0, 1]);
    Object.assign(P, { ['arm' + S + 'X']: w[0], ['arm' + S + 'Y']: w[1], ['arm' + S + 'Z']: w[2], ['arm' + S + 'Px']: ap.x, ['arm' + S + 'Py']: ap.y, ['arm' + S + 'Pz']: ap.z, ['arm' + S + 'Root']: 0,
      ['hand' + S + 'Fx']: s, ['hand' + S + 'Fy']: 0, ['hand' + S + 'Fz']: 0, ['hand' + S + 'Nx']: 0, ['hand' + S + 'Ny']: -1, ['hand' + S + 'Nz']: 0, ['hand' + S + 'Auto']: 0,
      ['clav' + S + 'Up']: 0, ['clav' + S + 'Fwd']: 0, ['fing' + S + 'Curl']: 0, ['fing' + S + 'Spread']: 0, ['thumb' + S + 'Curl']: 0,
      ['foot' + S + 'X']: b[0], ['foot' + S + 'Y']: b[1], ['foot' + S + 'Z']: b[2], ['foot' + S + 'Out']: 0, ['foot' + S + 'Pitch']: 0, ['foot' + S + 'Roll']: 0, ['toe' + S + 'Rx']: 0,
      ['knee' + S + 'X']: kp.x, ['knee' + S + 'Y']: kp.y, ['knee' + S + 'Z']: kp.z,
      ['ear' + S + 'Back']: 0, ['ear' + S + 'Out']: 0, ['ear' + S + 'Tip']: 0, ['corner' + S + 'Back']: 0, ['corner' + S + 'Up']: 0, ['snarl' + S]: 0,
      ['browIn' + S]: 0, ['browOut' + S]: 0, ['lidU' + S]: 0, ['lidL' + S]: 0, ['cheek' + S]: 0 });
  }
  return P;
})();
export const KEYS = Object.keys(REST);
/** Pose aus Basis + Änderungen */
export const pose = (base: Pose, ...over: Partial<Pose>[]): Pose => Object.assign({}, base, ...over) as Pose;
export const mixPose = (a: Pose, b: Pose, t: number): Pose => { const o: Pose = {}; for (const k of KEYS) o[k] = a[k] + (b[k] - a[k]) * t; return o; };

export function makeSkeleton() {
  const bones = BONES.map(b => { const o = new THREE.Bone(); o.name = b.n; return o; });
  BONES.forEach((_, i) => { bones[i].position.copy(restOff[i]); if (parentI[i] >= 0) bones[parentI[i]].add(bones[i]); });
  bones[0].updateMatrixWorld(true);   // Ruhepose festhalten, bevor das Skelett seine Bind-Matrizen berechnet
  return { bones, skeleton: new THREE.Skeleton(bones) };
}

export interface Solved { q: THREE.Quaternion[]; t: THREE.Vector3[]; wq: THREE.Quaternion[]; wp: THREE.Vector3[] }
const eul = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const axisQ = (ax: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(ax, a);
/** Rotation, die das Achsenkreuz (a0, r0) auf (a1, r1) dreht (a = Knochenrichtung, r = Bezugsrichtung in der Beugeebene) */
function frameQ(a0: THREE.Vector3, r0: THREE.Vector3, a1: THREE.Vector3, r1: THREE.Vector3) {
  const B = (a: THREE.Vector3, r: THREE.Vector3) => { const x = a.clone().normalize(), y = perp(r, x); if (y.lengthSq() < 1e-10) y.set(0, 0, 1).addScaledVector(x, -x.z); y.normalize(); return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)); };
  return new THREE.Quaternion().setFromRotationMatrix(B(a1, r1).multiply(B(a0, r0).transpose()));
}
/** Zwei-Knochen-IK: Lage des mittleren Gelenks + erreichbares Ziel */
function twoBone(a: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, l1: number, l2: number) {
  const d = target.clone().sub(a); let L = d.length(); const dir = L > 1e-6 ? d.multiplyScalar(1 / L) : new THREE.Vector3(0, -1, 0);
  L = Math.min(Math.max(L, Math.abs(l1 - l2) * 1.02 + 1e-4), (l1 + l2) * .9985);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = perp(pole, dir); if (p.lengthSq() < 1e-8) p = perp(new THREE.Vector3(0, 0, 1), dir); p.normalize();
  return { mid: a.clone().addScaledVector(dir, x).addScaledVector(p, h), end: a.clone().addScaledVector(dir, L), p };
}
const fingerAxis = FINGERS.map(f => V(norm(cross(f.dir, [0, -1, 0]))));

export function solve(P: Pose): Solved {
  const q = BONES.map(() => new THREE.Quaternion()), t = restOff.map(v => v.clone()), wq: THREE.Quaternion[] = new Array(NB), wp: THREE.Vector3[] = new Array(NB);
  const fk = (n: string | number) => { const i = typeof n === 'number' ? n : BI[n], pi = parentI[i]; if (pi < 0 || !wq[pi]) { wq[i] = new THREE.Quaternion(); wp[i] = new THREE.Vector3(); } else { wq[i] = wq[pi].clone().multiply(q[i]); wp[i] = t[i].clone().applyQuaternion(wq[pi]).add(wp[pi]); } return i; };
  const setWorld = (n: string, Q: THREE.Quaternion) => { const i = BI[n]; q[i].copy(wq[parentI[i]]).invert().multiply(Q); fk(i); };
  const loc = (n: string, Q: THREE.Quaternion, dt?: THREE.Vector3) => { const i = BI[n]; q[i].copy(Q); if (dt) t[i].add(dt); return fk(i); };
  const HS = HEAD_S;
  // Root: Bewegung im Raum (wird ausgegeben, der Rest rechnet im Figurenraum)
  fk('root'); q[0].copy(eul(0, P.rootYaw, 0)); t[0].set(P.rootX, P.rootY, P.rootZ);
  // Rumpf
  loc('hips', eul(P.hipRx, P.hipRy, P.hipRz), new THREE.Vector3(P.hipX, P.hipY, P.hipZ));
  loc('spine1', eul(P.spineRx * .3, P.spineRy * .3, P.spineRz * .3)); loc('spine2', eul(P.spineRx * .35, P.spineRy * .35, P.spineRz * .35));
  loc('chest', eul(P.spineRx * .35 + P.chestRx, P.spineRy * .35 + P.chestRy, P.spineRz * .35 + P.chestRz));
  loc('neck', eul(P.neckRx, P.neckRy, P.neckRz)); loc('head', eul(P.headRx, P.headRy, P.headRz));
  // Gesicht
  loc('jaw', eul(P.jaw, P.jawSide, 0)); loc('lipLow', new THREE.Quaternion(), new THREE.Vector3(0, -P.lipLow * .006 * HS, 0));
  loc('tongue', eul(P.tongueRx, 0, 0), new THREE.Vector3(0, P.tongue * .004, P.tongue * .02));
  loc('nose', eul(P.nosePitch, P.noseYaw, 0), new THREE.Vector3(0, P.noseUp * .004 * HS, -P.noseUp * .002 * HS));
  loc('browMid', new THREE.Quaternion(), new THREE.Vector3(0, P.browMid * .006 * HS, P.browMid * .002 * HS));
  for (const [S, s] of SIDES) {
    const u = .0075 * HS, cb = P['corner' + S + 'Back'], cu = P['corner' + S + 'Up'], sn = P['snarl' + S], ck = P['cheek' + S];
    loc('lipCorner' + S, new THREE.Quaternion(), new THREE.Vector3(s * .35 * cb * u, cu * u, -cb * u * 1.2));
    loc('lipU' + S, eul(-sn * .25, 0, 0), new THREE.Vector3(s * .15 * sn * u, sn * u, -.2 * sn * u));
    loc('browIn' + S, new THREE.Quaternion(), new THREE.Vector3(0, P['browIn' + S] * u * 1.4, P['browIn' + S] * u * .4));
    loc('browOut' + S, new THREE.Quaternion(), new THREE.Vector3(0, P['browOut' + S] * u * 1.4, P['browOut' + S] * u * .4));
    loc('cheek' + S, new THREE.Quaternion(), new THREE.Vector3(s * ck * u * .4, ck * u, 0));
    const re = V(norm(cross([0, 1, 0], mirror(EYE_F, s))));
    loc('lidU' + S, axisQ(re, P['lidU' + S] * 1.12 + Math.max(0, P.eyePitch) * .5)); loc('lidL' + S, axisQ(re, -P['lidL' + S] * .42 + Math.min(0, P.eyePitch) * .3));
    loc('eye' + S, eul(P.eyePitch, P.eyeYaw, 0));
    const up = V(mirror(EAR.up, s)), w = V(mirror(earW(), s)); let n = w.clone().cross(up).normalize(); if (n.z < 0) n.negate();
    const aBack = n.clone().cross(up).normalize(), aOut = up.clone().cross(w).normalize();
    loc('ear' + S, axisQ(aBack, P['ear' + S + 'Back']).multiply(axisQ(aOut, P['ear' + S + 'Out']))); loc('earTip' + S, axisQ(aBack, P['ear' + S + 'Tip']));
  }
  // Schwanz: Grundrichtung + gleichmäßige Krümmung + wandernde Welle
  for (let i = 0; i < TAIL_N; i++) loc('tail' + i, eul((i ? 0 : P.tailRx) + P.tailCurlX, (i ? 0 : P.tailRy) + P.tailCurlY + P.tailWave * Math.sin(P.tailPhase - i * .9), 0));
  // Arme
  const chest = BI.chest;
  for (const [S, s] of SIDES) {
    loc('clav' + S, eul(0, -s * P['clav' + S + 'Fwd'], s * P['clav' + S + 'Up']));
    const iA = fk('arm' + S), iF = BI['fore' + S], iH = BI['hand' + S], root = P['arm' + S + 'Root'] > .5;
    const toW = (v: THREE.Vector3, point: boolean) => root ? v : point ? v.sub(restP[chest]).applyQuaternion(wq[chest]).add(wp[chest]) : v.applyQuaternion(wq[chest]);
    const tgt = toW(new THREE.Vector3(P['arm' + S + 'X'], P['arm' + S + 'Y'], P['arm' + S + 'Z']), true), pole = toW(new THREE.Vector3(P['arm' + S + 'Px'], P['arm' + S + 'Py'], P['arm' + S + 'Pz']), false);
    const a0 = restP[iF].clone().sub(restP[iA]), f0 = restP[iH].clone().sub(restP[iF]), r0 = restPole('arm' + S, 'fore' + S, 'hand' + S, [0, 0, -1]);
    const ik = twoBone(wp[iA], tgt, pole, a0.length(), f0.length());
    setWorld('arm' + S, frameQ(a0, r0, ik.mid.clone().sub(wp[iA]), ik.p));
    const Qf = frameQ(f0, r0, ik.end.clone().sub(ik.mid), ik.p); setWorld('fore' + S, Qf);
    let Qh: THREE.Quaternion;
    if (P['hand' + S + 'Auto'] > .5) Qh = Qf.clone();
    else Qh = frameQ(new THREE.Vector3(s, 0, 0), new THREE.Vector3(0, -1, 0), toW(new THREE.Vector3(P['hand' + S + 'Fx'], P['hand' + S + 'Fy'], P['hand' + S + 'Fz']), false), toW(new THREE.Vector3(P['hand' + S + 'Nx'], P['hand' + S + 'Ny'], P['hand' + S + 'Nz']), false));
    // Unterarm-Drehung: halber Twist der Hand um die Unterarmachse geht auf den Twist-Knochen
    const rel = Qf.clone().invert().multiply(Qh), ax = f0.clone().normalize(), d = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z;
    const tw = new THREE.Quaternion(ax.x * d, ax.y * d, ax.z * d, rel.w); if (tw.lengthSq() < 1e-8) tw.identity(); else tw.normalize(); if (tw.w < 0) { tw.x = -tw.x; tw.y = -tw.y; tw.z = -tw.z; tw.w = -tw.w; }
    loc('foreTw' + S, new THREE.Quaternion().slerp(tw, .5)); setWorld('hand' + S, Qh);
    const curl = P['fing' + S + 'Curl'], sp = P['fing' + S + 'Spread'], th = P['thumb' + S + 'Curl'];
    FINGERS.forEach((_, i) => {
      const ax = fingerAxis[i].clone(); if (s < 0) { ax.y = -ax.y; ax.z = -ax.z; }
      const c = i === 0 ? th : curl * (1 + (i - 2) * .06);
      loc('f' + i + 'a' + S, axisQ(new THREE.Vector3(0, 1, 0), s * (i - 2) * sp * .22).multiply(axisQ(ax, c * 1.15))); loc('f' + i + 'b' + S, axisQ(ax, c * 1.45));
    });
  }
  // Beine
  for (const [S, s] of SIDES) {
    const iT = fk('thigh' + S), iS = BI['shin' + S], iFo = BI['foot' + S], iTo = BI['toe' + S];
    const pitch = P['foot' + S + 'Pitch'], Qfoot = eul(pitch, s * P['foot' + S + 'Out'], s * P['foot' + S + 'Roll']);
    const ball = new THREE.Vector3(P['foot' + S + 'X'], P['foot' + S + 'Y'], P['foot' + S + 'Z']), ank = restP[iFo].clone().sub(restP[iTo]).applyQuaternion(Qfoot).add(ball);
    const a0 = restP[iS].clone().sub(restP[iT]), s0 = restP[iFo].clone().sub(restP[iS]), r0 = restPole('thigh' + S, 'shin' + S, 'foot' + S, [0, 0, 1]);
    const ik = twoBone(wp[iT], ank, new THREE.Vector3(P['knee' + S + 'X'], P['knee' + S + 'Y'], P['knee' + S + 'Z']), a0.length(), s0.length());
    setWorld('thigh' + S, frameQ(a0, r0, ik.mid.clone().sub(wp[iT]), ik.p)); setWorld('shin' + S, frameQ(s0, r0, ik.end.clone().sub(ik.mid), ik.p));
    setWorld('foot' + S, Qfoot); loc('toe' + S, eul((pitch > 0 ? -pitch : 0) + P['toe' + S + 'Rx'], 0, 0));
  }
  return { q, t, wq, wp };
}
export function applyPose(bones: THREE.Bone[], P: Pose) { const s = solve(P); for (let i = 0; i < NB; i++) { bones[i].quaternion.copy(s.q[i]); bones[i].position.copy(s.t[i]); } return s; }

/** Pose-Funktion -> Animationsclip (alle Knochen, 30 fps). Spuren, die durchgehend in Ruhe sind, entfallen. */
export function bake(name: string, dur: number, fn: (t: number) => Pose, fps = 30): THREE.AnimationClip {
  const n = Math.max(1, Math.round(dur * fps)), times = new Float32Array(n + 1), Q = BONES.map(() => new Float32Array((n + 1) * 4)), T = BONES.map(() => new Float32Array((n + 1) * 3));
  for (let f = 0; f <= n; f++) {
    const tt = f / n * dur, s = solve(fn(tt)); times[f] = tt;
    for (let i = 0; i < NB; i++) {
      const q = s.q[i]; if (f > 0) { const o = (f - 1) * 4, a = Q[i]; if (a[o] * q.x + a[o + 1] * q.y + a[o + 2] * q.z + a[o + 3] * q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); }
      Q[i].set([q.x, q.y, q.z, q.w], f * 4); T[i].set([s.t[i].x, s.t[i].y, s.t[i].z], f * 3);
    }
  }
  const tracks: THREE.KeyframeTrack[] = [];
  for (let i = 0; i < NB; i++) {
    let rq = false, rt = false;
    for (let f = 0; f <= n && !(rq && rt); f++) {
      if (Math.abs(Q[i][f * 4]) + Math.abs(Q[i][f * 4 + 1]) + Math.abs(Q[i][f * 4 + 2]) > 1e-5) rq = true;
      if (Math.abs(T[i][f * 3] - restOff[i].x) + Math.abs(T[i][f * 3 + 1] - restOff[i].y) + Math.abs(T[i][f * 3 + 2] - restOff[i].z) > 1e-6) rt = true;
    }
    if (rq) tracks.push(new THREE.QuaternionKeyframeTrack(BONES[i].n + '.quaternion', times as any, Q[i] as any));
    if (rt) tracks.push(new THREE.VectorKeyframeTrack(BONES[i].n + '.position', times as any, T[i] as any));
  }
  if (!tracks.length) tracks.push(new THREE.QuaternionKeyframeTrack('root.quaternion', times as any, Q[0] as any));   // reine Ruhepose: eine Spur, damit der Clip abspielbar ist
  return new THREE.AnimationClip(name, dur, tracks);
}
