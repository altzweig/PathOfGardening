// Baumgenerator-Seite (baeume.html): Art, Jahreszeit, Regler, Seed; Einzelbaum mit LOD-Ansicht oder Wald (Instancing + LOD); Export als GLB.
// URL: ?art=eiche&zeit=herbst&seed=3&h=11&krone=1&ast=.5&laub=.7&stamm=1&ansicht=wald&lod=auto&yaw=.8&dist=1&panel=0
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { PRESETS, SPECIES, WIND, generateTree, disposeTree, type Species, type Season, type TreeParams, type TreeResult } from './index';

const Q = new URLSearchParams(location.search);
const $ = (id: string) => document.getElementById(id)!;
const r = new THREE.WebGLRenderer({ antialias: true }); r.setPixelRatio(Math.min(2, devicePixelRatio)); r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
$('view').appendChild(r.domElement);
const scene = new THREE.Scene();
const SKY = { fruehling: 0xb9d3e4, sommer: 0xa9cbe6, herbst: 0xc9c2b0, winter: 0xc8d2dc } as Record<Season, number>;
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture; (scene as any).environmentIntensity = .3;
const key = new THREE.DirectionalLight(0xfff0dc, 2.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; scene.add(key, key.target);
const hemi = new THREE.HemisphereLight(0xd6e4ff, 0x4a3a28, .9); scene.add(hemi);
const grassTex = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'textures/grass.jpg'); grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping; grassTex.repeat.set(40, 40); grassTex.colorSpace = THREE.SRGBColorSpace;
const GROUND = { fruehling: 0x9ab878, sommer: 0x8aa868, herbst: 0xa8a070, winter: 0xe4e8ee } as Record<Season, number>;
const groundMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 });
const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 64), groundMat); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

// ---------- Zustand ----------
const SEASONS: [Season, string][] = [['fruehling', 'Frühling'], ['sommer', 'Sommer'], ['herbst', 'Herbst'], ['winter', 'Winter']];
const art = (SPECIES.includes(Q.get('art') as Species) ? Q.get('art') : 'eiche') as Species;
const P: TreeParams = { species: art, season: (Q.get('zeit') as Season) || 'sommer', height: +(Q.get('h') || PRESETS[art].height), crown: +(Q.get('krone') || 1),
  branching: +(Q.get('ast') ?? .5), density: +(Q.get('laub') ?? .7), trunk: +(Q.get('stamm') || 1), gnarl: +(Q.get('knorrig') ?? 1), light: +(Q.get('licht') ?? 1), seed: +(Q.get('seed') || 1) };
let mode: 'baum' | 'wald' = Q.get('ansicht') === 'wald' ? 'wald' : 'baum';
let lodSel: 'auto' | 0 | 1 | 2 = Q.get('lod') === null || Q.get('lod') === 'auto' ? 'auto' : (+Q.get('lod')! as 0 | 1 | 2);
let wind = Q.get('wind') !== '0';

// ---------- Kamera ----------
const cam = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, .1, 600);
let bounds: THREE.Box3 | null = null;
let yaw = +(Q.get('yaw') ?? .7), pitch = .16, dist = 1, distK = +(Q.get('dist') || 1), focusY = 5;
const fit = () => { if (mode === 'wald') { dist = 70 * distK; focusY = P.height * .5; pitch = .28; } else {
  // nach der echten Hüllbox des Baums rahmen (Äste können über die Nennhöhe wachsen)
  const tf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), top = bounds ? bounds.max.y : P.height, w = bounds ? Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) : PRESETS[P.species].crownW * P.height * P.crown * 2.5;
  dist = Math.max(top * .56 / tf, w * .56 / (tf * cam.aspect)) * 1.12 * distK; focusY = top * .47; pitch = .12; } };
