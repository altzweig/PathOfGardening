import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* 30.11.2026 (Basti: "hol alles raus"): every crop clump was built from 30-55 small meshes (leaf blobs, stalks, stakes, single
 * berries), so ONE field was ~325 scene objects = ~550 draw calls (picture + shadow pass), a late farm with 10 fields ~3500.
 * mergeClump() bakes each clump into one mesh per material: the parts that never move on their own (leaves, stalks, stakes,
 * thorns) are merged as they are; the fruits stay addressable for the crop animation through invisible anchors (plain
 * Object3D at the old place, same visible / material / scale / userData as the old fruit mesh), and syncClump() copies their
 * state into the merged fruit mesh: one material + visibility per clump (the crop code always sets them per clump), the
 * scale per fruit (shaken-off fruit growing back) by moving that fruit's vertices around its anchor. Same look, same logic. */

const _m = new THREE.Matrix4(), _p = new THREE.Matrix4(), _n = new THREE.Matrix3(), _v = new THREE.Vector3();

/** matrix of o relative to `root` (product of the local matrices below root) */
/** visible itself and every parent up to root */
function shown(o: THREE.Object3D, root: THREE.Object3D) { for (let x: THREE.Object3D | null = o; x && x !== root; x = x.parent) if (!x.visible) return false; return true; }
function relMatrix(o: THREE.Object3D, root: THREE.Object3D, out: THREE.Matrix4) {
  out.identity();
  for (let x: THREE.Object3D | null = o; x && x !== root; x = x.parent) { x.updateMatrix(); out.premultiply(x.matrix); }
  return out;
}
/** geometry in a form that merges with any other: non-indexed, position + normal (+ colour / uv if the material uses them) */
function plain(g: THREE.BufferGeometry, mat: THREE.Material) {
  let c = g.index ? g.toNonIndexed() : g.clone();
  if (!c.attributes.normal) c.computeVertexNormals();
  const keep = new Set(['position', 'normal']);
  if ((mat as THREE.MeshStandardMaterial).vertexColors) keep.add('color');
  if (Object.keys(mat).some(k => /map$/i.test(k) && (mat as any)[k]?.isTexture)) keep.add('uv');
  for (const k of Object.keys(c.attributes)) if (!keep.has(k)) c.deleteAttribute(k);
  for (const k of keep) if (!c.attributes[k]) { // a part without colour / uv in a group that needs it: neutral values
    const n = c.attributes.position.count, sz = k === 'uv' ? 2 : 3; c.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(n * sz).fill(k === 'color' ? 1 : 0), sz));
  }
  c.morphAttributes = {}; c.clearGroups();
  return c;
}

/** merge the given meshes (all below root, none of them animated on its own) into one mesh per material + shadow flags */
function mergeStatic(root: THREE.Object3D, statics: THREE.Mesh[]) {
  const groups = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; order: number; geos: THREE.BufferGeometry[] }>();
  for (const m of statics) {
    const mat = m.material as THREE.Material, key = `${mat.uuid}|${m.castShadow}|${m.receiveShadow}|${m.renderOrder}`;
    let g = groups.get(key); if (!g) groups.set(key, g = { mat, cast: m.castShadow, recv: m.receiveShadow, order: m.renderOrder, geos: [] });
    const geo = plain(m.geometry, mat); geo.applyMatrix4(relMatrix(m, root, _m)); g.geos.push(geo);
  }
  for (const m of statics) m.parent!.remove(m);
  for (const g of groups.values()) {
    const geo = g.geos.length === 1 ? g.geos[0] : mergeGeometries(g.geos); if (!geo) continue;
    if (g.geos.length > 1) g.geos.forEach(x => x.dispose());
    geo.userData.merged = true;
    const mesh = new THREE.Mesh(geo, g.mat); mesh.castShadow = g.cast; mesh.receiveShadow = g.recv; mesh.renderOrder = g.order;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix(); root.add(mesh);
  }
  // helper groups left empty cost matrix updates only
  const empty: THREE.Object3D[] = []; root.traverse(o => { if (o !== root && !(o as THREE.Mesh).isMesh && o.children.length === 0 && o.type === 'Group') empty.push(o); });
  for (const o of empty) o.parent?.remove(o);
}
/** bake a group that never moves inside (static model parts) into one mesh per material; skips skinned / multi-material / hidden meshes */
export function bakeStatic(root: THREE.Object3D) {
  const list: THREE.Mesh[] = [];
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as THREE.InstancedMesh).isInstancedMesh && shown(m, root) && !Array.isArray(m.material) && !m.morphTargetInfluences && m.geometry.attributes.position) list.push(m); });
  if (list.length > 1) mergeStatic(root, list);
}

