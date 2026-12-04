// Waschbär Stufe 4: Posen und Animationen (03.12.2026). Alles baut auf der Grundhaltung STAND auf (aufrecht auf zwei Beinen,
// runder Rücken, Arme angewinkelt vor der Brust). Clips sind Pose-Funktionen über die Zeit und werden mit rig.bake() gebacken.
import type * as THREE from 'three';
import { Pose, REST, pose, mixPose, bake } from './rig';

/** Regler für beide Seiten setzen: side('fingCurl', .4) -> fingLCurl + fingRCurl (S im Namen = Seite) */
export const both = (o: Record<string, number>): Pose => { const r: Pose = {}; for (const k in o) { r[k.replace('#', 'L')] = o[k]; r[k.replace('#', 'R')] = o[k]; } return r; };
/** Arm setzen: Handgelenk (x zur Seite), Ellbogen-Pol, Fingerrichtung, Handflächenrichtung; für rechts wird x gespiegelt */
export function arm(S: 'L' | 'R', w: number[], p: number[], f: number[], n: number[]): Pose {
  const s = S === 'L' ? 1 : -1;
  return { ['arm' + S + 'X']: s * w[0], ['arm' + S + 'Y']: w[1], ['arm' + S + 'Z']: w[2], ['arm' + S + 'Px']: s * p[0], ['arm' + S + 'Py']: p[1], ['arm' + S + 'Pz']: p[2],
    ['hand' + S + 'Fx']: s * f[0], ['hand' + S + 'Fy']: f[1], ['hand' + S + 'Fz']: f[2], ['hand' + S + 'Nx']: s * n[0], ['hand' + S + 'Ny']: n[1], ['hand' + S + 'Nz']: n[2] };
}
export const arms = (w: number[], p: number[], f: number[], n: number[]): Pose => ({ ...arm('L', w, p, f, n), ...arm('R', w, p, f, n) });
/** Fuß setzen: Ballen (x zur Seite), Zehen nach außen, Fersenhub */
export function foot(S: 'L' | 'R', b: number[], out = 0, pitch = 0, knee?: number[]): Pose {
  const s = S === 'L' ? 1 : -1, o: Pose = { ['foot' + S + 'X']: s * b[0], ['foot' + S + 'Y']: b[1], ['foot' + S + 'Z']: b[2], ['foot' + S + 'Out']: out, ['foot' + S + 'Pitch']: pitch };
  if (knee) { o['knee' + S + 'X'] = s * knee[0]; o['knee' + S + 'Y'] = knee[1]; o['knee' + S + 'Z'] = knee[2]; }
  return o;
}

/** Grundhaltung: steht aufrecht, Becken leicht gekippt, Rücken rund, Kopf nach vorn, Arme locker angewinkelt */
export const STAND: Pose = pose(REST,
  { hipY: -.014, hipZ: -.012, hipRx: .1, spineRx: .3, neckRx: -.2, headRx: -.1, tailRx: -.34, tailCurlX: .075 },
  arms([.062, .462, .128], [.42, -.45, -.8], [-.1, -.86, .5], [-.2, -.48, -.85]),
  both({ 'fing#Curl': .46, 'thumb#Curl': .35, 'fing#Spread': -.1, 'clav#Fwd': .14, 'lidU#': .06 }),
  foot('L', [.084, .018, .066], .24, 0, [.24, 0, 1]), foot('R', [.084, .018, .066], .24, 0, [.24, 0, 1]));

