// Waschbär: Haut + Skelett + starre Teile zusammensetzen (03.12.2026).
import * as THREE from 'three';
import { buildSkin, buildExtras, wireGeometry, wireMaterial, Skin } from './mesh';
import { makeSkeleton, applyPose, Pose } from './rig';
import { BI } from './anatomy';

export type ViewMode = 'fur' | 'skin' | 'clay' | 'wire';
export interface Raccoon {
  root: THREE.Group; bones: THREE.Bone[]; skeleton: THREE.Skeleton; skin: Skin; body: THREE.SkinnedMesh; wire: THREE.SkinnedMesh | null; extras: THREE.Mesh[];
  setPose(p: Pose): void; setView(v: ViewMode): void; view: ViewMode;
}
export function makeRaccoon(opts: { level?: number } = {}): Raccoon {
  const root = new THREE.Group(), skin = buildSkin(opts.level ?? 2), { bones, skeleton } = makeSkeleton();
  root.add(bones[0]);
  const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), clayMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a8, roughness: .85 });
  const body = new THREE.SkinnedMesh(skin.geo, skinMat); body.bind(skeleton, new THREE.Matrix4()); body.castShadow = body.receiveShadow = true; body.frustumCulled = false; root.add(body);
  const extras = buildExtras().map(e => { bones[BI[e.bone]].add(e.mesh); return e.mesh; });
  const R: Raccoon = { root, bones, skeleton, skin, body, wire: null, extras, view: 'skin',
    setPose(p) { applyPose(bones, p); },
    setView(v) {
      R.view = v;
      if (v === 'wire' && !R.wire) { R.wire = new THREE.SkinnedMesh(wireGeometry(skin), wireMaterial()); R.wire.bind(skeleton, new THREE.Matrix4()); R.wire.castShadow = R.wire.receiveShadow = true; R.wire.frustumCulled = false; root.add(R.wire); }
      if (R.wire) R.wire.visible = v === 'wire';
      body.visible = v !== 'wire'; body.material = v === 'clay' ? clayMat : skinMat;
      for (const e of extras) e.visible = v !== 'wire' && v !== 'clay' || true;
    } };
  return R;
}
