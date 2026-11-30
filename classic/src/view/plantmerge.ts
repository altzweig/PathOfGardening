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
    if (dirty) g.pos.needsUpdate = true;
    g.mesh.visible = vis;
    if (mat && g.mesh.material !== mat) g.mesh.material = mat;
  }
}
/** free the per-field merged geometries (shared GEO parts are never disposed) */
export function disposeMerged(root: THREE.Object3D) {
  root.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g?.userData?.merged) g.dispose(); });
}