const place = () => { cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, focusY + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); cam.lookAt(0, focusY, 0); };
const resize = () => { const w = $('view').clientWidth, h = $('view').clientHeight; r.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); fit(); place(); };
new ResizeObserver(() => resize()).observe($('view'));
const pts = new Map<number, { x: number; y: number }>(); let drag: { x: number; y: number } | null = null, pinch = 0;
const el = r.domElement; const lim = () => mode === 'wald' ? [8, 220] : [2, P.height * 9];
el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag = { x: e.clientX, y: e.clientY }; });
el.addEventListener('pointerup', e => { pts.delete(e.pointerId); drag = null; pinch = 0; });
el.addEventListener('pointercancel', e => { pts.delete(e.pointerId); drag = null; pinch = 0; });
el.addEventListener('pointermove', e => {
  if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) { const [lo, hi] = lim(); dist = Math.max(lo, Math.min(hi, dist * pinch / d)); } pinch = d; place(); return; }
  if (!drag) return; yaw -= (e.clientX - drag.x) * .008; pitch = Math.max(-.1, Math.min(1.35, pitch + (e.clientY - drag.y) * .006)); drag = { x: e.clientX, y: e.clientY }; place();
});
el.addEventListener('wheel', e => { e.preventDefault(); const [lo, hi] = lim(); dist = Math.max(lo, Math.min(hi, dist * (1 + Math.sign(e.deltaY) * .1))); place(); }, { passive: false });

// ---------- Baum / Wald ----------
let tree: TreeResult | null = null; let lodObj: THREE.LOD | null = null; const shown = new THREE.Group(); scene.add(shown);
let forest: { variants: TreeResult[]; meshes: THREE.InstancedMesh[][][]; spots: { m: THREE.Matrix4; p: THREE.Vector3; v: number; s: number }[] } | null = null;
const LOD_D = () => [P.height * 2, P.height * 5.5];

function clearAll() {
  shown.clear(); lodObj = null;
  if (tree) { disposeTree(tree); tree = null; }
  if (forest) { forest.variants.forEach(disposeTree); forest = null; }
}
let gen = 0, refit = true;
async function build() {
  const my = ++gen; stats(undefined, 'rechnet …');
  const sky = new THREE.Color(SKY[P.season]); scene.background = sky; scene.fog = new THREE.Fog(sky, mode === 'wald' ? 60 : 40, mode === 'wald' ? 220 : 160);
  groundMat.color.set(GROUND[P.season]);
  key.position.set(P.height * .7 + 6, P.height * 1.6 + 8, P.height * .9 + 6); const sc = mode === 'wald' ? 60 : P.height * 1.1;
  Object.assign(key.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: P.height * 6 + 140 }); key.shadow.camera.updateProjectionMatrix();
  if (mode === 'baum') {
    const t = await generateTree({ ...P }, r);
    if (my !== gen) { disposeTree(t); return; }
    clearAll(); tree = t; const nb = new THREE.Box3().setFromObject(t.lods[1]); if (!bounds || mode !== 'baum' || refit) { bounds = nb; fit(); place(); } refit = false;
    lodObj = new THREE.LOD(); const [d1, d2] = LOD_D(); lodObj.addLevel(tree.lods[0], 0); lodObj.addLevel(tree.lods[1], d1); lodObj.addLevel(tree.lods[2], d2);
    showLod(); stats(`${PRESETS[P.species].model === 'recursive' ? 'Astebenen (Weber-Penn)' : 'Raumkolonisation'} · ${tree.ms} ms · ${tree.nodes.toLocaleString('de-DE')} Knoten`); (window as any).__ready = true;
  } else await buildForest(my);
}
function showLod() {
  if (!tree || !lodObj) return; shown.clear();
  if (lodSel === 'auto') { lodObj.autoUpdate = true; shown.add(lodObj); }
  else { const g = tree.lods[lodSel]; shown.add(g); }
}
async function buildForest(my: number) {
  const t0 = performance.now();
  const variants: TreeResult[] = await Promise.all([0, 1, 2, 3].map(v => generateTree({ ...P, seed: P.seed * 10 + v + 1 }, r))); // parallel im Worker-Pool
  if (my !== gen) { variants.forEach(disposeTree); return; }
  clearAll();
  const rnd = (() => { let a = P.seed * 31 + 5; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  const spots: { m: THREE.Matrix4; p: THREE.Vector3; v: number; s: number }[] = []; const minD = P.height * .45;
  for (let t = 0; spots.length < 170 && t < 6000; t++) {
    const a = rnd() * Math.PI * 2, d = 6 + Math.sqrt(rnd()) * 85, p = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
    if (spots.some(s => s.p.distanceTo(p) < minD)) continue;
    const s = .75 + rnd() * .5; spots.push({ m: new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28), new THREE.Vector3(s, s, s)), p, v: Math.floor(rnd() * 4), s });
  }
  const meshes = variants.map(vt => vt.lods.map((g, l) => g.children.map(o => {
    const m = o as THREE.Mesh; const im = new THREE.InstancedMesh(m.geometry, m.material, spots.length); im.count = 0; im.frustumCulled = false; im.castShadow = l < 2; im.receiveShadow = l === 0 && o.name.endsWith('Rinde'); shown.add(im); return im;
  })));
  forest = { variants, meshes, spots }; updateForest(); stats(`${Math.round(performance.now() - t0)} ms · ${spots.length} Bäume aus 4 Varianten`); (window as any).__ready = true;
}
let forestDraw = 0, forestTris = 0;
function updateForest() {
  if (!forest) return; const [d1, d2] = LOD_D(); const cnt = forest.meshes.map(v => v.map(() => 0));
  for (const s of forest.spots) {
    const d = cam.position.distanceTo(s.p) / s.s; const l = lodSel === 'auto' ? (d < d1 ? 0 : d < d2 ? 1 : 2) : lodSel;
    const k = cnt[s.v][l]++; for (const im of forest.meshes[s.v][l]) im.setMatrixAt(k, s.m);
  }
  forestDraw = 0; forestTris = 0;
  forest.meshes.forEach((v, vi) => v.forEach((l, li) => l.forEach(im => {
    im.count = cnt[vi][li]; im.instanceMatrix.needsUpdate = true;
    if (im.count) { forestDraw++; const g = im.geometry; forestTris += (g.index ? g.index.count : g.getAttribute('position').count) / 3 * im.count; }
  })));
}

