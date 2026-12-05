// Waschbär Stufe 3a: fertige Haut aus dem Quad-Käfig (Subdivision-Stufe wählbar) mit Skin-Gewichten, Fellzeichnung und Fell-Daten,
// dazu die starren Teile (Augäpfel, Zähne, Zunge, Tasthaare), die an einzelnen Knochen hängen.
import * as THREE from 'three';
import { buildCage, subdivide, CH } from './topo';
import { look, aoAt } from './sculpt';
import { BONES, BI, NB, V3, sub, len, norm, cross, HEAD_S, clamp, sst, hd, HL, J, EYE_R, mirror } from './anatomy';

export interface Skin { geo: THREE.BufferGeometry; quads: Uint32Array; nv: number; nq: number; stats: Record<string, number>; ms: number }
export const EYE_F: V3 = norm([.34, .1, .93]);                       // Blickachse des linken Auges in der Ruhepose

const gauss = (d: number, r: number) => Math.exp(-(d * d) / (r * r));
const bp = (n: string) => BONES[BI[n]].p;
const lin = (hex: number): V3 => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };   // three wandelt sRGB -> linear
const C_MOUTH = lin(0x4a1b20), C_LIP = lin(0x121010), C_SOCKET = lin(0x050404), C_LID = lin(0x0d0b0b);

/** Gesichts-Gewichte: der Kopf-Anteil einer Ecke wird auf Kiefer, Lippen, Nase, Brauen, Lider und Wangen verteilt (in der Ruhepose) */
function faceWeights(p: V3, w: Float64Array, x: ArrayLike<number>) {
  const h = w[BI.head]; if (h < 1e-4) return;
  const HS = HEAD_S, d = (n: string) => len(sub(p, bp(n))), S = p[0] >= 0 ? 'L' : 'R';
  const put = (n: string, v: number) => { if (v > 1e-5) w[BI[n]] += v; };
  const split = (amount: number, base: string, parts: [string, number][]) => {
    let s = 0; for (const q of parts) s += q[1]; const k = s > 1 ? 1 / s : 1;
    for (const [n, v] of parts) put(n, amount * v * k); put(base, amount * (1 - Math.min(1, s)));
  };
  const inside = 1 - .85 * clamp(x[CH.mouth], 0, 1), noSock = 1 - clamp(x[CH.socket], 0, 1), f = inside * noSock;
  const jawF = clamp(x[CH.jaw], 0, 1), cL = gauss(d('lipCornerL'), .016 * HS) * .7 * f, cR = gauss(d('lipCornerR'), .016 * HS) * .7 * f;
  w[BI.head] = 0;
  split(h * jawF, 'jaw', [['lipLow', gauss(d('lipLow'), .024 * HS) * .65 * f], ['lipCornerL', cL], ['lipCornerR', cR]]);
  const lu = clamp(x[CH.lidU], 0, 1), ll = clamp(x[CH.lidL], 0, 1), ls = Math.max(1, lu + ll), up = h * (1 - jawF);
  put('lidU' + S, up * lu / ls); put('lidL' + S, up * ll / ls);
  const parts: [string, number][] = [['browMid', gauss(d('browMid'), .022 * HS) * .85 * f], ['nose', gauss(d('nose'), .019 * HS) * .92 * f], ['lipCornerL', cL], ['lipCornerR', cR]];
  for (const s of ['L', 'R']) parts.push(['browIn' + s, gauss(d('browIn' + s), .016 * HS) * .9 * f], ['browOut' + s, gauss(d('browOut' + s), .019 * HS) * .9 * f],
    ['lipU' + s, gauss(d('lipU' + s), .019 * HS) * .75 * f], ['cheek' + s, gauss(d('cheek' + s), .032 * HS) * .6 * f]);
  split(up * (1 - Math.min(1, lu + ll)), 'head', parts);
}

