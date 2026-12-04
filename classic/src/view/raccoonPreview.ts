// Vorschau /classic/waschbaer.html (04.12.2026): realistischer Waschbär mit Quad-Netz, Rig und Animationen.
// Knöpfe oben: Darstellung (Fell/Glatt/Ton/Netz), Subdivision-Stufe, Skelett, Kamera, Zeitlupe. Knöpfe unten: Animationen.
// Parameter für Tests: ?clip=walk&t=0.3 (eingefroren)  &view=fur|skin|clay|wire  &level=0|1|2  &preset=full|face|side|back  &cam=x,y,z,tx,ty,tz,fov  &bones  &nobar
// Entwicklungsstufen: ?stage=sculpt | ?stage=topo&level=1 | ?stage=rig&pose=stand,jaw | ?stage=anim&clip=walk&strip=8&cams=side,front | &sheet=turn|head|face|body|paws
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { denseMesh } from './raccoon/sculpt';
import { buildCage, subdivide } from './raccoon/topo';
import type { Cage } from './subdiv';
import { makeRaccoon, makeAnimator, Raccoon, Animator, ViewMode } from './raccoon/raccoon';
import { TESTS, CLIPS, bakeClips } from './raccoon/anims';
import { pose as mkPose, REST } from './raccoon/rig';

const Q = new URLSearchParams(location.search);
const phone = Math.min(innerWidth, innerHeight) < 600, stage = Q.get('stage') ?? 'show', dev = stage !== 'show';
// MSAA auf der Zeichenfläche: das Fell wird über Alpha-to-Coverage geglättet
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: Q.has('t') || dev, powerPreference: 'high-performance' });
r.setPixelRatio(Math.min(phone ? 1.75 : 2, devicePixelRatio)); r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.appendChild(r.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; (scene as any).environmentIntensity = .28;
{ // Hintergrund: ruhiger Studio-Verlauf
  const c = document.createElement('canvas'); c.width = 4; c.height = 256; const x = c.getContext('2d')!, g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#2b2d31'); g.addColorStop(.6, '#3d4043'); g.addColorStop(1, '#2e3032'); x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = dev ? new THREE.Color(0x3a3d40) : t;
}
const key = new THREE.DirectionalLight(0xfff1e0, 1.5); key.position.set(1.5, 3, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .01;
Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 1.6, bottom: -.6, near: .3, far: 12 }); key.target.position.set(0, .45, 0); scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0xa8c0ff, .45); fill.position.set(-3, 1.5, 1.5); scene.add(fill);
const rim = new THREE.DirectionalLight(0xffffff, .9); rim.position.set(-1, 2.5, -3); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xdde4f0, 0x4a4238, .36));

