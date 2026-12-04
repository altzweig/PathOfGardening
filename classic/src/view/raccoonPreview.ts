// Vorschau /classic/waschbaer.html: realistischer Waschbär (Sculpt -> Retopologie -> Rig -> Animationen).
// Entwickler-Parameter: ?stage=sculpt  &sheet=turn|head  &nobar
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { denseMesh } from './raccoon/sculpt';
import { buildCage, subdivide } from './raccoon/topo';
import type { Cage } from './subdiv';
import { makeRaccoon, ViewMode } from './raccoon/raccoon';
import { TESTS, CLIPS } from './raccoon/anims';
import { pose as mkPose, REST } from './raccoon/rig';

const Q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a3d40);
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; (scene as any).environmentIntensity = .28;
const key = new THREE.DirectionalLight(0xfff1e0, 1.25); key.position.set(1.5, 3, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .01;
Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.6, bottom: -.6, near: .3, far: 12 }); key.target.position.set(0, .45, 0); scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0xa8c0ff, .4); fill.position.set(-3, 1.5, 1.5); scene.add(fill);
const rim = new THREE.DirectionalLight(0xffffff, .7); rim.position.set(-1, 2.5, -3); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xdde4f0, 0x4a4238, .32));
const ground = new THREE.Mesh(new THREE.CircleGeometry(3, 64), new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const stage = Q.get('stage') ?? 'sculpt';
const root = new THREE.Group(); scene.add(root);
if (stage === 'sculpt') {
  const t0 = performance.now(), D = denseMesh(+(Q.get('cell') ?? .005));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(D.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(D.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(D.col, 3)); g.setIndex(new THREE.BufferAttribute(D.idx, 1));
  const clay = Q.has('clay');
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: !clay, color: clay ? 0xb9b2a8 : 0xffffff, roughness: .85 })); m.castShadow = m.receiveShadow = true; root.add(m);
  console.log(`Sculpt: ${D.idx.length / 3} Dreiecke in ${Math.round(performance.now() - t0)} ms`);
}

/** Käfig/Subdivision-Stufe als graues Modell mit Quad-Kanten (Stufe 2) */
function cageMesh(c: Cage, wire: boolean, tint = false) {
  const nv = c.A.length, pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx: number[] = [], ln: number[] = [], seen = new Set<string>();
  c.A.forEach((a, i) => { pos.set([a[0], a[1], a[2]], i * 3); col.set([.72, .7, .66], i * 3); });
  for (const F of c.F) {
    const v = F.v; for (let k = 1; k < v.length - 1; k++) idx.push(v[0], v[k], v[k + 1]);
    if (tint && F.tag) for (const i of v) col.set([.75, .45, .45], i * 3);
    for (let k = 0; k < v.length; k++) { const a = v[k], b = v[(k + 1) % v.length], e = a < b ? a + ',' + b : b + ',' + a; if (!seen.has(e)) { seen.add(e); ln.push(a, b); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const grp = new THREE.Group(), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: Q.has('double') ? THREE.DoubleSide : THREE.FrontSide }));
  m.castShadow = m.receiveShadow = true; grp.add(m);
  if (wire) { const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); lg.setIndex(ln); grp.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x14171a }))); }
  return grp;
}
if (stage === 'topo') {
  const T = buildCage(), lv = +(Q.get('level') ?? 0);
  console.log('Käfig: ' + JSON.stringify(T.stats));
  root.add(cageMesh(lv ? subdivide(T.cage, lv) : T.cage, !Q.has('nowire'), true));
}
if (stage === 'rig') {
  const t0 = performance.now(), coon = makeRaccoon({ level: +(Q.get('level') ?? 2) });
  // mehrere Testposen überlagern: ?pose=stand,jaw (spätere überschreiben nur ihre Abweichung von der Ruhepose)
  let p = REST; for (const n of (Q.get('pose') ?? 'tpose').split(',')) { const tp = TESTS[n]; if (!tp) continue; const d: Record<string, number> = {}; for (const k in tp) if (tp[k] !== REST[k]) d[k] = tp[k]; p = mkPose(p, d); }
  coon.setPose(p); coon.setView((Q.get('view') ?? 'skin') as ViewMode); root.add(coon.root);
  if (Q.has('bones')) { const h = new THREE.SkeletonHelper(coon.bones[0]); (h.material as THREE.LineBasicMaterial).depthTest = false; h.renderOrder = 9; scene.add(h); }
  console.log(`Haut: ${coon.skin.nv} Ecken, ${coon.skin.nq} Quads, ${coon.bones.length} Knochen, ${Math.round(performance.now() - t0)} ms`);
}
// Filmstreifen für Animationstests: ?stage=anim&clip=walk&strip=8[&cams=side,front][&t0=..&t1=..]
let strip: { coon: ReturnType<typeof makeRaccoon>; fn: (t: number) => Record<string, number>; times: number[]; cams: string[] } | null = null;
if (stage === 'anim' && Q.has('strip')) {
  const coon = makeRaccoon({ level: +(Q.get('level') ?? 1) }), def = CLIPS.find(c => c.name === (Q.get('clip') ?? 'idle'))!, n = +Q.get('strip')!;
  const t0 = +(Q.get('t0') ?? 0), t1 = +(Q.get('t1') ?? def.dur), times = Array.from({ length: n }, (_, i) => t0 + (t1 - t0) * i / (def.loop && !Q.has('t1') ? n : n - 1));
  coon.setView((Q.get('view') ?? 'skin') as ViewMode); root.add(coon.root); strip = { coon, fn: def.fn, times, cams: (Q.get('cams') ?? 'side,front').split(',') };
}
const STRIP_CAMS: Record<string, { p: number[]; t: number[]; fov: number }> = {
  side: { p: [3.6, .5, .05], t: [0, .42, .05], fov: 17 }, front: { p: [0, .5, 3.6], t: [0, .42, 0], fov: 17 }, q: { p: [2.4, .8, 2.6], t: [0, .42, 0], fov: 17 },
  wide: { p: [4.6, .55, .4], t: [0, .42, .4], fov: 22 }, face: { p: [.25, .72, 1.3], t: [0, .66, .1], fov: 14 }, top: { p: [0, 3.6, .3], t: [0, .4, .1], fov: 17 }, back: { p: [-1.6, .8, -3.0], t: [0, .42, 0], fov: 17 } };