/** Haut-Geometrie der gewählten Subdivision-Stufe (0 = Käfig, 2 = Standard) */
export function buildSkin(level = 2): Skin {
  const t0 = performance.now(), T = buildCage(), c = subdivide(T.cage, level), nv = c.A.length, nq = c.F.length, nb = c.nb;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), quads = new Uint32Array(nq * 4), idx = new Uint32Array(nq * 6);
  for (let i = 0; i < nv; i++) { const a = c.A[i]; pos[i * 3] = a[0]; pos[i * 3 + 1] = a[1]; pos[i * 3 + 2] = a[2]; }
  const P = (i: number): V3 => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  c.F.forEach((F, q) => {
    const [a, b, cc, d] = F.v; quads.set(F.v, q * 4);
    const pa = P(a), pb = P(b), pc = P(cc), pd = P(d), n = cross(sub(pc, pa), sub(pd, pb));
    for (const i of F.v) { nor[i * 3] += n[0]; nor[i * 3 + 1] += n[1]; nor[i * 3 + 2] += n[2]; }
    if (len(sub(pa, pc)) <= len(sub(pb, pd))) idx.set([a, b, cc, a, cc, d], q * 6); else idx.set([a, b, d, b, cc, d], q * 6);
  });
  const col = new Float32Array(nv * 3), fur = new Float32Array(nv), comb = new Float32Array(nv * 3), ao = new Float32Array(nv), griz = new Float32Array(nv);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), w = new Float64Array(NB);
  for (let i = 0; i < nv; i++) {
    const a = c.A[i], p = P(i), l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1, n: V3 = [nor[i * 3] / l, nor[i * 3 + 1] / l, nor[i * 3 + 2] / l];
    nor[i * 3] = n[0]; nor[i * 3 + 1] = n[1]; nor[i * 3 + 2] = n[2];
    const x = a.slice(3 + nb), mouth = clamp(x[CH.mouth], 0, 1), sock = clamp(x[CH.socket], 0, 1), lid = clamp(x[CH.lidU] + x[CH.lidL], 0, 1);
    const L = look(p, n); let cc = L.c, fl = L.fur, A = aoAt(p, n);
    if (lid > .01) { const k = sst(.5, 1, lid); cc = [cc[0] + (C_LID[0] - cc[0]) * k, cc[1] + (C_LID[1] - cc[1]) * k, cc[2] + (C_LID[2] - cc[2]) * k]; fl *= 1 - sst(.3, .8, lid); }
    if (mouth > .01) { // Lippenrand dunkel, innen Schleimhaut
      const kl = sst(.02, .2, mouth), km = sst(.45, .8, mouth); cc = [cc[0] + (C_LIP[0] - cc[0]) * kl, cc[1] + (C_LIP[1] - cc[1]) * kl, cc[2] + (C_LIP[2] - cc[2]) * kl];
      cc = [cc[0] + (C_MOUTH[0] - cc[0]) * km, cc[1] + (C_MOUTH[1] - cc[1]) * km, cc[2] + (C_MOUTH[2] - cc[2]) * km]; fl *= 1 - sst(0, .15, mouth); A = 1 - .45 * mouth; }
    if (sock > .01) { cc = [cc[0] + (C_SOCKET[0] - cc[0]) * sock, cc[1] + (C_SOCKET[1] - cc[1]) * sock, cc[2] + (C_SOCKET[2] - cc[2]) * sock]; fl *= 1 - sock; A = 1; }
    col.set(cc, i * 3); fur[i] = fl; comb.set(L.comb, i * 3); ao[i] = A; griz[i] = L.griz * sst(.012, .07, cc[0] * .3 + cc[1] * .5 + cc[2] * .2);   // schwarze Zeichnung (Maske, Ringe) bleibt ungebändert
    for (let k = 0; k < NB; k++) w[k] = a[3 + k];
    faceWeights(p, w, x);
    const top: [number, number][] = []; for (let k = 0; k < NB; k++) if (w[k] > 1e-4) top.push([k, w[k]]);
    top.sort((u, v) => v[1] - u[1]); top.length = Math.min(4, top.length); const s = top.reduce((u, v) => u + v[1], 0) || 1;
    top.forEach(([k, v], j) => { si[i * 4 + j] = k; sw[i * 4 + j] = v / s; });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('aFur', new THREE.BufferAttribute(fur, 1));
  geo.setAttribute('aComb', new THREE.BufferAttribute(comb, 3)); geo.setAttribute('aAO', new THREE.BufferAttribute(ao, 1)); geo.setAttribute('aGriz', new THREE.BufferAttribute(griz, 1));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .42, -.1), 1.2); geo.boundingBox = new THREE.Box3(new THREE.Vector3(-.5, -.05, -.7), new THREE.Vector3(.5, .95, .35));
  return { geo, quads, nv, nq, stats: T.stats, ms: performance.now() - t0 };
}