/** Testposen für das Rig (Bewegungsumfang Körper + Gesicht) */
export const TESTS: Record<string, Pose> = {
  tpose: REST,
  stand: STAND,
  armsDown: pose(REST, arms([.135, .37, .0], [.3, 0, -1], [0, -1, 0], [-1, 0, 0])),
  armsFwd: pose(REST, arms([.085, .6, .245], [.6, -.8, 0], [0, 0, 1], [0, -1, 0])),
  armsUp: pose(REST, arms([.13, .84, .0], [1, 0, -.4], [0, 1, 0], [-1, 0, 0]), both({ 'clav#Up': .35 })),
  elbow: pose(REST, arms([.2, .7, .06], [.3, -1, -.2], [-.6, .7, .3], [-.7, -.6, -.2])),
  hug: pose(REST, arms([.02, .52, .16], [.8, -.5, -.3], [-.9, -.1, .3], [-.2, .1, -.95]), both({ 'clav#Fwd': .3, 'fing#Curl': .5, 'thumb#Curl': .4 })),
  squat: pose(STAND, { hipY: -.13, hipZ: -.05, hipRx: .35, spineRx: .5, neckRx: -.45, headRx: -.3 }, foot('L', [.11, .018, .07], .3, 0, [.5, 0, 1]), foot('R', [.11, .018, .07], .3, 0, [.5, 0, 1])),
  step: pose(STAND, foot('L', [.09, .018, .2], .1, -.35), foot('R', [.09, .018, -.08], .1, .7), { hipY: -.03, hipRy: -.2, spineRy: .3 }),
  kick: pose(STAND, foot('L', [.1, .26, .26], .1, -.5, [.3, .5, 1]), { hipRx: -.05, spineRx: .15 }),
  twist: pose(STAND, { spineRy: .7, spineRz: .15, neckRy: .3, headRy: .45, headRz: .2 }),
  bow: pose(STAND, { spineRx: 1.0, hipRx: .35, neckRx: -.5, headRx: -.3, tailRx: .2 }),
  lean: pose(STAND, { spineRz: .45, hipRz: .12, headRz: -.25, hipX: .03 }),
  fist: pose(REST, both({ 'fing#Curl': 1, 'thumb#Curl': 1 })),
  spread: pose(REST, both({ 'fing#Spread': 1 })),
  tailUp: pose(REST, { tailRx: .7, tailCurlX: .22, tailCurlY: .12 }),
  tailSide: pose(REST, { tailRy: .5, tailWave: .35, tailPhase: 1.2 }),
  jaw: pose(REST, { jaw: .55, tongue: .3 }),
  blink: pose(REST, both({ 'lidU#': 1, 'lidL#': 1 })),
  halfBlink: pose(REST, both({ 'lidU#': .5, 'lidL#': .3 })),
  snarl: pose(REST, { jaw: .3, noseUp: 1, nosePitch: -.25, browMid: -1 }, both({ 'snarl#': 1, 'browIn#': -1, 'browOut#': -.3, 'lidL#': .5, 'ear#Back': .9, 'corner#Back': .6, 'corner#Up': .5, 'cheek#': 1 })),
  surprise: pose(REST, { jaw: .2, browMid: 1 }, both({ 'browIn#': 1, 'browOut#': 1, 'lidU#': -.25, 'ear#Back': -.25 })),
  shyFace: pose(REST, { browMid: .5, headRz: .25, headRx: .15, eyePitch: -.25 }, both({ 'browIn#': 1, 'browOut#': -.7, 'lidU#': .25, 'ear#Back': .5, 'ear#Out': .5, 'corner#Back': .3, 'corner#Up': .5 })),
  earsBack: pose(REST, both({ 'ear#Back': 1.1, 'ear#Tip': .4 })),
  earsOut: pose(REST, both({ 'ear#Out': .8 })),
  lookL: pose(REST, { eyeYaw: .55 }), lookR: pose(REST, { eyeYaw: -.55 }), lookUp: pose(REST, { eyePitch: -.4 }), lookDown: pose(REST, { eyePitch: .45 }),
  smile: pose(REST, both({ 'corner#Back': 1, 'corner#Up': 1, 'cheek#': 1, 'lidL#': .35 })),
  nose: pose(REST, { noseYaw: .35, noseUp: .6 }),
  head: pose(REST, { headRy: .8, neckRy: .4, headRx: .2 }),
};

// ====================== Animationen ======================

const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const sm = (u: number) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
type Ease = 's' | 'i' | 'o' | 'l';
type Key = [number, Pose, Ease?];
/** Schlüsselposen mit Ein-/Ausblenden: s = weich (Standard), i = beschleunigt, o = bremst, l = linear */
function seq(t: number, keys: Key[]): Pose {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) if (t <= keys[i + 1][0]) {
    const [t0, a] = keys[i], [t1, b, e] = keys[i + 1]; let u = (t - t0) / (t1 - t0);
    u = e === 'l' ? u : e === 'i' ? u * u : e === 'o' ? 1 - (1 - u) * (1 - u) : sm(u); return mixPose(a, b, u);
  }
  return keys[keys.length - 1][1];
}
/** Wertkurve aus Stützpunkten (weich) */
function curve(t: number, k: [number, number][]) { if (t <= k[0][0]) return k[0][1]; for (let i = 0; i < k.length - 1; i++) if (t <= k[i + 1][0]) return k[i][1] + (k[i + 1][1] - k[i][1]) * sm((t - k[i][0]) / (k[i + 1][0] - k[i][0])); return k[k.length - 1][1]; }
/** kurzer Impuls 0 -> 1 -> 0 ab t0: auf in a, halten h, ab in d */
const pulse = (t: number, t0: number, a: number, h: number, d: number) => { const u = t - t0; return u <= 0 ? 0 : u < a ? sm(u / a) : u < a + h ? 1 : u < a + h + d ? 1 - sm((u - a - h) / d) : 0; };
const blink = (t: number, t0: number, slow = 1) => pulse(t, t0, .06 * slow, .035 * slow, .13 * slow);
const lids = (P: Pose, b: number) => { P.lidUL = P.lidUR = Math.min(1, P.lidUL + (1 - P.lidUL) * b); P.lidLL = P.lidLR = Math.min(1, P.lidLL + (.9 - P.lidLL) * b); };

