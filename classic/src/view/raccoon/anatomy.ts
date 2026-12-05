// Waschbär (03.12.2026): gemeinsame Anatomie-Daten für Sculpt, Retopologie und Rig.
// Koordinaten: y oben, z vorn (Blickrichtung), +x = linke Körperseite. Bind-Pose = symmetrische T-Pose,
// aufrecht stehend, Arme seitlich, Handflächen nach unten, Füße nach vorn, Schwanz gerade nach hinten.
// Maßstab: 1 Einheit ≈ Scheitelhöhe eines aufgerichteten Waschbären (~0,9) -> echte Proportionen (Kopf ≈ 1/6 der Höhe).
export type V3 = [number, number, number];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mirror = (a: V3, s: number): V3 => [a[0] * s, a[1], a[2]];
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Kopf: eigener Ursprung + Maßstab, damit Größe und Lage des Kopfes an einer Stelle stehen. hd(lokal) -> Welt */
export const HEAD0: V3 = [0, .718, .022], HEAD_S = 1.12;
export const hd = (l: V3): V3 => [HEAD0[0] + l[0] * HEAD_S, HEAD0[1] + l[1] * HEAD_S, HEAD0[2] + l[2] * HEAD_S];
export const hdInv = (p: V3): V3 => [(p[0] - HEAD0[0]) / HEAD_S, (p[1] - HEAD0[1]) / HEAD_S, (p[2] - HEAD0[2]) / HEAD_S];
/** Kopfmaße in Kopf-Koordinaten (Ursprung = Schädelbasis) */
export const HL = {
  eye: [.029, .063, .078] as V3, earBase: [.056, .094, -.006] as V3, nose: [0, .029, .1425] as V3, jaw: [0, .024, .03] as V3,
  mouthCorner: [.03, .0125, .078] as V3, lipFront: [0, .0175, .13] as V3,
};
/** Gelenke der linken Seite / Mittellinie in der Ruhepose (T-Pose, Beine in natürlicher Beugung) */
export const J = {
  hips: [0, .335, -.03] as V3, spine1: [0, .4, -.036] as V3, spine2: [0, .475, -.032] as V3, chest: [0, .55, -.02] as V3,
  neck: [0, .645, 0] as V3, head: HEAD0, jaw: hd(HL.jaw),
  eye: hd(HL.eye), earBase: hd(HL.earBase), nose: hd(HL.nose),
  clav: [.026, .612, .02] as V3, shoulder: [.085, .605, 0] as V3, elbow: [.21, .605, -.008] as V3, wrist: [.34, .605, 0] as V3,
  hip: [.08, .31, -.03] as V3, knee: [.087, .172, .055] as V3, ankle: [.085, .05, -.035] as V3, ball: [.089, .018, .07] as V3,
  tail: [0, .327, -.15] as V3,
};
export const EYE_R = .0098 * HEAD_S;
export const TAIL_DIR: V3 = norm([0, -.36, -.933]);
export const TAIL_LEN = .46, TAIL_N = 6;
export const tailPoint = (t: number): V3 => add(J.tail, mul(TAIL_DIR, TAIL_LEN * t));
/** Schwanzradius entlang t (0 Ansatz .. 1 Spitze), inklusive Fellvolumen */
export const tailRadius = (t: number) => {
  const k: [number, number][] = [[0, .044], [.15, .056], [.4, .062], [.75, .057], [.92, .042], [1, .024]];
  for (let i = 0; i < k.length - 1; i++) if (t <= k[i + 1][0]) { const u = (t - k[i][0]) / (k[i + 1][0] - k[i][0]); return k[i][1] + (k[i + 1][1] - k[i][1]) * u * u * (3 - 2 * u); }
  return k[k.length - 1][1];
};

