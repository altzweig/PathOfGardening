// Baumgenerator: öffentliche Schnittstelle. generateTree() rechnet im Worker-Pool, baut die Meshes (geteilte Materialien je Art + Jahreszeit)
// und rendert LOD2 als Kreuz-Impostor. Ergebnis: drei LOD-Gruppen mit je max. 3 Draw Calls (Rinde, Laub, Früchte).
import * as THREE from 'three';
import { PRESETS, type Species, type Season, type TreeParams } from './params';
import { buildTreeData, type Arrays, type TreeData } from './mesh';
import { barkTex, leafAtlas } from './textures';
export { PRESETS, SPECIES, type Species, type Season, type TreeParams } from './params';

export interface TreeResult { lods: THREE.Group[]; height: number; tris: number[]; nodes: number; ms: number; }

// ---------- Wind (nur Vorschau / Spiel, nicht im GLB): drei Sinus-Harmonische mit Phasenversatz je Baum, wie in ez-tree ----------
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
      float sw = (.5 * sin(uWT * .9 + ph) + .3 * sin(uWT * 1.8 + ph * 1.3) + .2 * sin(uWT * 4.5 + ph * 1.5)) * .002 * pow(hh, 1.6) * uWA;
      transformed.x += sw; transformed.z += sw * .6;
      ${leaf ? 'transformed += normal * sin(uWT * 6.5 + position.x * 4. + position.z * 3. + position.y * 2.) * .025 * min(hh * .3, 1.) * uWA;' : ''}`);
  };
  m.customProgramCacheKey = () => leaf ? 'treeleaf' : 'treebark';
}

// Materialien je Art + Jahreszeit nur einmal: weniger Shader-Programme, Wald-Instanzen teilen sie
type Mats = { bark: THREE.MeshStandardMaterial; leaf: THREE.MeshStandardMaterial; fruit: THREE.MeshStandardMaterial };
const matCache = new Map<string, Mats>();
function mats(species: Species, season: Season): Mats {
  const k = species + season; const hit = matCache.get(k); if (hit) return hit;
  const P = PRESETS[species], nm = P.name;
  const m: Mats = {
    bark: new THREE.MeshStandardMaterial({ name: nm + '_Rinde', map: barkTex(P.bark, P.barkTint), roughness: .95, vertexColors: true }),
    leaf: new THREE.MeshStandardMaterial({ name: nm + '_Laub', map: leafAtlas(P.leaf), alphaTest: .42, roughness: .78, vertexColors: true }),
    fruit: new THREE.MeshStandardMaterial({ name: nm + '_Frucht', roughness: .42, vertexColors: true }),
  };
  windify(m.bark, false); windify(m.leaf, true); windify(m.fruit, false);
  matCache.set(k, m); return m;
}

// ---------- Worker-Pool ----------
type Job = { resolve: (d: TreeData) => void; reject: (e: unknown) => void };
const pool: { w: Worker; busy: number }[] = []; const jobs = new Map<number, Job>(); let jobId = 0, workersOk = typeof Worker !== 'undefined';
function worker() {
  const max = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  let best = pool.reduce<{ w: Worker; busy: number } | null>((a, b) => !a || b.busy < a.busy ? b : a, null);
  if ((!best || best.busy > 0) && pool.length < max) {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; data: TreeData }>) => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); entry.busy--; j?.resolve(e.data.data); };
    w.onerror = (e) => { workersOk = false; for (const [id, j] of jobs) { jobs.delete(id); j.reject(e); } };
    const entry = { w, busy: 0 }; pool.push(entry); best = entry;
  }
  return best!;
}
function compute(p: TreeParams): Promise<TreeData> {
  if (!workersOk) return Promise.resolve(buildTreeData(p));
  return new Promise<TreeData>((resolve, reject) => { const e = worker(); const id = ++jobId; jobs.set(id, { resolve, reject }); e.busy++; e.w.postMessage({ id, p }); })
    .catch(() => buildTreeData(p)); // Fallback ohne Worker
}

function geo(a: Arrays) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.nor, 3));
  if (a.uv) g.setAttribute('uv', new THREE.BufferAttribute(a.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(a.col, 3));
  g.setIndex(new THREE.BufferAttribute(a.idx, 1)); g.computeBoundingSphere(); return g;
}
const tris = (g: THREE.Object3D) => { let t = 0; g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3; }); return Math.round(t); };

// LOD2: Baum von vorn und von der Seite in eine Textur rendern, zwei gekreuzte Ebenen
function impostor(renderer: THREE.WebGLRenderer, src: THREE.Group, name: string): THREE.Group {
  const box = new THREE.Box3().setFromObject(src); const S = Math.max(box.max.y * 1.02, (box.max.x - box.min.x) * 1.04, (box.max.z - box.min.z) * 1.04);
  const px = 512, rt = new THREE.WebGLRenderTarget(px, px, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene(); sc.add(src.clone());
  sc.add(new THREE.HemisphereLight(0xdfeaff, 0x5a4a3a, 1.3)); const dl = new THREE.DirectionalLight(0xfff2dc, 2.2); sc.add(dl);
  const cam = new THREE.OrthographicCamera(-S / 2, S / 2, S, 0, .1, 300);
  const out = document.createElement('canvas'); out.width = px * 2; out.height = px; const g = out.getContext('2d')!;
  const buf = new Uint8Array(px * px * 4); const amp = WIND.uWA.value; WIND.uWA.value = 0;
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  [[0, 100], [100, 0]].forEach(([x, z], k) => {
    cam.position.set(x, 0, z); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); dl.position.set(x * .6 + 40, 80, z * .6 + 40);
    renderer.setRenderTarget(rt); renderer.setClearColor(0x3a4a2a, 0); renderer.clear(); renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, px, px, buf);
    const img = g.createImageData(px, px);
    for (let y = 0; y < px; y++) img.data.set(buf.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
    g.putImageData(img, k * px, 0);
  });
  renderer.setRenderTarget(prevRT); renderer.setClearColor(prevClear, prevA); WIND.uWA.value = amp; rt.dispose();
  const tex = new THREE.CanvasTexture(out); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const h = S / 2;
  const pos = [-h, 0, 0, h, 0, 0, h, S, 0, -h, S, 0, 0, 0, h, 0, 0, -h, 0, S, -h, 0, S, h];
  const uv = [0, 0, .5, 0, .5, 1, 0, 1, .5, 0, 1, 0, 1, 1, .5, 1];
  const ig = new THREE.BufferGeometry(); ig.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ig.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  ig.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); ig.computeVertexNormals();
  const mesh = new THREE.Mesh(ig, new THREE.MeshBasicMaterial({ map: tex, alphaTest: .5, side: THREE.DoubleSide, name: name + '_Impostor' }));
  mesh.name = name + '_Impostor'; const grp = new THREE.Group(); grp.add(mesh); return grp;
}

export async function generateTree(p: TreeParams, renderer: THREE.WebGLRenderer): Promise<TreeResult> {
  const t0 = performance.now(); const data = await compute({ ...p });
  const P = PRESETS[p.species], nm = P.name, m = mats(p.species, p.season);
  const lods = data.lods.map((l, i) => {
    const g = new THREE.Group(); g.name = `${nm}_LOD${i}`;
    const bark = new THREE.Mesh(geo(l.bark), m.bark); bark.name = nm + '_Rinde'; bark.castShadow = true; bark.receiveShadow = true; g.add(bark);
    if (l.leaves) { const lv = new THREE.Mesh(geo(l.leaves), m.leaf); lv.name = nm + '_Laub'; lv.castShadow = true; g.add(lv); }
    if (l.fruit) { const f = new THREE.Mesh(geo(l.fruit), m.fruit); f.name = nm + '_Fruechte'; f.castShadow = true; g.add(f); }
    return g;
  });
  const imp = impostor(renderer, lods[0], nm); imp.name = `${nm}_LOD2`; lods.push(imp);
  return { lods, height: p.height, tris: lods.map(tris), nodes: data.nodes, ms: Math.round(performance.now() - t0) };
}

// Geometrien und Impostor freigeben; geteilte Materialien/Texturen bleiben im Cache
export function disposeTree(t: TreeResult) {
  for (const g of t.lods) g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); const mt = m.material as THREE.MeshBasicMaterial; if (mt.name.endsWith('_Impostor')) { mt.map?.dispose(); mt.dispose(); } });
}