// ---------- Gangarten ----------
const BALL_Y = .018, FOOT_L = .105;
interface Gait { zc: number; zF: number; zB: number; lift: number; stance: number; x: number; out: number; strike: number; push: number; roll?: number; knee?: number[] }
/** Fußbahn eines Schritts: ph 0 = Aufsetzen; Standphase mit Abrollen (Ferse -> Ballen), Schwungphase mit Anheben */
function stepFoot(S: 'L' | 'R', ph: number, o: Gait): Pose {
  ph = ((ph % 1) + 1) % 1; let z: number, y = BALL_Y, pitch: number; const roll = o.roll ?? .15;
  if (ph < o.stance) { const u = ph / o.stance; z = o.zF + (o.zB - o.zF) * u; pitch = u < roll ? -o.strike * (1 - u / roll) : u > .55 ? o.push * sm((u - .55) / .45) : 0; }
  else { const u = (ph - o.stance) / (1 - o.stance); z = o.zB + (o.zF - o.zB) * (sm(u) * .75 + u * .25); y += o.lift * Math.pow(sin(Math.PI * u), .85); pitch = o.push + (-o.strike - o.push) * sm(u * 1.15); }
  if (pitch < 0) y += sin(-pitch) * FOOT_L;
  return foot(S, [o.x, y, o.zc + z], o.out, pitch, o.knee ?? [.3, 0, 1]);
}
const W: Gait = { zc: .05, zF: .085, zB: -.075, lift: .04, stance: .6, x: .08, out: .18, knee: [.24, 0, 1], strike: .28, push: .6 };
function walk(t: number): Pose {
  const ph = t / 1.0, a = TAU * ph, s = sin(a - TAU * .05), P = pose(STAND, stepFoot('L', ph, W), stepFoot('R', ph + .5, W));
  P.hipY = -.022 - .009 * cos(2 * a - TAU * .16); P.hipX = .02 * s; P.hipRz = .05 * s; P.hipRy = -.13 * cos(a);
  P.spineRy = .2 * cos(a); P.spineRz = -.075 * s; P.spineRx += .03 + .012 * cos(2 * a); P.headRy = -.06 * cos(a); P.headRz = .025 * s; P.headRx += .02 * cos(2 * a + .6);
  P.armLZ -= .05 * cos(a); P.armRZ += .05 * cos(a); P.armLY += .012 * cos(2 * a) - .012 * cos(a); P.armRY += .012 * cos(2 * a) + .012 * cos(a);
  P.fingLCurl += .06 * cos(a + 1); P.fingRCurl -= .06 * cos(a + 1);
  P.tailRy = -.13 * cos(a - .7); P.tailWave = .17; P.tailPhase = a - 1.3; P.tailRx += .04 * cos(2 * a - 1.2);
  P.earLTip = P.earRTip = .07 * cos(2 * a - 1.4);
  lids(P, blink(t, .62));
  return P;
}
const RN: Gait = { zc: .02, zF: .14, zB: -.14, lift: .11, stance: .36, x: .075, out: .06, strike: .08, push: .95, knee: [.15, 0, 1] };
function run(t: number): Pose {
  const T = .5, ph = t / T, a = TAU * ph, s = sin(a - TAU * .08), P = pose(STAND, stepFoot('L', ph, RN), stepFoot('R', ph + .5, RN));
  P.hipY = -.03 - .02 * cos(2 * a - TAU * .36); P.hipZ = -.02; P.hipX = .012 * s; P.hipRz = .06 * s; P.hipRy = -.2 * cos(a); P.hipRx = .26;
  P.spineRx = .5 + .04 * cos(2 * a - 1); P.spineRy = .34 * cos(a); P.spineRz = -.08 * s; P.neckRx = -.42; P.headRx = -.24 + .03 * cos(2 * a); P.headRy = -.1 * cos(a);
  Object.assign(P, arm('L', [.1, .5 + .03 * cos(a), .1 - .1 * cos(a)], [.6, -.1, -.8], [-.1, -.55 - .3 * cos(a), .8], [-.3, -.75, -.55]), arm('R', [.1, .5 - .03 * cos(a), .1 + .1 * cos(a)], [.6, -.1, -.8], [-.1, -.55 + .3 * cos(a), .8], [-.3, -.75, -.55]));
  P.fingLCurl = P.fingRCurl = .55; P.thumbLCurl = P.thumbRCurl = .4; P.clavLFwd = .12 - .2 * cos(a); P.clavRFwd = .12 + .2 * cos(a);
  P.tailRx = .12 + .1 * cos(2 * a - 2); P.tailCurlX = .05; P.tailRy = -.16 * cos(a - .9); P.tailWave = .24; P.tailPhase = a - 1.6;
  P.earLBack = P.earRBack = .55 + .12 * cos(2 * a - 1); P.earLTip = P.earRTip = .2; P.jaw = .1; P.browInL = P.browInR = -.3;
  return P;
}
/** geduckte Haltung: tief in den Knien, Rumpf weit vorgebeugt, Kopf waagerecht nach vorn, Hände vor der Brust */
export const CROUCH: Pose = pose(STAND, { hipY: -.1, hipZ: -.035, hipRx: .46, spineRx: .5, neckRx: -.52, headRx: -.34, tailRx: -.52, tailCurlX: .05 },
  arms([.066, .5, .15], [.5, -.4, -.7], [-.1, .1, 1], [-.2, -.97, .15]), both({ 'fing#Curl': .4, 'thumb#Curl': .3, 'fing#Spread': .2, 'clav#Fwd': .25, 'ear#Back': -.2 }),
  foot('L', [.096, .018, .07], .26, 0, [.34, 0, 1]), foot('R', [.096, .018, .07], .26, 0, [.34, 0, 1]));
