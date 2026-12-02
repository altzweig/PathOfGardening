// Prozeduraler Baumgenerator (baeume.html, 02.12.2026).
// Laubbäume wachsen per Raumkolonisation (Runions et al.): Anziehungspunkte füllen die Kronenform, Äste wachsen auf sie zu.
// Nadelbäume (Tanne) wachsen in Quirlen am durchgehenden Stamm. Astdicke nach Leonardos Rohrmodell (r^2.5 der Kinder).
// Ausgabe: drei LOD-Stufen als THREE.Group (je Rinde + Laub + Früchte = max. 3 Draw Calls), LOD2 = vorgerendertes Kreuz-Impostor.
// Texturen: Rinde aus dem Quaternius-Pack (CC0) eingefärbt bzw. Birke prozedural, Blattkarten werden zur Laufzeit gemalt.
import * as THREE from 'three';

export type Species = 'eiche' | 'birke' | 'kiefer' | 'tanne' | 'weide' | 'apfel';
export type Season = 'fruehling' | 'sommer' | 'herbst' | 'winter';
export interface TreeParams { species: Species; season: Season; height: number; crown: number; branching: number; density: number; trunk: number; seed: number; }
export interface TreeResult { lods: THREE.Group[]; height: number; tris: number[]; nodes: number; ms: number; }

type Shape = 'clumps' | 'teardrop' | 'umbrella' | 'dome' | 'round' | 'whorl';
type LeafKind = 'oak' | 'birch' | 'willow' | 'apple' | 'pine' | 'fir';
interface Preset {
  name: string; height: number; crownBase: number; crownW: number; shape: Shape;
  attractors: number; seg: number; influence: number; kill: number; tropism: number; jitter: number;
  trunkR: number; twigR: number; leafSize: number; leafPerNode: number; leafTip: number;
  bark: 'twisted' | 'dead' | 'pine' | 'birch'; barkTint: number; barkScale: number; leaf: LeafKind;
  colors: Record<Season, number[]>; evergreen?: boolean; strands?: boolean; fruit?: boolean; lean: number; gnarl: number;
}

export const PRESETS: Record<Species, Preset> = {
  eiche: { name: 'Eiche', height: 11, crownBase: .28, crownW: .5, shape: 'clumps', attractors: 3000, seg: .3, influence: 2.4, kill: .75, tropism: .02, jitter: .25,
    trunkR: .055, twigR: .012, leafSize: 1.45, leafPerNode: 1.8, leafTip: 4, bark: 'twisted', barkTint: 0xd8c8b4, barkScale: .9, leaf: 'oak', lean: .06, gnarl: .35,
    colors: { fruehling: [0x9cc94e, 0x8dbf45, 0xa8d060], sommer: [0x4e7a2a, 0x5a8530, 0x456f26], herbst: [0xb8862e, 0x9a6a26, 0xc9a23a, 0x7d7a2e, 0xa0502a], winter: [] } },
  birke: { name: 'Birke', height: 13, crownBase: .3, crownW: .22, shape: 'teardrop', attractors: 2800, seg: .27, influence: 2, kill: .6, tropism: .12, jitter: .2,
    trunkR: .026, twigR: .008, leafSize: 1.05, leafPerNode: 2.2, leafTip: 4, bark: 'birch', barkTint: 0xffffff, barkScale: .8, leaf: 'birch', lean: .08, gnarl: .1,
    colors: { fruehling: [0xb2d85c, 0xa4d050], sommer: [0x6f9e36, 0x7aa83c, 0x638f30], herbst: [0xe9c53a, 0xdcaa2a, 0xf0d660, 0xb9b040], winter: [] } },
  kiefer: { name: 'Kiefer', height: 15, crownBase: .55, crownW: .32, shape: 'umbrella', attractors: 2600, seg: .36, influence: 2.4, kill: .8, tropism: .1, jitter: .35,
    trunkR: .03, twigR: .014, leafSize: 1.25, leafPerNode: 2.4, leafTip: 3, bark: 'pine', barkTint: 0xc8aca0, barkScale: 1, leaf: 'pine', lean: .1, gnarl: .45, evergreen: true,
    colors: { fruehling: [0x5d8a3a, 0x4f7b34], sommer: [0x3f6a30, 0x4a7536], herbst: [0x3e6630, 0x4a6e32], winter: [0x355a32, 0x3d6036] } },
  tanne: { name: 'Tanne', height: 14, crownBase: .08, crownW: .2, shape: 'whorl', attractors: 0, seg: .35, influence: 0, kill: 0, tropism: 0, jitter: .1,
    trunkR: .032, twigR: .01, leafSize: 1.2, leafPerNode: 1.6, leafTip: 99, bark: 'dead', barkTint: 0xc8b8ae, barkScale: .9, leaf: 'fir', lean: .015, gnarl: 0, evergreen: true,
    colors: { fruehling: [0x48783c, 0x6aa04a], sommer: [0x3d6e38, 0x4a7a3e], herbst: [0x3a6a38, 0x42703a], winter: [0x35603a, 0x3a663e] } },
  weide: { name: 'Weide', height: 10, crownBase: .26, crownW: .55, shape: 'dome', attractors: 1100, seg: .34, influence: 2.4, kill: .75, tropism: .22, jitter: .2,
    trunkR: .06, twigR: .01, leafSize: 1.1, leafPerNode: 1.4, leafTip: 2, bark: 'twisted', barkTint: 0xd0c8b8, barkScale: .9, leaf: 'willow', lean: .1, gnarl: .4, strands: true,
    colors: { fruehling: [0xbad86a, 0xaed05c], sommer: [0x82a646, 0x8fb050, 0x759a40], herbst: [0xc8b84a, 0xb4a63e, 0xd6c25a], winter: [] } },
  apfel: { name: 'Apfelbaum', height: 5.5, crownBase: .25, crownW: .55, shape: 'round', attractors: 1100, seg: .24, influence: 1.6, kill: .5, tropism: .05, jitter: .45,
    trunkR: .05, twigR: .009, leafSize: .75, leafPerNode: 2.3, leafTip: 3, bark: 'twisted', barkTint: 0xc8baa8, barkScale: .7, leaf: 'apple', lean: .12, gnarl: .6, fruit: true,
    colors: { fruehling: [0x95c655, 0x88bb4c], sommer: [0x557f2f, 0x5f8a34, 0x4d7629], herbst: [0x6f8a33, 0x9a9a3a, 0xb8a040, 0x5f7f30], winter: [] } },
};