/** Netz-Ansicht: jedes Quad einzeln mit Quad-Koordinaten, damit nur die Quad-Kanten gezeichnet werden (keine Dreiecks-Diagonalen) */
export function wireGeometry(s: Skin): THREE.BufferGeometry {
  const src = s.geo, n = s.nq * 4, g = new THREE.BufferGeometry(), quv = new Float32Array(n * 2), idx = new Uint32Array(s.nq * 6), UV = [0, 0, 1, 0, 1, 1, 0, 1];
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) {
    const a = src.getAttribute(name) as THREE.BufferAttribute, k = a.itemSize, out = new (a.array.constructor as any)(n * k);
    for (let q = 0; q < n; q++) for (let j = 0; j < k; j++) out[q * k + j] = a.array[s.quads[q] * k + j];
    g.setAttribute(name, new THREE.BufferAttribute(out, k));
  }
  for (let q = 0; q < s.nq; q++) { quv.set(UV, q * 8); const o = q * 4; idx.set([o, o + 1, o + 2, o, o + 2, o + 3], q * 6); }
  g.setAttribute('quv', new THREE.BufferAttribute(quv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox; return g;
}
export function wireMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xb8b2a8, roughness: .85 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 quv; varying vec2 vQuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQuv = quv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQuv;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 e = min( vQuv, 1.0 - vQuv ); vec2 fw = fwidth( vQuv ) * 0.9; float k = min( smoothstep( 0.0, fw.x, e.x ), smoothstep( 0.0, fw.y, e.y ) ); diffuseColor.rgb = mix( vec3( 0.03, 0.035, 0.04 ), diffuseColor.rgb, k ); }');
  };
  return m;
}