function crouch(t: number): Pose {
  const T = 5, w = TAU * t / T, br = sin(2 * w), P = pose(CROUCH);
  P.spineRx -= .014 * br; P.hipY += .002 * br; P.hipX = .008 * sin(w);
  const look = curve(t, [[0, 0], [.5, 0], [1.2, .35], [2.2, .35], [3.0, -.3], [4.0, -.3], [4.7, 0], [5, 0]]);
  P.headRy = look; P.neckRy = look * .5; P.eyeYaw = look * .5; P.spineRy = look * .2;
  P.earLBack = -.2 + .5 * pulse(t, 1.5, .05, .04, .12); P.earRBack = -.2 + .5 * pulse(t, 3.3, .05, .04, .12);
  P.noseUp = .5 * pulse(t, 2.3, .06, .02, .1) + .5 * pulse(t, 2.55, .06, .02, .1); P.tailWave = .06; P.tailPhase = w * 2;
  lids(P, blink(t, 1.0) + blink(t, 4.2));
  return P;
}
const SN: Gait = { zc: .05, zF: .1, zB: -.06, lift: .075, stance: .68, x: .092, out: .22, strike: -.4, push: .5, roll: .3, knee: [.34, 0, 1] };
function sneak(t: number): Pose {
  const T = 1.9, ph = t / T, a = TAU * ph, s = sin(a - TAU * .06), P = pose(CROUCH, stepFoot('L', ph, SN), stepFoot('R', ph + .5, SN));
  P.hipY = -.105 - .008 * cos(2 * a - TAU * .2); P.hipX = .026 * s; P.hipRz = .045 * s; P.hipRy = -.14 * cos(a);
  P.spineRy = .2 * cos(a); P.spineRz = -.07 * s; P.spineRx += .03 * cos(2 * a - 1);
  P.headRy = .22 * sin(a + .4) - .06 * cos(a); P.eyeYaw = .3 * sin(a + .9); P.headRz = .03 * s; P.neckRy = .1 * sin(a + .4);
  P.armLZ -= .045 * cos(a); P.armRZ += .045 * cos(a); P.armLY += .02 * cos(a); P.armRY -= .02 * cos(a); P.fingLCurl = .4 + .1 * cos(a); P.fingRCurl = .4 - .1 * cos(a);
  P.tailRy = -.1 * cos(a - .8); P.tailWave = .07; P.tailPhase = a * 2 - 1; P.earLBack = -.2 + .45 * pulse(ph, .3, .03, .02, .07); P.earRBack = -.2 + .45 * pulse(ph, .78, .03, .02, .07);
  lids(P, blink(t, 1.2));
  return P;
}