// ---------- Zufall ----------
function rng(seed: number) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const V = THREE.Vector3;
const UP = new V(0, 1, 0);
function unit(r: () => number, out = new V()) { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); return out.set(Math.cos(a) * s, z, Math.sin(a) * s); }

// ---------- Wind (nur Vorschau / Spiel, nicht im GLB) ----------
export const WIND = { uWT: { value: 0 }, uWA: { value: 1 } };
function windify(m: THREE.Material, leaf: boolean) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uWT = WIND.uWT; s.uniforms.uWA = WIND.uWA;
    s.vertexShader = 'uniform float uWT; uniform float uWA;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 wo = modelMatrix[3].xyz;
      #ifdef USE_INSTANCING
        wo += instanceMatrix[3].xyz;
      #endif
      float ph = wo.x * .37 + wo.z * .23;
      float hh = max(transformed.y, 0.);
      float sw = (sin(uWT * .9 + ph) * .6 + sin(uWT * 2.1 + ph * 1.7) * .25) * .0016 * pow(hh, 1.6) * uWA;
      transformed.x += sw; transformed.z += sw * .6;
      ${leaf ? 'transformed += normal * sin(uWT * 6.5 + position.x * 4. + position.z * 3. + position.y * 2.) * .025 * min(hh * .3, 1.) * uWA;' : ''}`);
  };
  m.customProgramCacheKey = () => leaf ? 'treeleaf' : 'treebark';
}

// ---------- Texturen ----------
const loader = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();
// Rinde: Quaternius-Textur auf mittlere Helligkeit normiert und mit der Artfarbe eingebacken (bleibt so auch im GLB erhalten)
function barkTex(kind: Preset['bark'], tint: number): THREE.Texture {
  const id = 'bark-' + kind + tint; const hit = texCache.get(id); if (hit) return hit;
  let t: THREE.Texture;
  if (kind === 'birch') t = birchBark();
  else {
    const file = { twisted: 'bark_twisted.jpg', dead: 'bark_dead.jpg', pine: 'bark_normal.jpg' }[kind];
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; const tc = new THREE.Color(tint);
    g.fillStyle = '#' + tc.clone().multiplyScalar(.5).getHexString(); g.fillRect(0, 0, 512, 512);
    const ct = new THREE.CanvasTexture(c); t = ct;
    const img = new Image(); img.onload = () => {
      g.drawImage(img, 0, 0, 512, 512); const d = g.getImageData(0, 0, 512, 512), a = d.data; let m = 0;
      for (let i = 0; i < a.length; i += 4) m += (a[i] + a[i + 1] + a[i + 2]) / 3; m /= a.length / 4;
      const k = 128 / m, tr = tc.r * k, tg = tc.g * k, tb = tc.b * k;
      for (let i = 0; i < a.length; i += 4) { a[i] = Math.min(255, a[i] * tr); a[i + 1] = Math.min(255, a[i + 1] * tg); a[i + 2] = Math.min(255, a[i + 2] * tb); }
      g.putImageData(d, 0, 0); ct.needsUpdate = true;
    };
    img.src = import.meta.env.BASE_URL + 'nature/' + file;
  }
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(id, t); return t;
}
function birchBark() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; const r = rng(77);
  g.fillStyle = '#e8e3d8'; g.fillRect(0, 0, 512, 512);
  const wrap = (f: (dx: number) => void) => { for (const dx of [-512, 0, 512]) f(dx); };
  for (let i = 0; i < 260; i++) { // feine graue Querbänder
    const y = r() * 512, x = r() * 512, w = 40 + r() * 160, h = 1 + r() * 4, l = 200 + r() * 40;
    g.fillStyle = `rgba(${l - 20},${l - 22},${l - 28},.35)`; wrap(dx => g.fillRect(x + dx, y, w, h));
  }
  for (let i = 0; i < 140; i++) { // Lentizellen: dunkle Querstriche
    const y = r() * 512, x = r() * 512, w = 8 + r() * 40, h = 1.5 + r() * 3;
    g.fillStyle = `rgba(40,34,30,${.55 + r() * .4})`; wrap(dx => { g.beginPath(); g.ellipse(x + dx, y, w / 2, h / 2, 0, 0, Math.PI * 2); g.fill(); });
  }
  for (let i = 0; i < 9; i++) { // schwarze Rautenflecken
    const y = r() * 512, x = r() * 512, w = 20 + r() * 50, h = 10 + r() * 30;
    g.fillStyle = 'rgba(28,24,22,.85)';
    wrap(dx => { g.beginPath(); g.moveTo(x + dx - w / 2, y); g.quadraticCurveTo(x + dx, y - h * .2, x + dx + w / 2, y); g.quadraticCurveTo(x + dx, y + h, x + dx - w / 2, y); g.fill(); });
  }
  return new THREE.CanvasTexture(c);
}

// Blattatlas 2x2: Zelle 0/1 = Laubbüschel (hell, Vertexfarbe färbt), 2 = Blüten (farbig), 3 = Büschel C / Hängetrieb / Nadelzweig
function leafWidth(kind: LeafKind, t: number) {
  switch (kind) {
    case 'oak': return .3 * Math.pow(Math.sin(Math.PI * Math.pow(t, .75)), .7) * (.62 + .38 * Math.abs(Math.sin(t * Math.PI * 4.5)));
    case 'birch': return .42 * Math.sin(Math.PI * Math.pow(t, .55)) * (1 - .06 * (Math.floor(t * 22) % 2));
    case 'willow': return .1 * Math.sin(Math.PI * Math.pow(t, .9));
    default: return .32 * Math.sin(Math.PI * Math.pow(t, .85));
  }
}
function drawLeaf(g: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, kind: LeafKind, light: number, col?: string) {
  const ax = Math.cos(ang), ay = Math.sin(ang), px = -ay, py = ax, N = 26;
  g.beginPath();
  for (let i = 0; i <= N; i++) { const t = i / N, w = leafWidth(kind, t) * len; g.lineTo(x + ax * t * len + px * w, y + ay * t * len + py * w); }
  for (let i = N; i >= 0; i--) { const t = i / N, w = leafWidth(kind, t) * len; g.lineTo(x + ax * t * len - px * w, y + ay * t * len - py * w); }
  g.closePath();
  const gr = g.createLinearGradient(x + px * len * .3, y + py * len * .3, x - px * len * .3, y - py * len * .3);
  const l1 = Math.round(light * 255), l2 = Math.round(light * 205);
  gr.addColorStop(0, col ?? `rgb(${l1},${l1},${l1})`); gr.addColorStop(1, col ?? `rgb(${l2},${l2},${l2})`);
  g.fillStyle = gr; g.fill();
  g.strokeStyle = `rgba(0,0,0,.18)`; g.lineWidth = 1; g.stroke();
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + ax * len * .92, y + ay * len * .92); g.strokeStyle = 'rgba(40,40,30,.32)'; g.lineWidth = Math.max(1, len * .025); g.stroke();
}
function drawTwigCluster(g: CanvasRenderingContext2D, x0: number, y0: number, S: number, kind: LeafKind, r: () => number) {
  const bx = x0 + S / 2, by = y0 + S * .99, tx = x0 + S * (.4 + r() * .2), ty = y0 + S * .12;
  g.strokeStyle = '#6b5a48'; g.lineWidth = S * .012; g.lineCap = 'round';
  g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + (r() - .5) * S * .2, (by + ty) / 2, tx, ty); g.stroke();
  const len = S * ({ oak: .3, birch: .19, apple: .27, willow: .36, pine: .3, fir: .3 } as Record<LeafKind, number>)[kind];
  const n = kind === 'birch' ? 13 : kind === 'willow' ? 14 : kind === 'oak' ? 8 : 10;
  for (let i = 0; i < n; i++) {
    const t = .12 + .86 * (i / n) + (r() - .5) * .04, side = i % 2 ? 1 : -1;
    const x = bx + (tx - bx) * t, y = by + (ty - by) * t;
    const a = -Math.PI / 2 + side * (.55 + r() * .55) * (kind === 'willow' ? .7 : 1);
    drawLeaf(g, x, y, a, len * (.7 + r() * .45) * (1 - t * .25), kind, .62 + r() * .3);
  }
  drawLeaf(g, tx, ty + S * .03, -Math.PI / 2 + (r() - .5) * .4, len * .9, kind, .95);
}
function drawNeedles(g: CanvasRenderingContext2D, x0: number, y0: number, S: number, kind: LeafKind, r: () => number) {
  g.lineCap = 'round';
  if (kind === 'pine') { // Kiefernbüschel: Nadeln strahlen aus der Basis
    const bx = x0 + S / 2, by = y0 + S * .98;
    for (let i = 0; i < 150; i++) {
      const a = -Math.PI / 2 + (r() - .5) * 2.3, l = S * (.45 + r() * .45), sx = bx + (r() - .5) * S * .1, sy = by - r() * S * .25, v = 150 + r() * 105;
      g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.6 + r() * 1.6;
      g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + Math.cos(a) * l * .5, sy + Math.sin(a) * l * .5 - S * .03, sx + Math.cos(a) * l, sy + Math.sin(a) * l); g.stroke();
    }
    g.strokeStyle = '#6b4a38'; g.lineWidth = S * .025; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by - S * .3); g.stroke();
  } else { // Tannenzweig: Kamm aus flachen Nadeln
    const bx = x0 + S / 2, by = y0 + S * .99, ty = y0 + S * .04;
    const comb = (sx: number, sy: number, ex: number, ey: number, w: number, cnt: number) => {
      const dx = ex - sx, dy = ey - sy, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      for (let i = 0; i < cnt; i++) {
        const t = i / cnt, x = sx + dx * t, y = sy + dy * t, nl = w * (1 - t * .55) * (.85 + r() * .3);
        for (const s of [-1, 1]) {
          const a = Math.atan2(uy, ux) + s * (1.05 + r() * .25), v = 150 + r() * 100;
          g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 2.4 + r();
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * nl, y + Math.sin(a) * nl); g.stroke();
        }
      }
      g.strokeStyle = '#7a6450'; g.lineWidth = 3; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.stroke();
    };
    comb(bx, by, bx, ty, S * .16, 70);
    for (let k = 0; k < 4; k++) { const t = .2 + k * .18, sy = by + (ty - by) * t, s = k % 2 ? 1 : -1; comb(bx, sy, bx + s * S * .3 * (1 - t * .6), sy - S * .22, S * .09, 30); }
  }
}
function drawBlossoms(g: CanvasRenderingContext2D, x0: number, y0: number, S: number, r: () => number) {
  g.strokeStyle = '#6b5a48'; g.lineWidth = S * .012; g.lineCap = 'round';
  const bx = x0 + S / 2, by = y0 + S * .99; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + S * .05, y0 + S * .3); g.stroke();
  for (let i = 0; i < 4; i++) drawLeaf(g, bx, by - S * (.2 + i * .12), -Math.PI / 2 + (i % 2 ? 1 : -1) * .9, S * .2, 'apple', 1, i % 2 ? '#7fb04a' : '#8cc055');
  for (let i = 0; i < 9; i++) {
    const cx = x0 + S * (.18 + r() * .64), cy = y0 + S * (.12 + r() * .55), pr = S * (.055 + r() * .03), rot = r() * 6;
    for (let p = 0; p < 5; p++) {
      const a = rot + p * Math.PI * 2 / 5; g.fillStyle = p % 2 ? '#fff6f8' : '#ffe6ee';
      g.beginPath(); g.ellipse(cx + Math.cos(a) * pr * .75, cy + Math.sin(a) * pr * .75, pr * .7, pr * .5, a, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(220,120,150,.35)'; g.lineWidth = 1; g.stroke();
    }
    g.fillStyle = '#e8c840'; g.beginPath(); g.arc(cx, cy, pr * .28, 0, Math.PI * 2); g.fill();
  }
}
function drawStrand(g: CanvasRenderingContext2D, x0: number, y0: number, S: number, r: () => number) {
  // Weidenhängetrieb: Zelle oben = in der Welt unten, Blätter zeigen nach oben (= hängen)
  const bx = x0 + S / 2; g.strokeStyle = '#7a6a4a'; g.lineWidth = 2; g.beginPath(); g.moveTo(bx, y0 + S); g.lineTo(bx + (r() - .5) * 8, y0); g.stroke();
  for (let i = 0; i < 26; i++) { const t = i / 26, s = i % 2 ? 1 : -1; drawLeaf(g, bx + (r() - .5) * 6, y0 + S * (1 - t), -Math.PI / 2 + s * (.25 + r() * .3), S * (.16 + r() * .08), 'willow', .8 + r() * .2); }
}
function leafAtlas(kind: LeafKind): THREE.Texture {
  const hit = texCache.get('leaf-' + kind); if (hit) return hit;
  const C = 1024, S = 512, c = document.createElement('canvas'); c.width = c.height = C; const g = c.getContext('2d')!; const r = rng(kind.length * 991 + 7);
  const conifer = kind === 'pine' || kind === 'fir';
  const cell = (i: number, f: (x: number, y: number) => void) => { g.save(); g.beginPath(); g.rect((i % 2) * S, Math.floor(i / 2) * S, S, S); g.clip(); f((i % 2) * S + S * .02, Math.floor(i / 2) * S + S * .02); g.restore(); };
  const S2 = S * .96;
  for (const i of [0, 1, 3]) cell(i, (x, y) => {
    if (conifer) drawNeedles(g, x, y, S2, kind, r);
    else if (i === 3 && kind === 'willow') drawStrand(g, x, y, S2, r);
    else drawTwigCluster(g, x, y, S2, kind, r);
  });
  cell(2, (x, y) => drawBlossoms(g, x, y, S2, r));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set('leaf-' + kind, t); return t;
}

// ---------- Wachstum ----------
interface Node { p: THREE.Vector3; parent: number; kids: number[]; r: number; trunk: boolean; strand: boolean; tip: number; }
interface Card { c: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; cell: number; col: THREE.Color; ground: boolean; }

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

function crownTest(P: Preset, H: number, Rh: number, r: () => number) {
  const cb = P.crownBase * H, cy = (cb + H) / 2, ry = (H - cb) / 2;
  const clumps: { c: THREE.Vector3; rad: number; fy: number }[] = [];
  const mk = (n: number, yMin: number, sc: number, rad: number, fy: number) => {
    for (let i = 0; i < n; i++) { const d = unit(r); d.y = yMin + (1 - yMin) * Math.abs(d.y) * (d.y < 0 ? -1 : 1); d.normalize(); clumps.push({ c: new V(d.x * Rh * sc, cy + d.y * ry * sc, d.z * Rh * sc), rad: Rh * rad * (.8 + r() * .4), fy }); }
  };
  const inClump = (x: number, y: number, z: number) => clumps.some(k => { const dx = x - k.c.x, dy = (y - k.c.y) / k.fy, dz = z - k.c.z; return dx * dx + dy * dy + dz * dz < k.rad * k.rad; });
  const ell = (x: number, y: number, z: number, s: number, c = cy, R = Rh, RY = ry) => (x / R) ** 2 + ((y - c) / RY) ** 2 + (z / R) ** 2 < s * s;
  switch (P.shape) {
    case 'clumps': mk(10, -.25, .66, .42, 1); return (x: number, y: number, z: number) => y > cb && (ell(x, y, z, .6) || inClump(x, y, z));
    case 'round': mk(7, -.4, .6, .45, .9); return (x: number, y: number, z: number) => y > cb && (ell(x, y, z, .65) || inClump(x, y, z));
    case 'umbrella': mk(9, .05, .7, .5, .55); return (x: number, y: number, z: number) => y > cb && inClump(x, y, z);
    case 'teardrop': return (x: number, y: number, z: number) => { const t = (y - cb) / (H - cb); if (t < 0 || t > 1) return false; const rr = Rh * Math.pow(Math.sin(Math.PI * Math.pow(t, .7)), .9); return x * x + z * z < rr * rr; };
    case 'dome': { const c = cb + (H - cb) * .3; return (x: number, y: number, z: number) => y > cb && ell(x, y, z, 1, c, Rh, H - c); }
    default: return () => false;
  }
}

function growColonize(P: Preset, p: TreeParams, H: number, Rh: number, r: () => number): Node[] {
  const nodes: Node[] = []; const seg = P.seg * Math.sqrt(H / P.height);
  const inf = P.influence * (H / P.height) * (1.25 - p.branching * .5), kill = P.kill * (H / P.height) * (1.3 - p.branching * .6);
  const grid = new Grid(inf);
  const add = (pos: THREE.Vector3, parent: number, trunk = false, strand = false) => { const i = nodes.length; nodes.push({ p: pos, parent, kids: [], r: 0, trunk, strand, tip: 0 }); if (parent >= 0) nodes[parent].kids.push(i); grid.add(pos, i); return i; };
  // Stamm
  const lean = new V((r() - .5) * 2, 0, (r() - .5) * 2).normalize().multiplyScalar(P.lean);
  let cur = add(new V(0, 0, 0), -1, true); const cb = P.crownBase * H;
  while (nodes[cur].p.y < cb * .9) { const d = UP.clone().add(lean).add(unit(r).multiplyScalar(.06 + P.gnarl * .08)).normalize(); cur = add(nodes[cur].p.clone().addScaledVector(d, seg), cur, true); }
  // Anziehungspunkte
  const inside = crownTest(P, H, Rh, r); const att: THREE.Vector3[] = []; const want = Math.round(P.attractors * (.45 + p.branching * 1.1) * Math.sqrt(p.crown));
  for (let t = 0; att.length < want && t < want * 40; t++) { const x = (r() * 2 - 1) * Rh * 1.3, y = r() * H, z = (r() * 2 - 1) * Rh * 1.3; if (inside(x, y, z)) att.push(new V(x, y, z)); }
  let alive = att.map(() => true), grown = false; const sum = new Map<number, THREE.Vector3>(); const tmp = new V(), rd = new V();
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
      if (grown) break; // fertig
      const d = UP.clone().add(lean).add(unit(r).multiplyScalar(.05)).normalize(); cur = add(nodes[cur].p.clone().addScaledVector(d, seg), cur, true);
      if (nodes[cur].p.y > H) break; continue;
    }
    grown = true; let added = 0;
    for (const [i, s] of sum) {
      if (s.lengthSq() < 1e-4) continue; const n = nodes[i]; if (n.kids.length >= 4) continue;
      const d = s.normalize(); d.y += P.tropism; d.addScaledVector(unit(r, rd), P.jitter * (.5 + P.gnarl)); d.normalize();
      const np = n.p.clone().addScaledVector(d, seg);
      if (n.kids.some(k => nodes[k].p.distanceToSquared(np) < seg * seg * .2)) continue;
      add(np, i); added++;
    }
    if (!added) break;
  }
  // Glätten (gegen Zickzack), Stammfuß bleibt
  for (let pass = 0; pass < 2; pass++) {
    const np = nodes.map(n => n.p.clone());
    nodes.forEach((n, i) => { if (i === 0 || !n.kids.length || n.parent < 0) return; const avg = new V(); n.kids.forEach(k => avg.add(nodes[k].p)); avg.divideScalar(n.kids.length); np[i].multiplyScalar(.5).addScaledVector(nodes[n.parent].p, .25).addScaledVector(avg, .25); });
    nodes.forEach((n, i) => n.p.copy(np[i]));
  }
  // Weide: Hängetriebe
  if (P.strands) {
    const ends = nodes.map((n, i) => i).filter(i => !nodes[i].kids.length && nodes[i].p.y > cb + 1 && Math.hypot(nodes[i].p.x, nodes[i].p.z) > Rh * .25);
    for (const e of ends) {
      if (r() > .5 + p.density * .5) continue;
      const out = new V(nodes[e].p.x, 0, nodes[e].p.z).normalize(); const d = out.multiplyScalar(.6).add(new V(0, .5, 0)).normalize();
      const L = (1.6 + r() * 2.8) * H / P.height; let c = e, len = 0; const st = .3 * H / P.height;
      while (len < L && nodes[c].p.y > .7) { d.y -= .45; d.x += (r() - .5) * .1; d.normalize(); c = add(nodes[c].p.clone().addScaledVector(d, st), c, false, true); len += st; }
    }
  }
  return nodes;
}

function growWhorls(P: Preset, p: TreeParams, H: number, Rh: number, r: () => number): Node[] {
  const nodes: Node[] = [];
  const add = (pos: THREE.Vector3, parent: number, trunk = false) => { const i = nodes.length; nodes.push({ p: pos, parent, kids: [], r: 0, trunk, strand: false, tip: 0 }); if (parent >= 0) nodes[parent].kids.push(i); return i; };
  const seg = .35, lean = new V((r() - .5), 0, (r() - .5)).normalize().multiplyScalar(P.lean);
  let cur = add(new V(), -1, true); const trunk: number[] = [cur];
  while (nodes[cur].p.y < H) { const d = UP.clone().add(lean).add(unit(r).multiplyScalar(.02)).normalize(); cur = add(nodes[cur].p.clone().addScaledVector(d, seg), cur, true); trunk.push(cur); }
  const step = Math.max(.32, H * .034) * (1.35 - p.branching * .6);
  let az = r() * 6;
  for (let y = P.crownBase * H + r() * .2; y < H - .3; y += step * (.85 + r() * .3)) {
    const t = y / H, tn = trunk[Math.min(trunk.length - 1, Math.round(y / seg))];
    const cnt = 4 + Math.floor(r() * 3 + p.branching * 1.5); az += 1.3;
    const L = Math.pow(1 - t, .95) * Rh * (.85 + r() * .3) + .15;
    for (let j = 0; j < cnt; j++) {
      const a = az + j * Math.PI * 2 / cnt + (r() - .5) * .5;
      const d = new V(Math.cos(a), -.12 - .45 * (1 - t) * (.6 + r() * .5), Math.sin(a)).normalize();
      const sb = .26, steps = Math.max(1, Math.ceil(L / sb)); let c = tn;
      for (let s = 0; s < steps; s++) {
        d.y += .045; d.normalize(); c = add(nodes[c].p.clone().addScaledVector(d, sb), c);
        if (s % 2 === 0 && s < steps - 1) { // Seitenzweige
          const side = new V().crossVectors(d, UP).normalize().multiplyScalar(s % 4 ? 1 : -1);
          const ll = L * .38 * (1 - s / steps); let lc = c; const ld = side.multiplyScalar(.85).addScaledVector(d, .5); ld.y -= .08; ld.normalize();
          for (let q = 0; q < Math.ceil(ll / .22); q++) lc = add(nodes[lc].p.clone().addScaledVector(ld, .22), lc);
        }
      }
    }
  }
  return nodes;
}

function radii(nodes: Node[], P: Preset, p: TreeParams, H: number) {
  const twig = P.twigR * Math.sqrt(H / P.height);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (!n.kids.length) { n.r = n.strand ? twig * .55 : twig; n.tip = 0; continue; }
    let s = 0, tip = 99; for (const k of n.kids) { s += Math.pow(nodes[k].r, 2.5); tip = Math.min(tip, nodes[k].tip + 1); }
    n.r = Math.pow(s, 1 / 2.5); n.tip = tip;
  }
  const target = P.trunkR * H * p.trunk, base = nodes[0].r;
  if (base > twig) for (const n of nodes) n.r = twig + (n.r - twig) * (target - twig) / (base - twig);
  for (const n of nodes) if (n.trunk && n.p.y < .9) n.r *= 1 + .55 * Math.pow(1 - n.p.y / .9, 2); // Wurzelanlauf
}

// ---------- Geometrie ----------
class Buf { pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = []; get n() { return this.pos.length / 3; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setIndex(this.idx); g.computeBoundingSphere(); return g; } }

function barkGeo(nodes: Node[], P: Preset, H: number, lod: number) {
  const b = new Buf(); const scale = P.barkScale * Math.max(.6, H / P.height);
  const minR = lod === 0 ? 0 : P.twigR * Math.sqrt(H / P.height) * 2.2;
  const main = nodes.map(n => n.kids.length ? n.kids.reduce((a, k) => nodes[k].r > nodes[a].r ? k : a, n.kids[0]) : -1);
  const starts: number[] = [0]; nodes.forEach((n, i) => { if (n.parent >= 0 && main[n.parent] !== i) starts.push(i); });
  const T = new V(), N = new V(), B = new V(), d = new V();
  for (const s of starts) {
    const n0 = nodes[s]; if (n0.r < minR) continue;
    const ids: number[] = []; if (n0.parent >= 0) ids.push(n0.parent); for (let c = s; c >= 0; c = main[c]) { if (lod && nodes[c].r < minR * .6 && ids.length > 2) break; ids.push(c); }
    let pts = ids.map(i => nodes[i].p), rs = ids.map((i, k) => k === 0 && n0.parent >= 0 ? nodes[s].r * 1.02 : nodes[i].r);
    if (lod && pts.length > 3) { const keep = pts.map((_, k) => k === 0 || k === pts.length - 1 || k % 2 === 0); pts = pts.filter((_, k) => keep[k]); rs = rs.filter((_, k) => keep[k]); }
    if (pts.length < 2) continue;
    const R0 = rs[0], segs0 = R0 > .2 ? 12 : R0 > .08 ? 9 : R0 > .035 ? 6 : R0 > .015 ? 5 : 4;
    const segs = lod ? Math.max(3, Math.round(segs0 * .5)) : segs0;
    const uRep = Math.max(1, Math.round(Math.PI * 2 * R0 / scale));
    T.subVectors(pts[1], pts[0]).normalize(); N.set(T.y, -T.x, 0); if (N.lengthSq() < .01) N.set(0, T.z, -T.y); N.normalize();
    let vAcc = 0; const base = b.n;
    for (let k = 0; k < pts.length; k++) {
      if (k > 0) vAcc += pts[k].distanceTo(pts[k - 1]) / scale;
      T.subVectors(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize();
      N.addScaledVector(T, -N.dot(T)).normalize(); B.crossVectors(T, N);
      const R = k === pts.length - 1 && !nodes[ids[ids.length - 1]].kids.length ? rs[k] * .35 : rs[k];
      const ao = .62 + .38 * Math.min(1, pts[k].y / 1.4);
      for (let j = 0; j <= segs; j++) {
        const a = j / segs * Math.PI * 2; d.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
        b.pos.push(pts[k].x + d.x * R, pts[k].y + d.y * R, pts[k].z + d.z * R); b.nor.push(d.x, d.y, d.z); b.uv.push(j / segs * uRep, vAcc); b.col.push(ao, ao, ao);
      }
    }
    for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < segs; j++) {
      const a = base + k * (segs + 1) + j, c = a + segs + 1; b.idx.push(a, a + 1, c, a + 1, c + 1, c); // Außenseite nach außen (vorher invertiert)
    }
  }
  return b.geo();
}

function leafCards(nodes: Node[], P: Preset, p: TreeParams, H: number, Rh: number, r: () => number): Card[] {
  const cards: Card[] = []; const pal = P.colors[p.season]; if (!pal.length) return cards;
  const sz = P.leafSize * Math.pow(H / P.height, .35), cb = P.crownBase * H, center = new V(0, (cb + H) / 2, 0);
  const col = (ao: number) => { const c = new THREE.Color(pal[Math.floor(r() * pal.length)]); c.offsetHSL((r() - .5) * .03, (r() - .5) * .1, (r() - .5) * .07); return c.multiplyScalar(ao); };
  const conifer = P.leaf === 'pine' || P.leaf === 'fir', cells = conifer ? (P.leaf === 'fir' ? [0, 1, 3] : [0, 1, 3]) : P.leaf === 'willow' ? [0, 1] : [0, 1, 3];
  const springTips = P.evergreen && p.season === 'fruehling';
  nodes.forEach((n, i) => {
    if (P.leaf === 'fir' && n.trunk && n.p.y > H * .35) { // Tanne: Nadeln am oberen Stamm füllen die Spitze
      for (let q = 0; q < Math.floor(p.density * 2.2 + r()); q++) {
        const v = new V((r() - .5) * .8, 1, (r() - .5) * .8).normalize().multiplyScalar(sz * .45), u = new V().crossVectors(v, unit(r)).normalize().multiplyScalar(sz * .4);
        const c = col(.9); if (springTips) c.lerp(new THREE.Color(0x8cc060), .4);
        cards.push({ c: n.p.clone().addScaledVector(v, .2), u, v, cell: 3, col: c, ground: false });
      }
      return;
    }
    if (n.trunk || n.parent < 0) return;
    if (P.leaf === 'fir') { // flache Zweige entlang der Äste
      const k = p.density * P.leafPerNode * (n.tip < 3 ? 1.3 : .8); for (let q = 0; q < Math.floor(k + r()); q++) {
        const dir = n.p.clone().sub(nodes[n.parent].p).normalize(); const side = new V().crossVectors(dir, UP).normalize();
        const v = dir.clone().add(side.clone().multiplyScalar((r() - .5) * 1.2)).normalize().multiplyScalar(sz * .5);
        const u = new V().crossVectors(v, UP).normalize().add(new V(0, (r() - .5) * 2.4, 0)).normalize().multiplyScalar(sz * .42);
        const ao = .64 + .36 * Math.min(1, Math.hypot(n.p.x, n.p.z) / Math.max(.5, Rh * (1 - n.p.y / H)));
        const c = col(ao); if (springTips && n.tip < 2) c.lerp(new THREE.Color(0x8cc060), .55);
        cards.push({ c: n.p.clone().addScaledVector(v, .7), u, v, cell: cells[Math.floor(r() * cells.length)], col: c, ground: false });
      }
      return;
    }
    if (n.strand) { // Weide: hängende Karten entlang der Triebe
      const dir = n.p.clone().sub(nodes[n.parent].p).normalize();
      for (let q = 0; q < Math.floor(p.density * 1.6 + r()); q++) { const u = new V().crossVectors(dir, unit(r)).normalize().multiplyScalar(sz * .3);
        cards.push({ c: n.p.clone().add(unit(r).multiplyScalar(.08)), u, v: dir.clone().multiplyScalar(sz * .6), cell: 3, col: col(.8 + r() * .2), ground: false }); }
      return;
    }
    if (n.tip > P.leafTip) return;
    const k = p.density * P.leafPerNode * (n.tip === 0 ? 1.4 : .8);
    for (let q = 0; q < Math.floor(k + r()); q++) {
      const out = n.p.clone().sub(center).normalize();
      const v = unit(r).multiplyScalar(.6).addScaledVector(out, .55).add(new V(0, .3, 0)).normalize();
      const u = new V().crossVectors(v, unit(r)).normalize().multiplyScalar(sz * .5);
      const dist = n.p.distanceTo(center) / Math.max(Rh, (H - cb) / 2); const ao = .42 + .5 * Math.min(1, dist * dist);
      const c = col(ao); if (springTips && n.tip === 0) c.lerp(new THREE.Color(0x90c860), .5);
      cards.push({ c: n.p.clone().addScaledVector(v, sz * .42), u, v: v.multiplyScalar(sz * .5), cell: cells[Math.floor(r() * cells.length)], col: c, ground: false });
    }
  });
  // Herbst: Laub am Boden
  if (p.season === 'herbst' && !P.evergreen) for (let i = 0; i < 140 * p.density; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * Rh * 1.15, s = sz * (.4 + r() * .3), rot = r() * 6;
    cards.push({ c: new V(Math.cos(a) * d, .015 + i * .0002, Math.sin(a) * d), u: new V(Math.cos(rot) * s, 0, Math.sin(rot) * s), v: new V(-Math.sin(rot) * s, 0, Math.cos(rot) * s), cell: cells[i % 2], col: col(.85), ground: true });
  }
  return cards;
}

function blossoms(nodes: Node[], P: Preset, p: TreeParams, H: number, r: () => number): { cards: Card[]; fruits: { c: THREE.Vector3; rad: number; col: THREE.Color }[] } {
  const cards: Card[] = [], fruits: { c: THREE.Vector3; rad: number; col: THREE.Color }[] = [];
  if (!P.fruit) return { cards, fruits };
  const sz = P.leafSize * .8;
  nodes.forEach(n => {
    if (n.trunk || n.tip > 1) return;
    if (p.season === 'fruehling' && r() < .75 * p.density + .15) {
      const v = unit(r).multiplyScalar(.5).add(new V(0, .5, 0)).normalize(); const u = new V().crossVectors(v, unit(r)).normalize().multiplyScalar(sz * .5);
      cards.push({ c: n.p.clone().addScaledVector(v, sz * .4), u, v: v.multiplyScalar(sz * .5), cell: 2, col: new THREE.Color(1, 1, 1), ground: false });
    }
    if ((p.season === 'sommer' && r() < .2) || (p.season === 'herbst' && r() < .3)) {
      const autumn = p.season === 'herbst', c = new THREE.Color(autumn ? (r() < .7 ? 0xc0302a : 0xd8a030) : 0x8ab040); c.offsetHSL(0, 0, (r() - .5) * .08);
      fruits.push({ c: n.p.clone().add(new V((r() - .5) * .1, -.09, (r() - .5) * .1)), rad: autumn ? .055 : .035, col: c });
    }
  });
  if (p.season === 'herbst') for (let i = 0; i < 8; i++) { const a = r() * 6.28, d = r() * 2.2; fruits.push({ c: new V(Math.cos(a) * d, .045, Math.sin(a) * d), rad: .05, col: new THREE.Color(0xa83026) }); }
  return { cards, fruits };
}

function cardGeo(cards: Card[], center: THREE.Vector3, pick: (i: number) => boolean, grow: number) {
  const b = new Buf(); const corners = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]; const p = new V(), nn = new V();
  cards.forEach((c, i) => {
    if (!pick(i)) return; const base = b.n, cu = (c.cell % 2) * .5, cv = (1 - Math.floor(c.cell / 2)) * .5;
    for (const [x, y, uu, vv] of corners) {
      p.copy(c.c).addScaledVector(c.u, x * grow).addScaledVector(c.v, y * grow);
      if (c.ground) nn.set(0, 1, 0); else nn.subVectors(p, center).normalize().multiplyScalar(.6).add(new V(0, .8, 0)).normalize();
      b.pos.push(p.x, p.y, p.z); b.nor.push(nn.x, nn.y, nn.z); b.uv.push(cu + .004 + uu * .492, cv + .004 + vv * .492); b.col.push(c.col.r, c.col.g, c.col.b);
    }
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3, base, base + 2, base + 1, base, base + 3, base + 2); // Rückseite mit gleicher (gebogener) Normale
  });
  return b.geo();
}

function fruitGeo(fruits: { c: THREE.Vector3; rad: number; col: THREE.Color }[], detail: number) {
  const ico = new THREE.IcosahedronGeometry(1, detail); const pa = ico.getAttribute('position'); const b = new Buf();
  for (const f of fruits) {
    const base = b.n;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); b.pos.push(f.c.x + x * f.rad, f.c.y + y * f.rad * .88, f.c.z + z * f.rad); b.nor.push(x, y, z); b.col.push(f.col.r, f.col.g, f.col.b); }
    for (let i = 0; i < pa.count; i++) b.idx.push(base + i);
  }
  ico.dispose(); return b.geo();
}

const tris = (g: THREE.Object3D) => { let t = 0; g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; }); return Math.round(t); };

// LOD2: Baum von vorn und von der Seite in eine Textur rendern, zwei gekreuzte Ebenen
function impostor(renderer: THREE.WebGLRenderer, src: THREE.Group, name: string): THREE.Group {
  const box = new THREE.Box3().setFromObject(src); const S = Math.max(box.max.y * 1.02, (box.max.x - box.min.x) * 1.04, (box.max.z - box.min.z) * 1.04);
  const px = 512, rt = new THREE.WebGLRenderTarget(px, px, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene(); const tree = src.clone(); sc.add(tree);
  sc.add(new THREE.HemisphereLight(0xdfeaff, 0x5a4a3a, 1.3)); const dl = new THREE.DirectionalLight(0xfff2dc, 2.2); sc.add(dl);
  const cam = new THREE.OrthographicCamera(-S / 2, S / 2, S, 0, .1, 300);
  const out = document.createElement('canvas'); out.width = px * 2; out.height = px; const g = out.getContext('2d')!;
  const buf = new Uint8Array(px * px * 4); const amp = WIND.uWA.value; WIND.uWA.value = 0;
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  [[0, 0, 100], [100, 0, 0]].forEach(([x, , z], k) => {
    cam.position.set(x, 0, z); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); dl.position.set(x * .6 + 40, 80, z * .6 + 40);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x3a4a2a, 0); renderer.clear(); renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, px, px, buf);
    const img = g.createImageData(px, px);
    for (let y = 0; y < px; y++) img.data.set(buf.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
    g.putImageData(img, k * px, 0);
  });
  renderer.setRenderTarget(prevRT); renderer.setClearColor(prevClear, prevA); WIND.uWA.value = amp; rt.dispose();
  const tex = new THREE.CanvasTexture(out); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const b = new Buf(); const h = S / 2;
  const quad = (pts: number[][], u0: number) => { const base = b.n; pts.forEach(([x, y, z, u, v]) => { b.pos.push(x, y, z); b.nor.push(0, 1, 0); b.uv.push(u0 + u * .5, v); b.col.push(1, 1, 1); }); b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); };
  quad([[-h, 0, 0, 0, 0], [h, 0, 0, 1, 0], [h, S, 0, 1, 1], [-h, S, 0, 0, 1]], 0);
  quad([[0, 0, h, 0, 0], [0, 0, -h, 1, 0], [0, S, -h, 1, 1], [0, S, h, 0, 1]], .5);
  const m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: .5, side: THREE.DoubleSide, name: name + '_Impostor' });
  const mesh = new THREE.Mesh(b.geo(), m); mesh.name = name + '_Impostor'; const grp = new THREE.Group(); grp.add(mesh); return grp;
}

export function generateTree(p: TreeParams, renderer: THREE.WebGLRenderer): TreeResult {
  const t0 = performance.now(); const P = PRESETS[p.species]; const r = rng(p.seed * 7919 + p.species.length * 131);
  const H = p.height, Rh = P.crownW * H * p.crown;
  const nodes = P.shape === 'whorl' ? growWhorls(P, p, H, Rh, r) : growColonize(P, p, H, Rh, r);
  radii(nodes, P, p, H);
  const cards = leafCards(nodes, P, p, H, Rh, r); const bl = blossoms(nodes, P, p, H, r); const allCards = cards.concat(bl.cards);
  const center = new V(0, (P.crownBase * H + H) / 2, 0);
  const nm = P.name;
  const barkMat = new THREE.MeshStandardMaterial({ name: nm + '_Rinde', map: barkTex(P.bark, P.barkTint), roughness: .95, vertexColors: true }); windify(barkMat, false);
  const leafMat = new THREE.MeshStandardMaterial({ name: nm + '_Laub', map: leafAtlas(P.leaf), alphaTest: .42, roughness: .78, vertexColors: true }); windify(leafMat, true);
  const fruitMat = new THREE.MeshStandardMaterial({ name: nm + '_Frucht', roughness: .42, vertexColors: true }); windify(fruitMat, false);
  const lods: THREE.Group[] = [];
  for (const lod of [0, 1]) {
    const g = new THREE.Group(); g.name = `${nm}_LOD${lod}`;
    const bark = new THREE.Mesh(barkGeo(nodes, P, H, lod), barkMat); bark.name = nm + '_Rinde'; bark.castShadow = true; bark.receiveShadow = true; g.add(bark);
    if (allCards.length) {
      const pick = lod === 0 ? () => true : (i: number) => allCards[i].ground ? i % 3 === 0 : i % 3 === 0 || allCards[i].cell === 2 && i % 2 === 0;
      const leaves = new THREE.Mesh(cardGeo(allCards, center, pick, lod === 0 ? 1 : 1.55), leafMat); leaves.name = nm + '_Laub'; leaves.castShadow = true; leaves.receiveShadow = lod === 0 ? false : false; g.add(leaves);
    }
    if (bl.fruits.length) { const f = new THREE.Mesh(fruitGeo(lod ? bl.fruits.filter((_, i) => i % 2 === 0) : bl.fruits, lod ? 0 : 1), fruitMat); f.name = nm + '_Fruechte'; f.castShadow = true; g.add(f); }
    lods.push(g);
  }
  lods.push(impostor(renderer, lods[0], nm)); lods[2].name = `${nm}_LOD2`;
  return { lods, height: H, tris: lods.map(tris), nodes: nodes.length, ms: Math.round(performance.now() - t0) };
}

export function disposeTree(t: TreeResult) {
  const mats = new Set<THREE.Material>();
  for (const g of t.lods) g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); mats.add(m.material as THREE.Material); } });
  for (const m of mats) { if ((m as THREE.MeshBasicMaterial).map && m.name.endsWith('_Impostor')) (m as THREE.MeshBasicMaterial).map!.dispose(); m.dispose(); }
}