/** stands in for a merged fruit mesh; kept out of the scene graph, its world position is computed from the old parent on demand */
class FruitAnchor extends THREE.Object3D {
  constructor(public host: THREE.Object3D) { super(); }
  getWorldPosition(target: THREE.Vector3) { this.host.updateWorldMatrix(true, false); return target.copy(this.position).applyMatrix4(this.host.matrixWorld); }
}
interface Fruit { a: THREE.Object3D & { material: THREE.Material }; s0: number; o: THREE.Vector3; off: Float32Array; start: number; k: number }
interface FruitGroup { mesh: THREE.Mesh; list: Fruit[]; pos: THREE.BufferAttribute }
export interface MergedClump { groups: FruitGroup[] }

/** bake one plant clump (see top). `fruits` = the fruit meshes inside it; returns the anchors that replace them (same order). */
export function mergeClump(clump: THREE.Object3D, fruits: THREE.Mesh[]): { anchors: THREE.Mesh[]; merged: MergedClump } {
  const isFruit = new Set<THREE.Object3D>(fruits);
  const statics: THREE.Mesh[] = [];
  clump.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !isFruit.has(m) && shown(m, clump) && !Array.isArray(m.material)) statics.push(m); });
  mergeStatic(clump, statics);
  // ---- fruits: anchors + one merged mesh per material
  const anchors: THREE.Mesh[] = [], fg = new Map<string, { mat: THREE.Material; cast: boolean; list: { a: any; geo: THREE.BufferGeometry; o: THREE.Vector3; s0: number }[] }>();
  for (const m of fruits) {
    const a = new FruitAnchor(m.parent!) as FruitAnchor & { material: THREE.Material };
    a.position.copy(m.position); a.quaternion.copy(m.quaternion); a.scale.copy(m.scale); a.visible = m.visible; a.userData = m.userData; a.material = m.material as THREE.Material;
    const par = m.parent!; relMatrix(m, clump, _m); // full transform at build scale
    const geo = plain(m.geometry, a.material); geo.applyMatrix4(_m);
    relMatrix(par, clump, _p); const o = a.position.clone().applyMatrix4(_p); // anchor origin in clump space
    par.remove(m); anchors.push(a as unknown as THREE.Mesh); // the anchor stays outside the scene graph: no per-frame matrix work
    const mat = ((m.userData.mat0 ?? m.material) as THREE.Material), key = `${mat.uuid}|${m.castShadow}`;
    let g = fg.get(key); if (!g) fg.set(key, g = { mat, cast: m.castShadow, list: [] });
    g.list.push({ a, geo, o, s0: m.scale.x || 1 });
  }
  const merged: MergedClump = { groups: [] };
  for (const g of fg.values()) {
    const geo = g.list.length === 1 ? g.list[0].geo.clone() : mergeGeometries(g.list.map(f => f.geo)); if (!geo) continue;
    geo.userData.merged = true;
    const pos = geo.attributes.position as THREE.BufferAttribute; pos.setUsage(THREE.DynamicDrawUsage);
    geo.computeBoundingSphere(); geo.boundingSphere!.radius *= 1.6; // fruit may grow a bit beyond its build size (ripe look)
    const list: Fruit[] = []; let start = 0;
    for (const f of g.list) {
      const n = f.geo.attributes.position.count, off = new Float32Array(n * 3), src = f.geo.attributes.position.array as Float32Array;
      for (let i = 0; i < n; i++) { off[i * 3] = src[i * 3] - f.o.x; off[i * 3 + 1] = src[i * 3 + 1] - f.o.y; off[i * 3 + 2] = src[i * 3 + 2] - f.o.z; }
      list.push({ a: f.a, s0: f.s0, o: f.o, off, start, k: 1 }); start += n; f.geo.dispose();
    }
    const mesh = new THREE.Mesh(geo, g.list[0].a.material); mesh.castShadow = g.cast; mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix(); clump.add(mesh);
    merged.groups.push({ mesh, list, pos });
  }
  void _n; void _v;
  // empty helper groups (pods, canes) without anchors cost matrix updates only
  // (a group may still be the host of anchors: it stays, the anchors read its world matrix)
  const hosts = new Set(anchors.map(a => (a as unknown as FruitAnchor).host));
  const empty: THREE.Object3D[] = []; clump.traverse(o => { if (o !== clump && !(o as THREE.Mesh).isMesh && o.children.length === 0 && !hosts.has(o)) empty.push(o); });
  for (const o of empty) o.parent?.remove(o);
  return { anchors, merged };
}