// ---------- Stehen ----------
function idle(t: number): Pose {
  const T = 6, w = TAU * t / T, br = sin(2 * w), P = pose(STAND);
  P.spineRx -= .02 * br; P.chestRx = -.012 * br; P.hipY += .0016 * br; P.clavLUp = P.clavRUp = .03 + .03 * br; P.neckRx += .014 * br; P.armLY += .003 * br; P.armRY += .003 * br;
  P.hipX = .011 * sin(w); P.hipRz = .028 * sin(w); P.spineRz = -.034 * sin(w); P.hipRy = .03 * sin(w + .6); P.spineRy = -.03 * sin(w + .6);
  const look = curve(t, [[0, 0], [.7, 0], [1.3, .26], [2.8, .26], [3.5, -.14], [4.7, -.14], [5.5, 0], [6, 0]]), nod = curve(t, [[0, 0], [2.9, 0], [3.4, .08], [4.6, .06], [5.4, 0], [6, 0]]);
  P.headRy = look; P.neckRy = look * .45; P.eyeYaw = curve(t + .12, [[0, 0], [.7, 0], [1.3, .22], [2.8, .16], [3.5, -.12], [4.7, -.08], [5.5, 0], [6.2, 0]]); P.headRx += nod; P.headRz = look * .12;
  lids(P, blink(t, 1.15) + blink(t, 3.4) + blink(t, 5.05));
  P.earLBack = .55 * pulse(t, 2.15, .05, .03, .14); P.earRBack = .45 * pulse(t, 4.25, .05, .03, .14) + .3 * pulse(t, 2.3, .05, .03, .14); P.earLOut = .2 * pulse(t, 4.3, .08, .1, .2);
  P.noseUp = .6 * pulse(t, .25, .06, .02, .09) + .6 * pulse(t, .48, .06, .02, .09) + .5 * pulse(t, 3.8, .06, .02, .09); P.noseYaw = .12 * sin(w * 9) * pulse(t, .2, .1, .4, .2);
  P.tailRy = .1 * sin(w - .5); P.tailWave = .11; P.tailPhase = w - 1.2; P.tailCurlX += .012 * sin(2 * w + 1);
  P.fingLCurl += .05 * sin(w * 2 + 1) + .12 * pulse(t, 4.9, .15, .1, .3); P.fingRCurl += .05 * sin(w * 2 + 2.4) + .1 * pulse(t, 1.9, .15, .1, .3);
  return P;
}
/** verlegen: Füße nach innen, Hände ineinander gelegt, Kopf schräg, schaut von unten in die Kamera und blinzelt */
export const SHY: Pose = pose(STAND, { hipY: -.02, hipRx: .07, spineRx: .36, neckRx: -.16, headRx: .1, headRz: .24, headRy: -.08, neckRz: .05, eyePitch: -.36, eyeYaw: .1, browMid: .5, tailRx: -.3, tailCurlY: .2, tailCurlX: .11 },
  arm('L', [.036, .447, .15], [.85, -.45, -.25], [-.84, -.5, .2], [.1, .2, -.97]), arm('R', [.036, .436, .163], [.85, -.45, -.25], [-.84, -.5, .2], [.1, .2, -.97]),
  both({ 'fing#Curl': .55, 'thumb#Curl': .45, 'fing#Spread': -.2, 'clav#Up': .28, 'clav#Fwd': .36, 'browIn#': 1, 'browOut#': -.55, 'ear#Back': .45, 'ear#Out': .4, 'corner#Up': .45, 'corner#Back': .25, 'cheek#': .4, 'lidU#': .16 }),
  foot('L', [.072, .018, .07], -.34, 0, [.02, 0, 1]), foot('R', [.072, .018, .07], -.34, 0, [.02, 0, 1]));
function shy(t: number): Pose {
  const T = 6, w = TAU * t / T, br = sin(2 * w), P = pose(SHY);
  P.spineRx -= .016 * br; P.clavLUp += .03 * br; P.clavRUp += .03 * br; P.hipY += .0015 * br;
  P.spineRy = .09 * sin(w); P.hipRy = -.05 * sin(w); P.hipX = .007 * sin(w + .5); P.spineRz = .03 * sin(w + .5); P.headRz += .05 * sin(w + 1) - .1 * pulse(t, 2.1, .3, .5, .4); P.headRy += -.05 * sin(w);
  // Blick: weicht kurz verlegen zur Seite/unten aus und kommt zurück in die Kamera
  const away = pulse(t, 2.0, .18, .55, .25); P.eyeYaw += -.42 * away; P.eyePitch += .3 * away; P.headRx += .07 * away; P.headRy += -.1 * away;
  lids(P, blink(t, .55) + blink(t, .82) + blink(t, 3.3, 2.2) + blink(t, 4.75) + blink(t, 5.0));
  // scharrt verlegen mit dem linken Fuß, Zehen wippen
  const sc = pulse(t, 3.6, .2, .9, .3); P.footLPitch = .38 * sc; P.footLOut = -.34 + .16 * sc * sin((t - 3.6) * TAU * 1.6); P.footLZ += .012 * sc; P.toeRRx = -.25 * pulse(t, 1.2, .12, .1, .2) - .25 * pulse(t, 5.3, .12, .1, .2);
  P.fingLCurl += .07 * sin(w * 3); P.fingRCurl += .07 * sin(w * 3 + 2); P.armRY += .004 * sin(w * 3 + 1);
  P.earLBack += .25 * pulse(t, 2.05, .08, .5, .3); P.earRBack += .25 * pulse(t, 2.05, .08, .5, .3); P.earLOut += .15 * sin(w * 2);
  P.tailCurlY = .2 + .06 * sin(w); P.tailWave = .09; P.tailPhase = 2 * w; P.noseUp = .4 * pulse(t, 1.5, .06, .02, .1);
  P.cornerLUp += .25 * pulse(t, 2.9, .3, .8, .5); P.cornerRUp += .25 * pulse(t, 2.9, .3, .8, .5);
  return P;
}