// ---------- starre Teile ----------
export interface Extra { mesh: THREE.Mesh; bone: string }
function attach(mesh: THREE.Mesh, bone: string, list: Extra[]) { const p = bp(bone); mesh.position.set(-p[0], -p[1], -p[2]); mesh.castShadow = false; list.push({ mesh, bone }); }
function merge(parts: THREE.BufferGeometry[]) {
  const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = []; let o = 0;
  for (const g of parts) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); if (c) C.push(c.getX(i), c.getY(i), c.getZ(i)); else C.push(1, 1, 1); }
    const ix = g.getIndex()!; for (let i = 0; i < ix.count; i++) I.push(ix.getX(i) + o); o += p.count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); return g;
}
/** Zahn: Kegel mit runder Spitze von a (Wurzel) nach b (Spitze) */
function tooth(a: V3, b: V3, r: number, flat = 1) {
  const g = new THREE.ConeGeometry(r, 1, 7, 2), d = sub(b, a), l = len(d);
  g.translate(0, .5, 0); g.scale(1, l, flat);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...norm(d)))); g.translate(a[0], a[1], a[2]);
  return g;
}
export function buildExtras(): Extra[] {
  const out: Extra[] = [], HS = HEAD_S, lipY = HL.lipFront[1];
  // --- Augäpfel: dunkle Iris, schwarze Pupille, wenig sichtbare Lederhaut; Glanz über Clearcoat ---
  const eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .12, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.6 });
  for (const s of [1, -1]) {
    const g = new THREE.SphereGeometry(EYE_R, 28, 20); g.rotateX(Math.PI / 2);   // Pol nach +z
    const p = g.getAttribute('position'), col = new Float32Array(p.count * 3), pup = lin(0x020202), ir0 = lin(0x2a1a0c), ir1 = lin(0x150d07), rim = lin(0x060403), scl = lin(0x7d7068);
    for (let i = 0; i < p.count; i++) {
      const th = Math.acos(clamp(p.getZ(i) / EYE_R, -1, 1)) / Math.PI * 180;
      let c: V3 = th < 19 ? pup : th < 22 ? ir0 : th < 50 ? [ir0[0] + (ir1[0] - ir0[0]) * (th - 22) / 28, ir0[1] + (ir1[1] - ir0[1]) * (th - 22) / 28, ir0[2] + (ir1[2] - ir0[2]) * (th - 22) / 28] : th < 56 ? rim : scl;
      if (th >= 56) { const k = sst(56, 62, th); c = [rim[0] + (scl[0] - rim[0]) * k, rim[1] + (scl[1] - rim[1]) * k, rim[2] + (scl[2] - rim[2]) * k]; }
      col.set(c, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const f = mirror(EYE_F, s); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...f)));
    const e = mirror(J.eye, s); g.translate(e[0], e[1], e[2]);
    attach(new THREE.Mesh(g, eyeMat), 'eye' + (s > 0 ? 'L' : 'R'), out);
  }
  // --- Zähne: oben am Kopf, unten am Kiefer ---
  const toothMat = new THREE.MeshPhysicalMaterial({ color: 0xe9e2cf, roughness: .35, clearcoat: .4 });
  const up: THREE.BufferGeometry[] = [], lo: THREE.BufferGeometry[] = [], H = (x: number, y: number, z: number) => hd([x, y, z]);
  const lipX = (z: number) => z > .1 ? .025 + (.014 - .025) * (z - .1) / .0245 : .03 + (.025 - .03) * (z - .078) / .022;
  for (const s of [1, -1]) {
    up.push(tooth(H(s * .0086, lipY + .0058, .1175), H(s * .0092, lipY - .0042, .1195), .0024 * HS));                       // Eckzahn oben
    lo.push(tooth(H(s * .0066, lipY - .0046, .1125), H(s * .0071, lipY + .0036, .1135), .0021 * HS));                       // Eckzahn unten
    [.0013, .0038, .006].forEach((x, i) => { up.push(tooth(H(s * x, lipY + .0052, .1238 - i * .0009), H(s * x, lipY + .0008, .1246 - i * .0009), .0013 * HS, .7));
      lo.push(tooth(H(s * x * .86, lipY - .0042, .1198 - i * .0008), H(s * x * .86, lipY - .0004, .1204 - i * .0008), .0011 * HS, .7)); });
    [.107, .0995, .092, .0845].forEach((z, i) => { const x = lipX(z) * .7;
      up.push(tooth(H(s * x, lipY + .0058, z), H(s * x, lipY + .0012 - (i === 2 ? .0008 : 0), z), (.0021 + i * .0003) * HS, 1.5));
      lo.push(tooth(H(s * x * .93, lipY - .0048, z - .003), H(s * x * .93, lipY - .0006, z - .003), (.0019 + i * .0003) * HS, 1.5)); });
  }
  attach(new THREE.Mesh(merge(up), toothMat), 'head', out); attach(new THREE.Mesh(merge(lo), toothMat), 'jaw', out);
  // --- Zunge ---
  { const g = new THREE.SphereGeometry(1, 18, 12); g.scale(.0092 * HS, .0028 * HS, .029 * HS); const c = hd([0, lipY - .0048, .086]); g.translate(c[0], c[1], c[2]);
    attach(new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: 0x9a4650, roughness: .5, clearcoat: .25 })), 'tongue', out); }
  // --- Tasthaare: an den Schnurrhaarkissen (Oberlippe), über den Augen und an den Wangen ---
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: .5, emissive: 0x3a3834 });
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const hair = (a: V3, dir: V3, l: number, droop: number): THREE.BufferGeometry => {
    const pts: THREE.Vector3[] = [], d = norm(dir);
    for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector3(a[0] + d[0] * l * t, a[1] + d[1] * l * t - droop * l * t * t, a[2] + d[2] * l * t)); }
    const curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, 6, .0003, 3, false), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const ring = Math.floor(i / 4), t = ring / 6, c = curve.getPoint(t), k = 1 - .85 * t; p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k); }
    g.computeVertexNormals(); return g;
  };
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R', lip: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) {
      const a = hd([s * (.0165 + k * .0026), .0225 + r * .0042 + rnd() * .001, .118 - k * .0075 - r * .001]);
      lip.push(hair(a, [s * (1 - k * .03), .1 - r * .17 + (rnd() - .5) * .12, -.15 - k * .13 + (rnd() - .5) * .1], (.058 + k * .012 - Math.abs(r - 1) * .008 + rnd() * .01) * HS, .2));
    }
    attach(new THREE.Mesh(merge(lip), hairMat), 'lipU' + S, out);
  }
  return out;
}