/** Finger/Zehen: Ansatz, Richtung, Länge, Radius. Hand: Handfläche unten, Finger fächern in der xz-Ebene. */
export interface Digit { base: V3; dir: V3; len: number; r: number; claw: number }
const fan = (deg: number, drop = 0): V3 => norm([Math.cos(deg * Math.PI / 180), drop, Math.sin(deg * Math.PI / 180)]);
const W = J.wrist, wr = (dx: number, dy: number, dz: number): V3 => [W[0] + dx, W[1] + dy, W[2] + dz];
export const PALM = { c: wr(.022, -.002, 0), half: [.024, .0085, .025] as V3 };
export const FINGERS: Digit[] = [ // 0 = Daumen (vorn, +z) .. 4 = kleiner Finger (hinten)
  { base: wr(.0245, -.003, .025), dir: fan(46, -.06), len: .05, r: .0066, claw: .011 },
  { base: wr(.044, -.002, .016), dir: fan(15, -.05), len: .064, r: .0066, claw: .012 },
  { base: wr(.048, -.002, 0), dir: fan(0, -.05), len: .07, r: .0068, claw: .012 },
  { base: wr(.044, -.002, -.016), dir: fan(-15, -.05), len: .064, r: .0066, claw: .012 },
  { base: wr(.0245, -.003, -.025), dir: fan(-44, -.06), len: .053, r: .0064, claw: .011 },
];
const fanZ = (deg: number): V3 => norm([Math.sin(deg * Math.PI / 180), -.04, Math.cos(deg * Math.PI / 180)]);
export const SOLE = { heel: [.085, .026, -.056] as V3, ball: [.089, .019, .068] as V3 };
export const TOES: Digit[] = [ // 0 = innen .. 4 = außen; Abstand .0135, damit die Zehen einzeln stehen
  { base: [.062, .0115, .066], dir: fanZ(-17), len: .038, r: .006, claw: .012 },
  { base: [.0755, .0115, .0755], dir: fanZ(-7), len: .046, r: .0062, claw: .013 },
  { base: [.089, .0115, .079], dir: fanZ(0), len: .049, r: .0062, claw: .013 },
  { base: [.1025, .0115, .0755], dir: fanZ(7), len: .046, r: .0062, claw: .013 },
  { base: [.116, .0115, .066], dir: fanZ(17), len: .04, r: .006, claw: .012 },
];
/** Ohr: Ansatz, Achsen (hoch, Breite, Normale nach vorn) und Maße */
export const EAR = { up: norm([.5, 1, -.1]), n: norm([.3, .08, .95]), h: .043 * HEAD_S, w: .0245 * HEAD_S, t: .0075 * HEAD_S };
export const earW = (): V3 => norm(cross(EAR.up, EAR.n)); // Breitenachse (zeigt nach außen-hinten)

// ---------- Skelett (Ruhepose): alle Knochen sind in der Ruhepose weltachsenparallel ----------
export interface BoneDef { n: string; p: V3; parent: string | null }
const digitMid = (d: Digit): V3 => add(d.base, mul(d.dir, (d.len - d.claw) * .52));
function side(s: number): BoneDef[] {
  const S = s > 0 ? 'L' : 'R', m = (p: V3) => mirror(p, s), out: BoneDef[] = [];
  const b = (n: string, p: V3, parent: string) => out.push({ n: n + S, p: m(p), parent });
  b('clav', J.clav, 'chest'); b('arm', J.shoulder, 'clav' + S); b('fore', J.elbow, 'arm' + S); b('foreTw', lerp3(J.elbow, J.wrist, .5), 'fore' + S); b('hand', J.wrist, 'fore' + S);
  FINGERS.forEach((f, i) => { b('f' + i + 'a', f.base, 'hand' + S); b('f' + i + 'b', digitMid(f), 'f' + i + 'a' + S); });
  b('thigh', J.hip, 'hips'); b('shin', J.knee, 'thigh' + S); b('foot', J.ankle, 'shin' + S); b('toe', J.ball, 'foot' + S);
  b('ear', J.earBase, 'head'); b('earTip', add(J.earBase, mul(EAR.up, EAR.h * .5)), 'ear' + S);
  b('eye', J.eye, 'head'); b('lidU', J.eye, 'head'); b('lidL', J.eye, 'head');
  b('browIn', hd([.014, .083, .072]), 'head'); b('browOut', hd([.04, .086, .05]), 'head');
  b('lipU', hd([.016, .024, .11]), 'head'); b('lipCorner', hd(HL.mouthCorner), 'head'); b('cheek', hd([.06, .022, .02]), 'head');
  return out;
}
export const BONES: BoneDef[] = [
  { n: 'root', p: [0, 0, 0], parent: null }, { n: 'hips', p: J.hips, parent: 'root' },
  { n: 'spine1', p: J.spine1, parent: 'hips' }, { n: 'spine2', p: J.spine2, parent: 'spine1' }, { n: 'chest', p: J.chest, parent: 'spine2' },
  { n: 'neck', p: J.neck, parent: 'chest' }, { n: 'head', p: J.head, parent: 'neck' },
  { n: 'jaw', p: J.jaw, parent: 'head' }, { n: 'tongue', p: hd([0, .012, .07]), parent: 'jaw' }, { n: 'lipLow', p: hd([0, .012, .118]), parent: 'jaw' },
  { n: 'browMid', p: hd([0, .096, .05]), parent: 'head' }, { n: 'nose', p: hd([0, .031, .134]), parent: 'head' },
  ...Array.from({ length: TAIL_N }, (_, i) => ({ n: 'tail' + i, p: tailPoint(i / TAIL_N), parent: i ? 'tail' + (i - 1) : 'hips' })),
  ...side(1), ...side(-1),
];
export const BI: Record<string, number> = Object.fromEntries(BONES.map((b, i) => [b.n, i]));
export const NB = BONES.length;
