// Baumgenerator: Texturen (Haupt-Thread, Canvas). Rinde aus dem Quaternius-Pack (CC0), Birke prozedural, Blattatlanten gemalt.
import * as THREE from 'three';
import { rng } from './growth';
import type { BarkKind, LeafKind } from './params';

const texCache = new Map<string, THREE.Texture>();
// Rinde: Quaternius-Textur auf mittlere Helligkeit normiert und mit der Artfarbe eingebacken (bleibt so auch im GLB erhalten)
export function barkTex(kind: BarkKind, tint: number): THREE.Texture {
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
    case 'poplar': return .46 * Math.pow(Math.sin(Math.PI * Math.pow(t, .5)), 1.2);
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
  const len = S * ({ oak: .3, birch: .19, apple: .27, willow: .36, pine: .3, fir: .3, poplar: .2 } as Record<LeafKind, number>)[kind];
  const n = kind === 'birch' || kind === 'poplar' ? 13 : kind === 'willow' ? 14 : kind === 'oak' ? 8 : 10;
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
export function leafAtlas(kind: LeafKind): THREE.Texture {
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