// ---------- Angriffe ----------
const ANGRY = both({ 'snarl#': 1, 'browIn#': -1, 'browOut#': -.35, 'ear#Back': .95, 'ear#Tip': .3, 'corner#Back': .5, 'cheek#': .8, 'lidL#': .4, 'fing#Spread': 1, 'fing#Curl': .18, 'thumb#Curl': .15 });
const FIERCE: Pose = { ...ANGRY, noseUp: 1, nosePitch: -.2, browMid: -1, jaw: .32 };
/** Kampfhaltung als Ausgangspunkt */
const GUARD: Pose = pose(STAND, { hipY: -.035, hipRx: .16, spineRx: .4, neckRx: -.3, headRx: -.16, tailRx: -.1 }, arms([.09, .5, .14], [.8, -.3, -.5], [-.1, -.3, .95], [-.25, -.9, -.35]), both({ 'fing#Spread': .7, 'fing#Curl': .25, 'ear#Back': .4, 'browIn#': -.5 }),
  foot('L', [.1, .018, .09], .22, 0, [.35, 0, 1]), foot('R', [.1, .018, .04], .22, 0, [.35, 0, 1]));
/** Doppelschlag: rechte Pranke, dann linke; Ausholen -> Schlag aus der Rumpfdrehung -> Durchschwingen -> zurück */
function swipe2(t: number): Pose {
  const wind = (S: 'L' | 'R') => arm(S, [.2, .69, -.03], [.9, .3, -.5], [.35, .8, .5], [.3, -.5, .8]), hit = (S: 'L' | 'R') => arm(S, [-.03, .5, .3], [.9, .2, .1], [-.75, -.3, .6], [-.4, -.75, -.5]),
    thru = (S: 'L' | 'R') => arm(S, [-.13, .38, .19], [.8, .3, -.3], [-.8, -.55, .1], [-.2, -.5, -.85]), guard = (S: 'L' | 'R') => arm(S, [.07, .52, .15], [.8, -.3, -.5], [-.1, -.3, .95], [-.25, -.9, -.35]);
  const base = pose(GUARD, FIERCE);
  const k: Key[] = [[0, STAND], [.1, GUARD],
    [.24, pose(base, { spineRy: -.5, hipRy: -.16, spineRz: .08, hipZ: -.03, hipX: -.015, spineRx: .3, headRy: .42, neckRy: .12, tailRy: -.2, jaw: .45 }, wind('R'), guard('L'), { clavRUp: .45 })],
    [.33, pose(base, { spineRy: .42, hipRy: .2, spineRx: .5, hipZ: .03, hipX: .015, headRy: -.3, tailRy: .35, tailCurlY: .1, jaw: .2, footRPitch: .45 }, hit('R'), guard('L'), { clavRFwd: .5, fingRCurl: .3 }), 'i'],
    [.42, pose(base, { spineRy: .62, hipRy: .26, spineRx: .56, hipZ: .035, hipX: .02, headRy: -.45, tailRy: .45, tailCurlY: .14, footRPitch: .5 }, thru('R'), wind('L'), { clavLUp: .45, clavRFwd: .3, jaw: .45 }), 'o'],
    [.5, pose(base, { spineRy: .56, hipRy: .2, spineRx: .42, hipZ: .0, headRy: -.42, tailRy: .3, footRPitch: .2, jaw: .45 }, thru('R'), wind('L'), { clavLUp: .5 })],
    [.59, pose(base, { spineRy: -.42, hipRy: -.2, spineRx: .5, hipZ: .03, hipX: -.015, headRy: .3, tailRy: -.35, tailCurlY: -.1, jaw: .2, footLPitch: .45 }, hit('L'), guard('R'), { clavLFwd: .5, fingLCurl: .3 }), 'i'],
    [.69, pose(base, { spineRy: -.64, hipRy: -.26, spineRx: .58, hipZ: .035, hipX: -.02, headRy: .46, tailRy: -.46, tailCurlY: -.14, footLPitch: .5 }, thru('L'), guard('R'), { clavLFwd: .3 }), 'o'],
    [.86, pose(base, { spineRy: -.4, hipRy: -.14, spineRx: .46, headRy: .28, tailRy: -.1, jaw: .15 }, thru('L'), guard('R'))],
    [1.1, pose(GUARD, { spineRy: .05, tailRy: .08 })], [1.35, STAND]];
  return seq(t, k);
}
/** Schnappen: dreimal hintereinander; Maul auf beim Zurücknehmen, Vorstoß aus Hals und Rumpf, Zuschnappen, Rückfedern */
function bite(t: number): Pose {
  const base = pose(GUARD, ANGRY, { spineRx: .46, hipRx: .2, noseUp: .8, browMid: -1 });
  const open = (side: number) => pose(base, { jaw: .62, neckRx: -.42, headRx: -.3, spineRx: .36, hipZ: -.02, headRy: .16 * side, headRz: -.12 * side, noseUp: 1, nosePitch: -.25, tongue: .2, lipLow: .6 }),
    snap = (side: number) => pose(base, { jaw: -.02, neckRx: .1, headRx: .05, spineRx: .64, hipZ: .035, hipY: -.05, headRy: -.1 * side, headRz: .1 * side, spineRy: -.08 * side, noseUp: .5, tailRx: .15 }, both({ 'clav#Fwd': .35, 'lidU#': .35 })),
    back = (side: number) => pose(base, { jaw: .12, neckRx: -.2, headRx: -.12, spineRx: .48, headRy: .05 * side });
  const k: Key[] = [[0, STAND], [.14, base]];
  [.3, .64, .98].forEach((ti, i) => { const s = i % 2 ? -1 : 1; k.push([ti - .04, open(s), 'o'], [ti + .025, snap(s), 'i'], [ti + .07, snap(s)], [ti + .17, back(s), 'o']); });
  k.push([1.4, pose(GUARD, { jaw: .05 })], [1.65, STAND]);
  return seq(t, k);
}
/** Angriffssprung nach vorn: tief ducken, abspringen, im Flug ausholen und mit der rechten Pranke durchschlagen, landen, aufrichten */
export const LEAP_D = .78, LEAP_T0 = .44, LEAP_T1 = .84;
function leap(t: number): Pose {
  const feet = (z: number, y: number, pitch: number, zr = z, yr = y) => ({ ...foot('L', [.1, y, z], .2, pitch, [.35, 0, 1]), ...foot('R', [.1, yr, zr], .2, pitch, [.35, 0, 1]) });
  const face = pose(FIERCE, { jaw: .5 });
  const k: Key[] = [[0, STAND],
    [.3, pose(CROUCH, ANGRY, { hipY: -.13, hipZ: -.07, hipRx: .55, spineRx: .62, neckRx: -.62, headRx: -.4, tailRx: .35, tailCurlX: .12, browMid: -1 }, arms([.14, .45, -.07], [.5, .5, -.8], [.1, -.7, -.7], [.5, -.1, .85]), feet(.07, .018, 0), both({ 'clav#Up': .2 }))],
    [.44, pose(STAND, face, { hipY: .028, hipZ: .09, hipRx: .7, spineRx: .16, neckRx: -.5, headRx: -.2, tailRx: -.2, tailCurlX: -.03 }, arm('R', [.16, .76, .0], [.9, .2, -.5], [.3, .85, .4], [.3, -.4, .85]), arm('L', [.06, .62, .22], [.8, -.5, -.2], [-.2, .2, .95], [-.2, -.95, .2]), feet(.0, .018, 1.0), both({ 'clav#Up': .3 })), 'i'],
    [.6, pose(STAND, face, { hipY: .0, hipRx: .5, spineRx: -.08, spineRy: -.4, neckRx: -.3, headRx: -.05, headRy: .3, tailRx: .2, tailCurlX: .08 }, arm('R', [.2, .82, -.06], [.9, .4, -.3], [.3, .9, .3], [.2, -.3, .9]), arm('L', [.03, .58, .24], [.8, -.5, -.2], [-.3, .1, .95], [-.2, -.95, .1]), feet(-.06, .1, .7, .0, .13), { clavRUp: .55 })],
    [.72, pose(STAND, face, { hipY: -.02, hipRx: .34, spineRx: .5, spineRy: .34, neckRx: -.4, headRx: -.1, headRy: -.25, tailRx: .5, tailCurlX: .1 }, arm('R', [-.02, .52, .32], [.9, .2, .1], [-.7, -.35, .6], [-.4, -.8, -.45]), arm('L', [.14, .5, -.02], [.8, -.2, -.6], [.1, -.8, .5], [-.3, -.5, -.8]), feet(.12, .09, -.25, .16, .07), { clavRFwd: .5 }), 'i'],
    [.84, pose(STAND, face, { hipY: -.06, hipZ: -.01, hipRx: .36, spineRx: .66, spineRy: .5, neckRx: -.5, headRx: -.2, headRy: -.38, tailRx: .3 }, arm('R', [-.12, .38, .2], [.8, .3, -.3], [-.8, -.55, .1], [-.2, -.5, -.85]), arm('L', [.15, .48, -.04], [.8, -.2, -.6], [.1, -.8, .5], [-.3, -.5, -.8]), feet(.1, .05, -.3, .13, .05))],
    [.96, pose(CROUCH, ANGRY, { hipY: -.135, hipZ: -.02, hipRx: .5, spineRx: .72, spineRy: .3, neckRx: -.6, headRx: -.3, headRy: -.22, tailRx: -.25, tailCurlX: .1, jaw: .2 }, arm('R', [-.1, .37, .17], [.8, .3, -.3], [-.7, -.6, .3], [-.2, -.6, -.8]), arm('L', [.12, .42, .1], [.8, -.2, -.5], [0, -.6, .8], [-.3, -.8, -.5]), feet(.08, .018, 0, .1, .018)), 'o'],
    [1.3, pose(GUARD, { spineRy: .1, hipY: -.05 })], [1.65, STAND]];
  const P = seq(t, k), u = Math.min(1, Math.max(0, (t - LEAP_T0) / (LEAP_T1 - LEAP_T0)));
  P.rootY = .2 * 4 * u * (1 - u);   // Flughöhe; der Weg nach vorn kommt getrennt aus leapTravel (Root Motion)
  return P;
}
/** Weg nach vorn beim Sprung (Root Motion): kurzer Vorschub beim Abdrücken, dann die Flugstrecke; nach der Landung bleibt die Figur vorn */
export function leapTravel(t: number) {
  const u = Math.min(1, Math.max(0, (t - LEAP_T0) / (LEAP_T1 - LEAP_T0))), pre = sm(Math.min(1, Math.max(0, (t - .3) / (LEAP_T0 - .3))));
  return .05 * pre + (LEAP_D - .05) * u;
}
/** Mimik-Durchlauf: zeigt, was das Gesichts-Rig kann */
function faces(t: number): Pose {
  const N = pose(STAND), f = (o: Partial<Pose>, ...m: Pose[]) => pose(N, ...m, o as Pose);
  const list: Pose[] = [N,
    f({ browMid: 1, jaw: .12 }, both({ 'browIn#': 1, 'browOut#': 1, 'lidU#': -.2, 'ear#Back': -.25 })),
    f({ browMid: -1 }, both({ 'browIn#': -1, 'browOut#': -.3, 'lidL#': .4, 'ear#Back': .7 })),
    f({ eyeYaw: .55, headRy: .1 }), f({ eyeYaw: -.55, headRy: -.1 }), f({ eyePitch: -.4 }), f({ eyePitch: .45 }),
    f({}, both({ 'lidU#': 1, 'lidL#': 1 })),
    f({ noseUp: 1, nosePitch: -.25, noseYaw: .3 }), f({ noseUp: .6, noseYaw: -.3 }),
    f({ jaw: .3, noseUp: 1, browMid: -1 }, ANGRY, both({ 'fing#Spread': .15, 'fing#Curl': .32 })),
    f({ jaw: .62, tongue: .5, lipLow: .6 }),
    f({}, both({ 'corner#Back': 1, 'corner#Up': 1, 'cheek#': 1, 'lidL#': .35 })),
    f({}, both({ 'ear#Back': 1.1, 'ear#Tip': .4 })), f({ earLOut: .8, earRBack: .8 }), f({ earROut: .8, earLBack: .8 }), N];
  const step = .75, i = Math.min(list.length - 2, Math.floor(t / step)), u = (t - i * step) / step;
  return mixPose(list[i], list[i + 1], sm(Math.min(1, u / .45)));
}