/** copy the anchors' state (visible, material, scale) into the merged fruit meshes; cheap when nothing changed */
export function syncClump(c: MergedClump) {
  let any = false;
  for (const g of c.groups) {
    let vis = false, mat: THREE.Material | null = null, dirty = false;
    const arr = g.pos.array as Float32Array;
    for (const f of g.list) {
      const a = f.a; if (a.visible) { vis = true; mat ??= a.material; }
      const k = a.visible ? a.scale.x / f.s0 : 0;
      if (k === f.k) continue;
      f.k = k; dirty = true;
      const n = f.off.length / 3, o = f.o, off = f.off;
      for (let i = 0, j = f.start * 3; i < n; i++, j += 3) { arr[j] = o.x + off[i * 3] * k; arr[j + 1] = o.y + off[i * 3 + 1] * k; arr[j + 2] = o.z + off[i * 3 + 2] * k; }
    }
    if (dirty) { g.pos.needsUpdate = true; any = true; }
    g.mesh.visible = vis;
    if (mat && g.mesh.material !== mat) g.mesh.material = mat;
  }
  return any; // vertices moved (a frozen copy of the field is stale)
}
/** free the per-field merged geometries (shared GEO parts are never disposed) */
export function disposeMerged(root: THREE.Object3D) {
  root.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g?.userData?.merged) g.dispose(); });
}

/* 30.11.2026 Freezer: a field (crop or building) that stands still is drawn from a frozen copy: all its meshes baked into one mesh
 * per material for the picture plus ONE merged mesh on layer 1 for the shadow pass (core.ts draws layer 1 only there). The real
 * meshes stay in place (layer mask 0 = not drawn while frozen). As soon as anything in it moves, changes visibility or material,
 * gets or loses parts (fingerprint below), or the owner calls touch() (fruit vertices changed), the real meshes are drawn
 * again, so the look is always exact (the root itself may move: the copy hangs below it, so a shaking field stays frozen); 0.3 s after it has settled the copy is rebuilt for the new pose. A frozen pea field:
 * ~40 + ~25 shadow draws -> ~8 + 1; a building ~100 + 30 -> ~15 + 1. At most one rebuild per frame (all fields share a budget). */