// ---------- Oberfläche ----------
let statLine = '';
function stats(s?: string, wait?: string) {
  if (s !== undefined) statLine = s;
  if (wait) { $('stats').innerHTML = `${$('stats').innerHTML.split('<br>')[0]}<br><span>${wait}</span>`; return; }
  let t = '';
  if (tree) t = `LOD0 ${tree.tris[0].toLocaleString('de-DE')} · LOD1 ${tree.tris[1].toLocaleString('de-DE')} · LOD2 ${tree.tris[2]} Dreiecke`;
  if (forest) t = `${Math.round(forestTris).toLocaleString('de-DE')} Dreiecke · ${forestDraw} Draw Calls`;
  $('stats').innerHTML = `${t}<br><span>${statLine}</span>`;
}
function chips(host: string, items: [string, string][], cur: () => string, set: (v: string) => void) {
  const h = $(host); h.innerHTML = '';
  const bs = items.map(([v, label]) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { set(v); sync(); }; h.appendChild(b); return [v, b] as const; });
  const sync = () => bs.forEach(([v, b]) => b.classList.toggle('on', v === cur())); sync(); return sync;
}
let timer = 0; const rebuild = (delay = 140) => { clearTimeout(timer); timer = window.setTimeout(() => { build(); saveUrl(); }, delay); };
const sliders: { k: keyof TreeParams; id: string; min: number; max: number; step: number; fmt: (v: number) => string }[] = [
  { k: 'height', id: 'Höhe', min: 2.5, max: 24, step: .5, fmt: v => v.toLocaleString('de-DE') + ' m' },
  { k: 'crown', id: 'Kronenbreite', min: .5, max: 1.6, step: .05, fmt: v => Math.round(v * 100) + ' %' },
  { k: 'branching', id: 'Verzweigung', min: 0, max: 1, step: .05, fmt: v => Math.round(v * 100) + ' %' },
  { k: 'density', id: 'Laubdichte', min: .1, max: 1.5, step: .05, fmt: v => Math.round(v * 100) + ' %' },
  { k: 'trunk', id: 'Stammdicke', min: .5, max: 1.8, step: .05, fmt: v => Math.round(v * 100) + ' %' },
  { k: 'gnarl', id: 'Knorrigkeit', min: 0, max: 2.5, step: .05, fmt: v => Math.round(v * 100) + ' %' },
  { k: 'light', id: 'Lichtzug', min: 0, max: 2.5, step: .05, fmt: v => Math.round(v * 100) + ' %' },
];
const sliderSync: (() => void)[] = [];
for (const s of sliders) {
  const row = document.createElement('label'); row.className = 'sl';
  row.innerHTML = `<span>${s.id}</span><b></b><input type="range" min="${s.min}" max="${s.max}" step="${s.step}">`;
  const inp = row.querySelector('input')!, out = row.querySelector('b')!;
  const sync = () => { inp.value = String(P[s.k]); out.textContent = s.fmt(+P[s.k]); }; sync(); sliderSync.push(sync);
  inp.oninput = () => { (P as any)[s.k] = +inp.value; out.textContent = s.fmt(+inp.value); if (s.k === 'height' || s.k === 'crown') refit = true; rebuild(); };
  $('sliders').appendChild(row);
}
const seedIn = $('seed') as HTMLInputElement; seedIn.value = String(P.seed);
seedIn.onchange = () => { P.seed = Math.max(1, Math.round(+seedIn.value) || 1); seedIn.value = String(P.seed); rebuild(0); };
$('dice').onclick = () => { P.seed = 1 + Math.floor(Math.random() * 9999); seedIn.value = String(P.seed); rebuild(0); };
chips('species', SPECIES.map(s => [s, PRESETS[s].name]), () => P.species, v => { P.species = v as Species; P.height = PRESETS[P.species].height; sliderSync.forEach(f => f()); refit = true; rebuild(0); });
chips('season', SEASONS, () => P.season, v => { P.season = v as Season; rebuild(0); });
chips('mode', [['baum', 'Einzelbaum'], ['wald', 'Wald']], () => mode, v => { mode = v as 'baum' | 'wald'; refit = true; fit(); place(); rebuild(0); });
chips('lod', [['auto', 'Auto'], ['0', 'LOD 0'], ['1', 'LOD 1'], ['2', 'LOD 2']], () => String(lodSel), v => { lodSel = v === 'auto' ? 'auto' : (+v as 0 | 1 | 2); showLod(); updateForest(); stats(); saveUrl(); });
chips('wind', [['1', 'Wind an'], ['0', 'Wind aus']], () => wind ? '1' : '0', v => { wind = v === '1'; });
$('export').onclick = () => {
  const src = mode === 'wald' && forest ? forest.variants[0] : tree; if (!src) return;
  const l = lodSel === 'auto' ? 0 : lodSel; const g = src.lods[l].clone(); g.name = `${PRESETS[P.species].name}_LOD${l}`;
  new GLTFExporter().parse(g, res => {
    const blob = new Blob([res as ArrayBuffer], { type: 'model/gltf-binary' }); const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `baum-${P.species}-${P.season}-${P.seed}-lod${l}.glb`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, err => console.error(err), { binary: true });
};
$('toggle').onclick = () => document.body.classList.toggle('closed');
if (Q.get('panel') === '0') document.body.classList.add('closed');
function saveUrl() {
  const u = new URLSearchParams({ art: P.species, zeit: P.season, seed: String(P.seed), h: String(P.height), krone: String(P.crown), ast: String(P.branching), laub: String(P.density), stamm: String(P.trunk), knorrig: String(P.gnarl), licht: String(P.light) });
  if (mode === 'wald') u.set('ansicht', 'wald'); if (lodSel !== 'auto') u.set('lod', String(lodSel));
  history.replaceState(null, '', '?' + u.toString());
}

resize(); build();
let last = performance.now(), acc = 0, fAcc = 0;
r.setAnimationLoop(() => {
  const n = performance.now(), dt = Math.min(.05, (n - last) / 1000); last = n;
  WIND.uWA.value += ((wind ? 1 : 0) - WIND.uWA.value) * Math.min(1, dt * 3); acc += dt; WIND.uWT.value = acc;
  if (lodObj && lodSel === 'auto') lodObj.update(cam);
  fAcc += dt; if (forest && fAcc > .25) { fAcc = 0; updateForest(); stats(); }
  r.render(scene, cam);
});