/** speed = Laufgeschwindigkeit (Einheiten/s) für Schleifen, travelAt = zurückgelegter Weg bei Einzelaktionen (Root Motion, getrennt vom Clip) */
export interface ClipDef { name: string; label: string; dur: number; fn: (t: number) => Pose; loop: boolean; fps?: number; speed?: number; travelAt?: (t: number) => number }
export const CLIPS: ClipDef[] = [
  { name: 'tpose', label: 'T-Pose', dur: 1, fn: () => REST, loop: true },
  { name: 'idle', label: 'Stehen', dur: 6, fn: idle, loop: true },
  { name: 'walk', label: 'Gehen', dur: 1.0, fn: walk, loop: true, speed: (W.zF - W.zB) / W.stance / 1.0 },
  { name: 'run', label: 'Rennen', dur: .5, fn: run, loop: true, fps: 60, speed: (RN.zF - RN.zB) / RN.stance / .5 },
  { name: 'crouch', label: 'Ducken', dur: 5, fn: crouch, loop: true },
  { name: 'sneak', label: 'Schleichen', dur: 1.9, fn: sneak, loop: true, speed: (SN.zF - SN.zB) / SN.stance / 1.9 },
  { name: 'leap', label: 'Sprungangriff', dur: 1.65, fn: leap, loop: false, fps: 60, travelAt: leapTravel },
  { name: 'swipe', label: 'Doppelschlag', dur: 1.35, fn: swipe2, loop: false, fps: 60 },
  { name: 'bite', label: 'Schnappen', dur: 1.65, fn: bite, loop: false, fps: 60 },
  { name: 'shy', label: 'Verlegen', dur: 6, fn: shy, loop: true },
  { name: 'faces', label: 'Mimik', dur: 12, fn: faces, loop: true },
];
export function bakeClips(): Record<string, THREE.AnimationClip> { const o: Record<string, THREE.AnimationClip> = {}; for (const c of CLIPS) o[c.name] = bake(c.name, c.dur, c.fn, c.fps ?? 30); return o; }