const PROXY_MAT = new THREE.MeshBasicMaterial(), PROXY_LAYER = 1;
let buildFrame = -1, frameNo = 0;
/** call once per frame before the freezers update (shares the rebuild budget) */
export function freezeFrame() { frameNo++; }
interface FzState { s: number; a: number; f: boolean }
const fz = (o: THREE.Object3D) => ((o as any).__fz ??= { s: NaN, a: 0, f: false }) as FzState;
export class Freezer {
  private parts: THREE.Mesh[] = [];
  private copy: THREE.Mesh[] = [];
  private held: THREE.Object3D[] = [];
  private frozen = false; private dirty = false; private calm = 0;
  constructor(private root: THREE.Object3D) {}
  /** something not visible in the transforms changed (fruit vertices): thaw */
  touch() { this.dirty = true; }
  /** per object: fingerprint of its own transform / visibility / material / child count; age = seconds unchanged.
   *  Returns true if an object that is part of the frozen copy (or above one) changed. */
  private scan(dt: number) {
    let hit = false;
    const walk = (o: THREE.Object3D) => {
      if ((o as any).__fzCopy) return;
      let a = o.id * 7 + (o.visible ? 1 : 0) + (o.children.length - (o === this.root ? this.copy.length : 0)) * 131, b = 0, i = 1; // own copies do not count
      const add = (v: number) => { v = Math.round(v * 2000); a += v * i; b += v * (i * 7919 % 101 + 1); i++; }; // quantized: a fading wiggle (exponential decay) counts as still
      if (o.matrixAutoUpdate && o !== this.root) { add(o.position.x); add(o.position.y); add(o.position.z); add(o.rotation.x); add(o.rotation.y); add(o.rotation.z); add(o.scale.x); add(o.scale.y); add(o.scale.z); }
      const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) add(m.id);
      const sig = a + b * 1e-3, st = fz(o);
      if (sig !== st.s) { st.s = sig; st.a = 0; if (st.f) hit = true; } else st.a += dt;
      for (const c of o.children) walk(c);
    };
    walk(this.root);
    return hit;
  }
  private thaw() {
    if (!this.frozen) return; this.frozen = false;
    for (const m of this.parts) m.layers.mask = m.userData.fzMask ?? 1;
    for (const o of this.held) fz(o).f = false;
    for (const c of this.copy) { this.root.remove(c); c.geometry.dispose(); }
    this.copy.length = 0; this.parts.length = 0; this.held.length = 0;
  }
  /** settled = this object and every parent up to root unchanged for .3 s */
  private settled(o: THREE.Object3D) { for (let x: THREE.Object3D | null = o; x; x = x.parent) { if (fz(x).a < .3) return false; if (x === this.root) break; } return true; }
  private freeze() {
    this.root.updateMatrixWorld(true);
    _p.copy(this.root.matrixWorld).invert();
    const parts: THREE.Mesh[] = [];
    this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !(m as any).__fzCopy && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m.layers.mask === 1 && shown(m, this.root) && m.geometry.attributes.position && !m.morphTargetInfluences && this.settled(m)) parts.push(m); });
    if (parts.length < 3) return false; // nothing to win
    const groups = new Map<string, { mat: THREE.Material; recv: boolean; order: number; geos: THREE.BufferGeometry[] }>(), shadow: THREE.BufferGeometry[] = [];
    for (const m of parts) {
      const mat = m.material as THREE.Material; _m.multiplyMatrices(_p, m.matrixWorld);
      const key = `${mat.uuid}|${m.receiveShadow}|${m.renderOrder}`;
      let g = groups.get(key); if (!g) groups.set(key, g = { mat, recv: m.receiveShadow, order: m.renderOrder, geos: [] });
      const geo = plain(m.geometry, mat); geo.applyMatrix4(_m); g.geos.push(geo);
      if (m.castShadow) { const sg = new THREE.BufferGeometry(); sg.setAttribute('position', geo.attributes.position); shadow.push(sg); }
    }
    for (const g of groups.values()) {
      const geo = g.geos.length === 1 ? g.geos[0] : mergeGeometries(g.geos); if (!geo) continue;
      const mesh = new THREE.Mesh(geo, g.mat); mesh.receiveShadow = g.recv; mesh.renderOrder = g.order; this.copy.push(mesh);
    }
    if (shadow.length) { const geo = shadow.length === 1 ? shadow[0] : mergeGeometries(shadow); if (geo) { const p = new THREE.Mesh(geo, PROXY_MAT); p.castShadow = true; p.layers.set(PROXY_LAYER); this.copy.push(p); } }
    for (const g of groups.values()) if (g.geos.length > 1) g.geos.forEach(x => x.dispose());
    for (const c of this.copy) { (c as any).__fzCopy = true; c.matrixAutoUpdate = false; c.geometry.userData.merged = true; this.root.add(c); }
    // every frozen part and everything above it: a change there thaws the copy
    const held = new Set<THREE.Object3D>();
    for (const m of parts) { m.userData.fzMask = m.layers.mask; m.layers.mask = 0; for (let x: THREE.Object3D | null = m; x && !held.has(x); x = x.parent) { held.add(x); if (x === this.root) break; } }
    for (const o of held) fz(o).f = true;
    this.parts = parts; this.held = [...held]; this.frozen = true; return true;
  }
  /** the field goes away (sinks in): real meshes again */
  off() { this.thaw(); this.calm = -1e9; }
  update(dt: number) {
    const hit = this.scan(dt);
    if (hit || this.dirty) { this.dirty = false; this.calm = 0; this.thaw(); return; }
    if (this.frozen) return;
    this.calm += dt;
    if (this.calm > .3 && buildFrame !== frameNo) { buildFrame = frameNo; if (!this.freeze()) this.calm = -2; } // too little settled: try again in 2 s
  }
}