// Boden: Raster, das unter der Figur durchläuft (Laufband), damit Gehen, Rennen und der Sprung als Strecke sichtbar sind
const GROUND = 14;
const groundTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d')!; x.fillStyle = '#5c5f61'; x.fillRect(0, 0, 512, 512);
  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${rnd() < .5 ? '30,32,34' : '150,152,150'},${.04 + rnd() * .08})`; const w = 1 + rnd() * 3; x.fillRect(rnd() * 512, rnd() * 512, w, w); }
  for (let i = 0; i < 4; i++) { x.fillStyle = i ? 'rgba(25,27,29,.2)' : 'rgba(20,22,24,.55)'; x.fillRect(i * 128 - (i ? .5 : 1), 0, i ? 1 : 2, 512); x.fillRect(0, i * 128 - (i ? .5 : 1), 512, i ? 1 : 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(GROUND, GROUND); t.anisotropy = 8; return t;
})();
{
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, '#fff'); g.addColorStop(.3, '#fff'); g.addColorStop(.62, '#000'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND, GROUND), new THREE.MeshStandardMaterial({ map: groundTex, alphaMap: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
}
/** Boden um diesen Weg unter der Figur nach hinten schieben */
let travelled = 0; const scrollGround = (d: number) => { travelled += d; groundTex.offset.y = -(travelled % 1); };

const cam = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, .02, 50);
const ctl = new OrbitControls(cam, r.domElement); ctl.enableDamping = true; ctl.enablePan = false; ctl.minDistance = .3; ctl.maxDistance = 7; ctl.maxPolarAngle = 1.6;
ctl.target.set(0, .44, 0); cam.position.set(1.2, .8, 2.6); ctl.update();
addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
const el = (id: string) => document.getElementById(id)!;
if (Q.has('nobar') || dev) { el('bar').style.display = 'none'; el('top').style.display = 'none'; }

// ====================== Vorschau ======================
function show() {
  let level = +(Q.get('level') ?? 2), view = (Q.get('view') ?? 'fur') as ViewMode, bonesOn = Q.has('bones'), slow = false, preset = Q.get('preset') ?? 'full';
  const shells = +(Q.get('shells') ?? (phone ? 12 : 22)), clips = bakeClips();
  let coon: Raccoon | null = null, anim: Animator, helper: THREE.SkeletonHelper | null = null;
  const head = new THREE.Vector3();
  function setBones(on: boolean) {
    bonesOn = on; if (on && !helper) { helper = new THREE.SkeletonHelper(coon!.bones[0]); const m = helper.material as THREE.LineBasicMaterial; m.depthTest = false; m.transparent = true; helper.renderOrder = 99; scene.add(helper); }
    if (helper) helper.visible = on;
  }
  function build(clip: string) {
    if (coon) { scene.remove(coon.root); coon.dispose(); } if (helper) { scene.remove(helper); helper.dispose(); helper = null; }
    coon = makeRaccoon({ level, shells }); coon.setView(view); scene.add(coon.root); anim = makeAnimator(coon, clips); anim.mixer.timeScale = slow ? .25 : 1; anim.play(clip, 0);
    setBones(bonesOn);
  }
  build(Q.get('clip') ?? 'idle');

  // Kamera-Ansichten; im Hochformat weiter weg, damit die Figur ganz ins Bild passt. "Gesicht" folgt dem Kopf.
  const PRESETS: Record<string, { p: number[]; t: number[]; head?: boolean }> = {
    full: { p: [1.15, .78, 2.75], t: [0, .43, 0] }, face: { p: [.26, .09, .95], t: [0, .045, .05], head: true }, side: { p: [3.0, .62, .25], t: [0, .43, 0] }, back: { p: [-1.5, .95, -2.5], t: [0, .43, -.05] } };
  const fit = () => cam.aspect < .8 ? .55 / Math.max(.42, cam.aspect) : 1;
  const headPos = () => { coon!.root.updateMatrixWorld(true); return head.setFromMatrixPosition(coon!.bones.find(b => b.name === 'head')!.matrixWorld); };
  let tween: { from: THREE.Vector3; off: THREE.Vector3; tf: THREE.Vector3; t: number } | null = null;
  const presetTarget = () => { const v = PRESETS[preset], t = new THREE.Vector3(...v.t); return v.head ? t.add(headPos()) : t; };
  function setPreset(k: string, instant = false, zoom = 1) {
    preset = PRESETS[k] ? k : 'full'; const v = PRESETS[preset], off = new THREE.Vector3(...v.p).sub(new THREE.Vector3(...v.t)).multiplyScalar((v.head ? 1 : fit()) * zoom);
    if (instant) { ctl.target.copy(presetTarget()); cam.position.copy(ctl.target).add(off); ctl.update(); } else tween = { from: cam.position.clone().sub(ctl.target), off, tf: ctl.target.clone(), t: 0 };
  }

  // Knöpfe
  const group = (bar: HTMLElement, items: [string, string][], cur: () => string, pick: (k: string) => void) => {
    const bs = items.map(([k, label]) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { pick(k); sync(); }; bar.appendChild(b); return [k, b] as [string, HTMLButtonElement]; });
    const sync = () => bs.forEach(([k, b]) => b.classList.toggle('on', k === cur())); sync(); bar.appendChild(document.createElement('i')); return sync;
  };
  const toggle = (bar: HTMLElement, label: string, cur: () => boolean, set: (v: boolean) => void) => { const b = document.createElement('button'); b.textContent = label; b.classList.toggle('on', cur()); b.onclick = () => { set(!cur()); b.classList.toggle('on', cur()); }; bar.appendChild(b); };
  const top = el('top'), bar = el('bar');
  group(top, [['fur', 'Fell'], ['skin', 'Glatt'], ['clay', 'Ton'], ['wire', 'Netz']], () => view, k => { view = k as ViewMode; coon!.setView(view); });
  group(top, [['0', 'Sub 0'], ['1', 'Sub 1'], ['2', 'Sub 2']], () => '' + level, k => { if (+k !== level) { level = +k; build(anim.current); } });
  toggle(top, 'Skelett', () => bonesOn, setBones); top.appendChild(document.createElement('i'));
  const syncCam = group(top, [['full', 'Ganz'], ['face', 'Gesicht'], ['side', 'Seite'], ['back', 'Rücken']], () => preset, k => setPreset(k));
  toggle(top, 'Zeitlupe', () => slow, v => { slow = v; anim.mixer.timeScale = v ? .25 : 1; });
  // GLB-Export: Haut (Quads als Dreiecke), Skelett, starre Teile und alle Clips, z. B. für Blender
  async function exportGlb() {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const c = coon!, v = c.view, src = c.body.geometry, g = new THREE.BufferGeometry(); c.setView('skin');
    for (const n of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) g.setAttribute(n, src.getAttribute(n)); g.setIndex(src.getIndex());
    c.body.geometry = g; c.root.name = 'Waschbaer';
    try { return await new GLTFExporter().parseAsync(c.root, { binary: true, animations: Object.values(clips) }) as ArrayBuffer; } finally { c.body.geometry = src; c.root.name = ''; c.setView(v); }
  }
  (window as any).__glb = exportGlb;
  { const b = document.createElement('button'); b.textContent = 'GLB'; top.appendChild(document.createElement('i')); top.appendChild(b);
    b.onclick = async () => { b.disabled = true; try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([await exportGlb()], { type: 'model/gltf-binary' })); a.download = 'waschbaer.glb'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } finally { b.disabled = false; } }; }
  const syncClip = group(bar, CLIPS.map(c => [c.name, c.label] as [string, string]), () => anim.current, k => anim.play(k));
  ctl.addEventListener('start', () => { if (preset && !PRESETS[preset].head) { preset = ''; syncCam(); } tween = null; });

  const frozen = Q.get('t'); let last = performance.now(), shown = anim!.current, hold = !!frozen;
  // Haken für Aufnahmen: Clip an eine Stelle setzen bzw. Kamera-Ansicht sofort wählen
  (window as any).__seek = (clip: string, t: number) => { hold = true; travelled = 0; scrollGround(anim.seek(clip, t)); };
  (window as any).__preset = (k: string, zoom = 1) => { setPreset(k, true, zoom); syncCam(); };
  if (frozen) for (let x = 0, T = +frozen; x < T - 1e-6; x += 1 / 60) scrollGround(anim!.update(Math.min(1 / 60, T - x)));   // in Schritten, damit Übergänge wie im Betrieb ablaufen
  setPreset(preset, true); syncCam();
  if (Q.has('cam')) { const c = Q.get('cam')!.split(',').map(Number); cam.position.set(c[0], c[1], c[2]); ctl.target.set(c[3], c[4], c[5]); if (c[6]) { cam.fov = c[6]; cam.updateProjectionMatrix(); } ctl.update(); preset = ''; syncCam(); }
  (window as any).__ready = true;
  r.setAnimationLoop(() => {
    const n = performance.now(), dt = Math.min(.05, (n - last) / 1000); last = n;
    if (!hold) scrollGround(anim.update(dt));
    if (shown !== anim.current) { shown = anim.current; syncClip(); }
    if (tween) {
      tween.t = Math.min(1, tween.t + dt * 1.8); const e = tween.t * tween.t * (3 - 2 * tween.t), tt = presetTarget();
      ctl.target.lerpVectors(tween.tf, tt, e); cam.position.copy(ctl.target).add(tween.from.clone().lerp(tween.off, e)); if (tween.t >= 1) tween = null;
    } else if (PRESETS[preset]?.head && !frozen) { const d = presetTarget().sub(ctl.target).multiplyScalar(Math.min(1, dt * 6)); ctl.target.add(d); cam.position.add(d); }
    ctl.update(); r.render(scene, cam);
  });
}

// ====================== Entwicklungsstufen (Tests) ======================
/** Käfig/Subdivision-Stufe als graues Modell mit Quad-Kanten */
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
const STRIP_CAMS: Record<string, { p: number[]; t: number[]; fov: number }> = {
  side: { p: [3.6, .5, .05], t: [0, .42, .05], fov: 17 }, front: { p: [0, .5, 3.6], t: [0, .42, 0], fov: 17 }, q: { p: [2.4, .8, 2.6], t: [0, .42, 0], fov: 17 }, qr: { p: [-2.4, .8, 2.6], t: [0, .42, 0], fov: 17 },
  wide: { p: [4.6, .55, .4], t: [0, .42, .4], fov: 22 }, face: { p: [.2, .06, 1.25], t: [0, .05, .07], fov: 11 }, faceS: { p: [1.25, .06, .2], t: [0, .05, .07], fov: 11 }, top: { p: [0, 3.6, .3], t: [0, .4, .1], fov: 17 }, back: { p: [-1.6, .8, -3.0], t: [0, .42, 0], fov: 17 } };
function develop() {
  const root = new THREE.Group(); scene.add(root);
  if (stage === 'sculpt') {
    const D = denseMesh(+(Q.get('cell') ?? .005)), g = new THREE.BufferGeometry(), clay = Q.has('clay');
    g.setAttribute('position', new THREE.BufferAttribute(D.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(D.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(D.col, 3)); g.setIndex(new THREE.BufferAttribute(D.idx, 1));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: !clay, color: clay ? 0xb9b2a8 : 0xffffff, roughness: .85 })); m.castShadow = m.receiveShadow = true; root.add(m);
  }
  if (stage === 'topo') { const T = buildCage(), lv = +(Q.get('level') ?? 0); console.log('Käfig: ' + JSON.stringify(T.stats)); root.add(cageMesh(lv ? subdivide(T.cage, lv) : T.cage, !Q.has('nowire'), true)); }
  if (stage === 'rig') {
    const coon = makeRaccoon({ level: +(Q.get('level') ?? 2) });
    // mehrere Testposen überlagern: ?pose=stand,jaw (spätere überschreiben nur ihre Abweichung von der Ruhepose)
    let p = REST; for (const n of (Q.get('pose') ?? 'tpose').split(',')) { const tp = TESTS[n]; if (!tp) continue; const d: Record<string, number> = {}; for (const k in tp) if (tp[k] !== REST[k]) d[k] = tp[k]; p = mkPose(p, d); }
    coon.setPose(p); coon.setView((Q.get('view') ?? 'skin') as ViewMode); root.add(coon.root);
    if (Q.has('bones')) { const h = new THREE.SkeletonHelper(coon.bones[0]); (h.material as THREE.LineBasicMaterial).depthTest = false; h.renderOrder = 9; scene.add(h); }
  }
  // Filmstreifen: ?stage=anim&clip=walk&strip=8[&cams=side,front][&t0=..&t1=..]; Kameras mit F am Ende folgen dem Becken, face/faceS dem Kopf
  let strip: { coon: Raccoon; def: typeof CLIPS[0]; times: number[]; cams: string[] } | null = null;
  if (stage === 'anim') {
    const coon = makeRaccoon({ level: +(Q.get('level') ?? 1) }), def = CLIPS.find(c => c.name === (Q.get('clip') ?? 'idle'))!, n = +(Q.get('strip') ?? 8);
    const t0 = +(Q.get('t0') ?? 0), t1 = +(Q.get('t1') ?? def.dur), times = Array.from({ length: n }, (_, i) => t0 + (t1 - t0) * i / (def.loop && !Q.has('t1') ? n : n - 1));
    coon.setView((Q.get('view') ?? 'skin') as ViewMode); root.add(coon.root); strip = { coon, def, times, cams: (Q.get('cams') ?? 'side,front').split(',') };
  }
  const sheet = SHEETS[Q.get('sheet') ?? ''], c = new THREE.PerspectiveCamera(22, 1, .02, 50);
  const tile = (x: number, y: number, w: number, h: number, p: number[], t: number[], fov: number) => {
    r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); c.aspect = w / h; c.fov = fov; c.updateProjectionMatrix(); c.position.set(p[0], p[1], p[2]); c.lookAt(t[0], t[1], t[2]); r.render(scene, c); };
  function renderSheet() {
    const { cols, tiles } = sheet, rows = Math.ceil(tiles.length / cols), W = innerWidth / cols, H = innerHeight / rows;
    tiles.forEach((t, i) => tile((i % cols) * W, innerHeight - (Math.floor(i / cols) + 1) * H, W, H, t.p, t.t, t.fov ?? 22));
  }
  function renderStrip() {
    const S = strip!, W = innerWidth / S.times.length, H = innerHeight / S.cams.length;
    S.times.forEach((t, i) => {
      S.coon.setPose(S.def.fn(t)); S.coon.root.position.z = S.def.travelAt?.(t) ?? 0; S.coon.root.updateMatrixWorld(true);
      S.cams.forEach((cn, j) => {
        const fol = cn.startsWith('face') ? 'head' : cn.endsWith('F') ? 'hips' : '', C = STRIP_CAMS[fol === 'hips' ? cn.slice(0, -1) : cn]; let ox = 0, oy = 0, oz = 0;
        if (fol) { const e = S.coon.bones.find(b => b.name === fol)!.matrixWorld.elements; ox = e[12]; oz = e[14]; if (fol === 'head') oy = e[13]; else oz += .03; }
        tile(i * W, innerHeight - (j + 1) * H, W, H, [C.p[0] + ox, C.p[1] + oy, C.p[2] + oz], [C.t[0] + ox, C.t[1] + oy, C.t[2] + oz], C.fov);
      });
    });
  }
  if (Q.has('cam')) { const v = Q.get('cam')!.split(',').map(Number); cam.position.set(v[0], v[1], v[2]); ctl.target.set(v[3], v[4], v[5]); if (v[6]) { cam.fov = v[6]; cam.updateProjectionMatrix(); } ctl.update(); }
  (window as any).__ready = true;
  r.setAnimationLoop(() => {
    if (strip || sheet) { r.setScissorTest(true); if (strip) renderStrip(); else renderSheet(); r.setScissorTest(false); }
    else { r.setViewport(0, 0, innerWidth, innerHeight); ctl.update(); r.render(scene, cam); }
  });
}
if (dev) develop(); else show();