const cam = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, .02, 50);
const ctl = new OrbitControls(cam, r.domElement); ctl.enableDamping = true; ctl.target.set(0, .47, 0); cam.position.set(1.2, .8, 2.6); ctl.update();
addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });

// Kontaktbögen für Tests: mehrere Ansichten in einem Bild
interface Tile { p: number[]; t: number[]; fov?: number }
const SHEETS: Record<string, { cols: number; tiles: Tile[] }> = {
  turn: { cols: 3, tiles: [
    { p: [0, .46, 3.0], t: [0, .44, 0] }, { p: [2.1, .66, 2.1], t: [0, .44, 0] }, { p: [3.0, .46, -.15], t: [0, .44, -.15] },
    { p: [0, .46, -3.0], t: [0, .44, 0] }, { p: [-2.1, .86, -2.1], t: [0, .44, -.1] }, { p: [0, 3.5, .01], t: [0, .4, -.1] } ] },
  head: { cols: 3, tiles: [
    { p: [0, .79, .95], t: [0, .79, 0] }, { p: [.6, .86, .72], t: [0, .79, .05] }, { p: [.95, .79, .07], t: [0, .79, .07] },
    { p: [0, 1.7, .26], t: [0, .79, .06] }, { p: [0, .58, .9], t: [0, .78, .07] }, { p: [-.55, .84, -.7], t: [0, .8, .02] } ] },
  face: { cols: 3, tiles: [{ p: [0, .77, .95], t: [0, .77, .02], fov: 16 }, { p: [.62, .84, .72], t: [0, .77, .05], fov: 16 }, { p: [.95, .77, .09], t: [0, .77, .07], fov: 16 }] },
  body: { cols: 4, tiles: [
    { p: [0, .5, 3.3], t: [0, .42, 0] }, { p: [2.3, .7, 2.3], t: [0, .42, 0] }, { p: [3.3, .5, 0], t: [0, .42, 0] }, { p: [-2.0, .9, -2.6], t: [0, .42, 0] } ] },
  paws: { cols: 3, tiles: [
    { p: [.38, 1.3, .02], t: [.38, .6, 0], fov: 14 }, { p: [.38, -.1, .02], t: [.38, .6, 0], fov: 14 }, { p: [.85, .78, .5], t: [.37, .6, 0], fov: 14 },
    { p: [.09, .5, .5], t: [.09, .02, .05], fov: 14 }, { p: [.75, .1, .08], t: [.09, .04, .03], fov: 14 }, { p: [.3, .3, .65], t: [.09, .03, .03], fov: 14 } ] },
};
const sheet = SHEETS[Q.get('sheet') ?? ''];
function renderSheet() {
  const { cols, tiles } = sheet, rows = Math.ceil(tiles.length / cols), W = innerWidth / cols, H = innerHeight / rows, c = new THREE.PerspectiveCamera(22, W / H, .02, 50);
  r.setScissorTest(true);
  tiles.forEach((t, i) => {
    const x = (i % cols) * W, y = innerHeight - (Math.floor(i / cols) + 1) * H;
    r.setViewport(x, y, W, H); r.setScissor(x, y, W, H);
    c.fov = t.fov ?? 22; c.updateProjectionMatrix(); c.position.set(t.p[0], t.p[1], t.p[2]); c.lookAt(t.t[0], t.t[1], t.t[2]); r.render(scene, c);
  });
  r.setScissorTest(false);
}
if (Q.has('cam')) { const c = Q.get('cam')!.split(',').map(Number); cam.position.set(c[0], c[1], c[2]); ctl.target.set(c[3], c[4], c[5]); if (c[6]) { cam.fov = c[6]; cam.updateProjectionMatrix(); } ctl.update(); }
if (Q.has('nobar')) document.getElementById('bar')!.style.display = 'none';
(window as any).__ready = true;
function renderStrip() {
  const S = strip!, cols = S.times.length, rows = S.cams.length, Wd = innerWidth / cols, H = innerHeight / rows, c = new THREE.PerspectiveCamera(17, Wd / H, .02, 50);
  r.setScissorTest(true);
  S.times.forEach((t, i) => { S.coon.setPose(S.fn(t)); S.cams.forEach((cn, j) => {
    const C = STRIP_CAMS[cn], x = i * Wd, y = innerHeight - (j + 1) * H; r.setViewport(x, y, Wd, H); r.setScissor(x, y, Wd, H);
    c.fov = C.fov; c.updateProjectionMatrix(); c.position.set(C.p[0], C.p[1], C.p[2]); c.lookAt(C.t[0], C.t[1], C.t[2]); r.render(scene, c); }); });
  r.setScissorTest(false);
}
r.setAnimationLoop(() => { if (strip) renderStrip(); else if (sheet) renderSheet(); else { ctl.update(); r.render(scene, cam); } });
