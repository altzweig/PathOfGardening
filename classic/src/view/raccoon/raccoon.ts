// Waschbär: Haut + Skelett + Fell + starre Teile zusammensetzen, dazu der Animator (Clips mit Überblenden).
// Aufbau der Stufen: sculpt.ts (Form) -> topo.ts (Quad-Käfig) -> mesh.ts (Subdivision, Gewichte) -> rig.ts (Kontroll-Rig) -> anims.ts (Clips).
import * as THREE from 'three';
import { buildSkin, buildExtras, wireGeometry, wireMaterial, Skin } from './mesh';
import { makeSkeleton, applyPose, Pose } from './rig';
import { furMaterial } from './fur';
import { CLIPS, ClipDef, bakeClips } from './anims';
import { BI } from './anatomy';

export type ViewMode = 'fur' | 'skin' | 'clay' | 'wire';
export interface Raccoon {
  root: THREE.Group; bones: THREE.Bone[]; skeleton: THREE.Skeleton; skin: Skin; body: THREE.SkinnedMesh; shells: THREE.SkinnedMesh[]; wire: THREE.SkinnedMesh | null; extras: THREE.Mesh[];
  setPose(p: Pose): void; setView(v: ViewMode): void; setShells(n: number): void; dispose(): void; view: ViewMode;
}
export function makeRaccoon(opts: { level?: number; shells?: number } = {}): Raccoon {
  const root = new THREE.Group(), skin = buildSkin(opts.level ?? 2), { bones, skeleton } = makeSkeleton();
  root.add(bones[0]);
  const furBase = furMaterial(0), skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), clayMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a8, roughness: .85 });
  const bind = (m: THREE.SkinnedMesh) => { m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; root.add(m); return m; };
  const body = bind(new THREE.SkinnedMesh(skin.geo, skinMat)); body.castShadow = true;
  const extras = buildExtras().map(e => { bones[BI[e.bone]].add(e.mesh); return e.mesh; });
  const shells: THREE.SkinnedMesh[] = []; let shellN = opts.shells ?? 16;
  const R: Raccoon = { root, bones, skeleton, skin, body, shells, wire: null, extras, view: 'skin',
    setPose(p) { applyPose(bones, p); },
    setShells(n) {
      shellN = n; for (const s of shells) { root.remove(s); (s.material as THREE.Material).dispose(); } shells.length = 0;
      for (let i = 1; i <= n; i++) { const s = bind(new THREE.SkinnedMesh(skin.geo, furMaterial(i / n))); s.renderOrder = i; shells.push(s); }
    },
    setView(v) {
      R.view = v;
      if (v === 'wire' && !R.wire) { R.wire = bind(new THREE.SkinnedMesh(wireGeometry(skin), wireMaterial())); R.wire.castShadow = true; }
      if (v === 'fur' && !shells.length) R.setShells(shellN);
      if (R.wire) R.wire.visible = v === 'wire';
      body.visible = v !== 'wire'; body.material = v === 'clay' ? clayMat : v === 'fur' ? furBase : skinMat;
      for (const s of shells) s.visible = v === 'fur';
    },
    dispose() {
      for (const s of shells) (s.material as THREE.Material).dispose();
      if (R.wire) { R.wire.geometry.dispose(); (R.wire.material as THREE.Material).dispose(); }
      for (const e of extras) { e.geometry.dispose(); (e.material as THREE.Material).dispose(); }
      skin.geo.dispose(); furBase.dispose(); skinMat.dispose(); clayMat.dispose(); skeleton.dispose();
    } };
  return R;
}

/** Spielt die gebackenen Clips ab: Schleifen laufen weiter, Einzelaktionen blenden danach zurück ins Stehen. */
export interface Animator { mixer: THREE.AnimationMixer; current: string; play(name: string, fade?: number): void; update(dt: number): number; seek(name: string, t: number): number; def(name?: string): ClipDef; time(): number }
export function makeAnimator(coon: Raccoon, clips = bakeClips()): Animator {
  const mixer = new THREE.AnimationMixer(coon.root), act: Record<string, THREE.AnimationAction> = {}, defs: Record<string, ClipDef> = {};
  for (const c of CLIPS) { const a = mixer.clipAction(clips[c.name]); if (!c.loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } act[c.name] = a; defs[c.name] = c; }
  let lastTravel = 0;
  const A: Animator = { mixer, current: '',
    def: n => defs[n ?? A.current], time: () => act[A.current]?.time ?? 0,
    play(name, fade = .25) {
      const a = act[name], prev = act[A.current]; if (!a || (a === prev && defs[name].loop)) return;
      lastTravel = 0; a.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      if (prev && prev !== a) { if (fade > 0) prev.crossFadeTo(a, fade, false); else prev.stop(); }
      A.current = name;
    },
    /** für Standbilder und Aufnahmen: Clip an eine feste Stelle setzen; liefert den bis dahin zurückgelegten Weg */
    seek(name, t) {
      A.play(name, 0); const a = act[name], d = defs[name]; a.paused = false; a.time = d.loop ? t % d.dur : Math.min(t, d.dur); mixer.update(0);
      lastTravel = d.travelAt ? d.travelAt(a.time) : 0; return d.travelAt ? lastTravel : (d.speed ?? 0) * t;
    },
    /** rückt die Zeit vor und liefert den in diesem Schritt zurückgelegten Weg nach vorn (Laufgeschwindigkeit bzw. Root Motion) */
    update(dt) {
      mixer.update(dt);
      for (const n in act) if (n !== A.current && act[n].isRunning() && act[n].getEffectiveWeight() <= 0) act[n].stop();
      const d = defs[A.current]; if (!d) return 0;
      if (d.travelAt) { const tr = d.travelAt(act[A.current].time), step = tr - lastTravel; lastTravel = tr; return step; }
      return (d.speed ?? 0) * dt * mixer.timeScale;
    } };
  mixer.addEventListener('finished', e => { if (e.action === act[A.current]) A.play('idle', .3); });
  return A;
}
export { CLIPS };
