// Renders Snap objects. Same path for host (snap every frame) and clients (snaps at net rate,
// smoothed here). Events trigger particles, sounds and hit effects.
import { hypot } from '../hyp';
import { mergeClump, syncClump, disposeMerged, Freezer, freezeFrame } from './plantmerge';
import * as THREE from 'three';
import { Balancing, BERRIES, COMBOS, BuildingType, ENEMIES, EnemyType, FRUITS, FruitType, isBuilding, MUSHROOMS, SKILLS, SkillId, Weapon, WEAPONS } from '../config';
import { buildBuilding, chestModel, type BuildingView } from './buildings';
import { BK, Slot, accepts, cornerAngle, hexDist, hexR, outType, plantOrder, tileContrib, tileCost, triPlant, slotAt, slotFits, slotPositions } from '../sim/sim';
// soft round glow for the rim pulse
/** 29.11.2026 (Basti) health bars of things that get repaired (chest, fields, buildings): yellow while lightly hurt, red from half down */
const BAR_YELLOW = 0xffbf00, BAR_RED = 0xd23a2e, dmgCol = (f: number) => f > .5 ? BAR_YELLOW : BAR_RED;
const pulseTex = (() => { const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!; const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(.3, 'rgba(255,255,255,.5)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, S, S); return new THREE.CanvasTexture(cv); })();
import { EF, ESnap, Ev, PSnap, Snap } from '../sim/snap';
// glowing lava cracks under the chili bed (white, tinted by the material)
const lavaTex = (() => {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!;
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); grd.addColorStop(0, 'rgba(255,255,255,.4)'); grd.addColorStop(.8, 'rgba(255,255,255,.15)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    g.strokeStyle = pass ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,.35)'; g.lineWidth = pass ? 2.2 : 7;
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 16; i++) {
      let x = S / 2 + (rnd() - .5) * S * .7, y = S / 2 + (rnd() - .5) * S * .7, a = rnd() * 7;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { a += (rnd() - .5) * 1.4; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
      g.stroke();
    }
  }
  return new THREE.CanvasTexture(cv);
})();
import { BUILD_SND_EVERY, benchWork, buildingSound, loopSfx, play, setListener, sfx, stopAllLoops } from '../audio';
import { FireSprites, FlameFx, GroundHeat, flameLight, makeFlame, resetFlameLight, updateFlame } from './flame';
import { fieldArt, fruitIcon, mini, mushIcon, skillIcon } from '../ui/icons';
import {
  GEO, M, PART, V, addMat, lightning, updateBolts, clearBolts, barGroup, barOccluders, barScene, syncBarPass, enemyBars, burst, camera, clamp, clearFx, composer, decal, gradePass, lerp, lerpAngle, makeBar, moon,
  part, punchStar, dustCloud, pxScale, rand, rakeSweep, rectGeo, scene, sectorGeo, setBar, torch, updateFx, windU, gardenLight, renderer, envU,
} from './core';
import { ASP_TIP_BUSH, BUSH_MAT, juiceBottle, CHILI_STEM, EYE_COL, FRUIT_COL, FRUIT_HEX, PLAYER_RING, PROJ_ASP, PROJ_ASP_TIP, PlantMats, ELITE_COL, INK, buildEnemy, buildPlant, buildPlayer, fruitMesh, EnemyParts } from './models';
import { BOSS_KEY, DEATH_TIME, animalKey, setEnemyLook, setRim, variantKeys } from './animals';
import { FUNGUS_SPORE } from './fungi';
import { AnimState, Herd, StunStars } from './herd';
import { loadNature, natureMesh } from './nature';
import { setBareRoom } from './world';
import { buildWorld, setChasms, setEarthSpots, updateGround, clearEyes, updateEyes, warnEyes, updateFog, syncTorches, updateTorches } from './world';
import { GROUND_MAT, rakeHead, sickleModel, handRakeModel } from './models';
import { dayNow, updateDayNight } from './daynight';
import { lavaBedMaterial } from './textures';
import { buildBed } from './beds';
import { MerchantFx, merchantReset, merchantWarm } from './merchant';
import { Rig, animateArms, animateLegs, disposeFarmer, sitPose } from './farmer';
import { carryApply, carryRestore } from './carry';
import { Look, cleanLook, lookKey } from '../look';
import { FlourFX } from './flourfx';
import { BossFX, animFrostClump, frostClump } from './bossfx';
import { MinePool } from './minepool';
import { MUSH_HEX, ShroomPool, mushMesh } from './mushrooms';
import { EggFX, fryingPan } from './eggfx';
import { friedEgg, rawEgg } from './eggfx';
import { eggSling, flourSack, aspCrossbow, cabHeld, chiliThrower, cranGun, grainSmg, setArsenalEnv, setArsenalLight, tintBerries, wheatShotgun } from './arsenal';
// 25.11.2026 Werkbank-Techtree (P4): workbench + hammer + work dust, pea pistol, cabbage wall pool (P2 assets)
import { BENCH_TOP, XP_GOLD, createHammer, createWorkbench, hammerSwing, type Workbench } from './workbench';
import { DUST_CAP, createDust } from './dustfx';
import { createWallPool, type WallPiece } from './wallpool';
import { createSackPool, type SackPiece } from './sackpool';
import { sackSpot } from '../sim/sacks';
import { fertRecipe, fieldUpOf, rNodes } from '../sim/research';
import { MycelFx } from './mycelfx';
import { RiftFx, riftMesh } from './riftfx';
import { peaPistol, peaProjectile, type PeaPistol } from './peapistol';
import { setCraftEnv, setCraftLight } from './craftkit';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Held, animBomb, animHeld, animNode, animProj, bombMesh, buildHeld, clearComboFx, comboEvent, comboOf, nodeMesh, projMesh, updateComboFx } from './combos';
const DBG_CAM = import.meta.env.DEV ? new URLSearchParams(location.search).get('cam')?.split(',').map(Number) ?? null : null;

const EGG_BK = BK.indexOf('egg');
const NUM_COL: Record<string, string> = { w: '#fff4d6', r: '#ffe3a0', g: '#c8ff9a', p: '#ff8090', b: '#ff6b7a', c: '#c8ff80', f: '#ffb35c', h: '#ff6b5a', v: '#9cff60', y: '#ffe23a', z: '#bfe4ff', o: '#ffa040', t: '#c89aff', i: '#bfe8ff' };

interface PView { /** weapon on the back (0) .. in the hand (1), smoothed from s.dk */ dk?: number; chiliH?: THREE.Group; tool?: { pivot: THREE.Group; sickle: THREE.Group; hrake: THREE.Group; grip: THREE.Object3D }; toolK?: number; swSide?: number; swLast?: number; sack?: THREE.Group; pan?: ReturnType<typeof fryingPan>; panT?: number; sling?: ReturnType<typeof eggSling>; slingT?: number; gun?: { g: THREE.Group; anim: THREE.Group }; smg?: { g: THREE.Group; anim: THREE.Group }; cabH?: THREE.Group; cw?: Held; cwT?: number; heatT?: number; twist?: number; xbow?: { g: THREE.Group; bolt: THREE.Group }; flame?: { fx: FlameFx; gun: THREE.Group; ang: number; was: boolean }; rig: Rig; lookKey: string; walk: number; label?: THREE.Sprite; wandGrip: THREE.Object3D; stepN?: number; g: THREE.Group; body: THREE.Group; rake: THREE.Group; head: THREE.Group; wand: THREE.Group; wandTip: THREE.Object3D; lemonMat: THREE.MeshStandardMaterial; stars: THREE.Group; ring: THREE.Mesh; bar: THREE.Group; cbar?: THREE.Group; hbar?: THREE.Group; s: PSnap; x: number; z: number; rot: number; recoil: number;
  /** 25.11.2026 Werkbank-Techtree: Erbsenpistole (+ ms of the last shot), Weizen-Schrotflinte, Steinkohle cabbage in the hand (+ ms of the last post),
   *  hammer at the bench: pivot + model, swing phase, work blend 0..1, hit point on the bench top (world), dust slot */
  pea?: PeaPistol; peaT?: number; wgun?: { g: THREE.Group; anim: THREE.Group }; wallH?: THREE.Group; wallT?: number;
  ham?: { pivot: THREE.Group; h: ReturnType<typeof createHammer> }; hph?: number; bwk?: number; hx?: number; hz?: number; dustI?: number; lean?: number; /** 26.11.2026 what the hammer works on: 1 bench, 2 chest */ bwAt?: number; /** 28.11.2026 bending down to a mushroom 0..1 */ pkk?: number; /** 29.11.2026 meditation breath phase */ hph2?: number }
interface Corpse { v: EView; t: number }
interface EView { g: THREE.Group; P: EnemyParts; type: EnemyType; elite: boolean; key: string; st: AnimState; s: ESnap; x: number; z: number; squash: number; carry: string; ind?: THREE.Mesh; ph?: number }
/** missed cranberry lying on the ground (hot = Hot-Cran combo) */
const mineObj = (hot: boolean) => new THREE.Mesh(GEO.sph, new THREE.MeshStandardMaterial({ color: hot ? 0xff7a20 : 0xff2040, emissive: hot ? 0xff4a00 : 0xff1030, emissiveIntensity: 1.6 }));
/** 25.11.2026 Weizen-Schrotflinte pellet: golden, glowing a little like the other projectiles */
const WSHOT_GRAIN = M(0xe8b850, { e: 0xb88018, ei: .45, r: .5, flat: false });
/** projectile mesh by sim kind (0 asparagus bolt, 1 cranberry, 2+ combos) */
function projObj(kind: number): THREE.Object3D {
      if (kind === 13) return peaProjectile(); // 25.11.2026 Erbsenpistole: one big glossy pea
      if (kind === 14) { const g = new THREE.Group(); part(g, GEO.sph, WSHOT_GRAIN, .032, .032, .062, 0, 0, 0, false); return g; } // Weizen-Schrotflinte: a plump golden grain (no additive streak: 8 per shot would bloom into a white blob)
      if (kind >= 2) return projMesh(kind);
      if (kind !== 0) return fruitMesh('cran', .72, false, true); // 25.11.2026: smaller shotgun berries (.9 -> .72)
      const m = new THREE.Group();
      const st = part(m, GEO.cyl, PROJ_ASP, .035, .45, .035, 0, 0, 0, false); st.rotation.x = Math.PI / 2;
      const tp = part(m, GEO.cone, PROJ_ASP_TIP, .05, .14, .05, 0, 0, .28, false); tp.rotation.x = Math.PI / 2;
      return m;
}
/** eggs stacked into the pyramid at the hens: plain upright eggs */
const EGG_STACK = new THREE.MeshStandardMaterial({ color: 0xf2e0c0, roughness: .42, emissive: 0xffe8c8, emissiveIntensity: .14 });
/** crop cycle: sepia tint of dried-out plants, green unripe fruit (23.11.2026) */
const DRY_COL = new THREE.Color(0x6e5430), DRY_HEAD = new THREE.Color(0x5c4528), WHEAT_GOLD = new THREE.Color(0xd8b048);
/** dried-up fruit after the harvest (23.11.2026: berries turn brown at once) */
const DEAD_FRUIT = M(0x5a3e24, { r: .9 });
/** share of the growing time the plants stay dried up after the harvest, then young and green */
const CROP_DEAD = .35;
/** growth stages of every plant except wheat (24.11.2026): size of the plant while tiny / small (ripe = 1), h = extra height factor, f = fruit size when ripe */
const CROP_STAGE: Record<string, { 0: number; 1: number; f: number; h?: number }> = {
  def: { 0: .3, 1: .55, f: 1.15 }, blue: { 0: .3, 1: .55, f: 1.4 }, black: { 0: .3, 1: .55, f: 1.35 }, cran: { 0: .3, 1: .55, f: 1.45 },
  asp: { 0: .5, 1: .75, f: 1.15, h: .5 }, cab: { 0: .3, 1: .55, f: 1 }, pea: { 0: .3, 1: .55, f: 1.3 },
};
/** ripe berry bush: leaves a bit desaturated and browner */
const ripeTint = (c: THREE.Color) => { const o = { h: 0, s: 0, l: 0 }; c.getHSL(o); return new THREE.Color().setHSL(o.h - .05, o.s * .7, o.l * 1.06).lerp(DRY_COL, .12); };
const UNRIPE: Partial<Record<FruitType, THREE.Material>> = {
  blue: M(0x7fae4a, { r: .5 }), cran: M(0x9ab84a, { r: .5 }), black: M(0x9a3a34, { r: .4 }), chili: M(0x4f9a2a, { r: .4 }), lemon: M(0x6aa83a, { r: .5 }), wheat: M(0x8ab84a), asp: M(0x6a9a3a), pea: M(0x5f9a3c, { r: .5 }),
};
const THORN_VINE = M(0x4a2a2a, { r: .7 }), THORN_SPIKE = M(0xd8c0a8, { r: .5 }), THORN_LEAF = M(0x2a4a30, { r: .7 });
let THORN_GEO: { vine: THREE.BufferGeometry; spikes: [number, number, number, number, number][] } | null = null;
/** helix of a thorny bramble: 2 turns around a unit cylinder, spikes pointing outwards, a few small leaves */
function thornWrap() {
  if (!THORN_GEO) {
    const pts: THREE.Vector3[] = []; for (let i = 0; i <= 64; i++) { const t = i / 64, a = t * Math.PI * 4; pts.push(V(Math.cos(a), t, Math.sin(a))); }
    const spikes: [number, number, number, number, number][] = []; for (let i = 0; i < 22; i++) { const t = (i + .5) / 22, a = t * Math.PI * 4; spikes.push([Math.cos(a), t, Math.sin(a), a, i % 2 ? .4 : -.4]); }
    THORN_GEO = { vine: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, .07, 6, false), spikes };
  }
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  inner.add(new THREE.Mesh(THORN_GEO.vine, THORN_VINE));
  for (const [x, y, z, a, tilt] of THORN_GEO.spikes) { const c = part(inner, GEO.cone, THORN_SPIKE, .07, .2, .07, x * 1.06, y, z * 1.04, false); c.rotation.set(0, -a, -Math.PI / 2 + tilt); }
  for (let i = 0; i < 5; i++) { const t = (i + .3) / 5, a = t * Math.PI * 4; const l = part(inner, GEO.lo, THORN_LEAF, .16, .05, .1, Math.cos(a) * 1.08, t, Math.sin(a) * 1.08, false); l.rotation.y = -a; }
  return g;
}
interface FView { g: THREE.Group; tier: number; type: FruitType; x: number; y: number; z: number; tx: number; ty: number; tz: number; seen: number; st?: boolean }
interface JView { m: THREE.Object3D; kind: number; x: number; y: number; z: number; tx: number; ty: number; tz: number; seen: number }
/** nature-pack broadleaf tree (about 7 units tall) scaled to a ~3.5 m nut tree */
const NUT_TREE_SCALE = .5;
const BADGE = 1.0;
const EDGE_T = .38; // synergy chips sit on the line to each neighbour, this far from the hovered field's centre // badge diameter in hex radii
const BADGES: Record<string, THREE.CanvasTexture> = {};
function badgeTex(t: FruitType, rarity = 0) {
  const key = t + rarity, have = BADGES[key]; if (have) return have;
  const rim = '#' + (RARITY_COL[rarity] ?? 0xe3b964).toString(16).padStart(6, '0');
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!;
  const plate = () => {
    x.clearRect(0, 0, S, S);
    const g = x.createRadialGradient(S * .42, S * .36, S * .05, S / 2, S / 2, S * .47); g.addColorStop(0, '#2c353e'); g.addColorStop(1, '#0c1014');
    x.beginPath(); x.arc(S / 2, S / 2, S * .44, 0, Math.PI * 2); x.fillStyle = g; x.globalAlpha = .88; x.fill(); x.globalAlpha = 1;
    x.lineWidth = S * .05; x.strokeStyle = rim; x.stroke();
  };
  plate();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; BADGES[key] = tex;
  const img = new Image();
  img.onload = () => { plate(); x.drawImage(img, S * .14, S * .14, S * .72, S * .72); tex.needsUpdate = true; };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fruitIcon(t).replace('<svg ', `<svg width="${S}" height="${S}" `));
  return tex;
}
/** debuff of each shotgun berry (Saftpresse bars) */
const DEBUFF_ICON: Record<string, string> = { cran: 'bleed', blue: 'freeze', black: 'thorns' };
interface FieldView { shadow?: Freezer; bedMat: THREE.MeshStandardMaterial; g: THREE.Group; plant: THREE.Group; fruits: THREE.Mesh[]; mats: PlantMats; rim: THREE.Mesh; bar: THREE.Group; alive: boolean; type: number; rarity: number; prog: number; pulse: THREE.Sprite[]; edge: number; ep: number; pos: number; tilled: boolean; wilt?: boolean; x: number; z: number; shake: number; glow: number; hit: number; comb: number; combs: number[]; bmats: THREE.MeshStandardMaterial[]; bglow: number[]; ftype: FruitType; lava?: THREE.Mesh; lavaT: number; lv: number; rate: number;
  /** buildings: model + animation, flags (1 broken, 2 working), input stock "idx:n,...", s to the next work sound */
  bld?: BuildingView; flags?: number; stock?: string; sndT?: number;
  /** 26.11.2026 Myzellen in the field */ myc?: number;
  /** crop cycle (23.11.2026): 0..1 being harvested, 1..2 growing back; clump order of the harvest; ripe flash; base colours */
  cy?: number; order?: number[]; ripeT?: number; leafC?: THREE.Color; headC?: THREE.Color; /** crop state 0 ripe, 1 dead, 2 young; cabbage dust (0..1) */ cst?: number; dust?: number; dryM?: THREE.MeshStandardMaterial; dryH?: THREE.MeshStandardMaterial; ripeM?: THREE.MeshStandardMaterial; ripeH?: THREE.MeshStandardMaterial }
/** purely visual debris of a rake stroke: fruit shaken off the bush and whirling leaves */
interface Bit { m: THREE.Object3D; vx: number; vy: number; vz: number; t: number; life: number; leaf: boolean; spin: number; s0: number; landed: boolean }
const LEAF_GEO = (() => { const g = new THREE.PlaneGeometry(.11, .07); g.translate(0, 0, 0); return g; })();
const leafMats = new Map<number, THREE.MeshLambertMaterial>();
/** bed outline: a hexagon rounded towards a circle with a ragged, noisy edge; inner part opaque, outer fringe fades out
 *  (vertex alpha) so the bed blends into the ground. Flat in XZ, facing up. */
function softBedGeo(H: number, seed: number) {
  const N = 72, pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const hexR = (a: number) => { const t = ((a + Math.PI / 2) % (Math.PI / 3) + Math.PI / 3) % (Math.PI / 3) - Math.PI / 6; return Math.cos(Math.PI / 6) / Math.cos(t); };
  const nz = (a: number, f: number) => Math.sin(a * f + seed) * .5 + Math.sin(a * (f * 2.3) + seed * 1.7) * .3 + Math.sin(a * (f * 5.1) + seed * .3) * .2;
  const v = (x: number, z: number, al: number) => { pos.push(x, 0, z); col.push(1, 1, 1, al); uv.push(x / (2 * H) + .5, z / (2 * H) + .5); return pos.length / 3 - 1; };
  const c = v(0, 0, 1), ring: number[][] = [[], [], []];
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, r = H * (hexR(a) * .55 + .45 * .93) * (1 + nz(a, 7) * .05), ca = Math.cos(a), sa = Math.sin(a);
    ring[0].push(v(ca * r * .8, sa * r * .8, 1));
    ring[1].push(v(ca * r * (.98 + nz(a, 11) * .04), sa * r * (.98 + nz(a, 11) * .04), .8));
    const ro = r * (1.1 + Math.max(0, nz(a, 13)) * .08); ring[2].push(v(ca * ro, sa * ro, 0));
  }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N; idx.push(c, ring[0][j], ring[0][i]);
    for (let k = 0; k < 2; k++) { const a0 = ring[k][i], a1 = ring[k][j], b0 = ring[k + 1][i], b1 = ring[k + 1][j]; idx.push(a0, a1, b1, a0, b1, b0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
function leafMat(c: THREE.Color) { const k = c.getHex(); let m = leafMats.get(k); if (!m) { m = new THREE.MeshLambertMaterial({ color: c.clone().multiplyScalar(1.5), side: THREE.DoubleSide }); leafMats.set(k, m); } return m; }
// common, uncommon, rare, epic, legendary
export const RARITY_COL = [0x9a9488, 0x5fd35f, 0x4a8cff, 0xb05cff, 0xffa020];

export interface LocalAim { weapon: Weapon | null; x: number; z: number; show: boolean }

export class GameView {
  cfg!: Balancing;
  private flourFx = new FlourFX();
  private _bfx?: BossFX; // 29.11.2026 boss effects (frost / earth)
  private get bfx() { return this._bfx ??= new BossFX(this.cfg); }
  /** 29.11.2026 attack pattern of a boss of this role (enemies.boss.order / kinds) */
  private bossKind(type: string) { const B = this.cfg.enemies.boss, i = (B.order ?? []).indexOf(type as EnemyType); return i >= 0 ? B.kinds?.[i] : undefined; }
  private minePool = new MinePool(); // Kohlminen: one InstancedMesh, up to 100+
  /** 27.11.2026 Wildpilze at the rim (instanced), chips over composter and chest */
  private shroomPool: ShroomPool | null = null; private shBars = new Map<number, HTMLElement>(); private compEl: HTMLElement | null = null; private chestEl: HTMLElement | null = null; private chestUpT = 0;
  private eggFx = new EggFX();
  me = 0;
  smooth = false; // clients interpolate
  snap: Snap | null = null;
  private dyn = new THREE.Group();
  private players = new Map<number, PView>();
  private enemies = new Map<number, EView>();
  private corpses: Corpse[] = [];
  /** all animals: one instanced draw per species with baked motion (herd.ts, 25.11.2026) */
  private _herd: Herd | null = null;
  private get herd() { return this._herd ??= new Herd(scene, this.cfg?.enemies.hedgehog.puffScale ?? .3); }
  private _stars: StunStars | null = null;
  private get stunStars() { return this._stars ??= new StunStars(scene, GEO.ico); }
  private herdItem(v: EView) { return { key: v.key, st: v.st, g: v.g, body: v.P.body, mat: v.P.mats[0], eyeMat: v.P.a.eyeMat, spineMat: v.P.spines, tongue: v.P.tongue }; }
  private fruits = new Map<number, FView>();
  private projs = new Map<number, JView>();
  private bombs = new Map<number, JView>();
  private mines = new Map<number, JView>();
  private fields = new Map<number, FieldView>();
  private pools = new Map<number, JView>();
  private bbombs = new Map<number, JView>();
  private snodes = new Map<number, JView>();
  private slots: Slot[] = [];
  // build mode (top-down strategy view)
  placing: FruitType | null = null;
  private slotOverlay = new THREE.Group();
  private hoverSlot = -1;
  private placeT = 0;
  private aimInd: Record<string, THREE.Mesh> = {};
  private aggro: THREE.Mesh;
  private nums: { el: HTMLElement; p: THREE.Vector3; t: number }[] = [];
  private dmgLayer = document.getElementById('dmg')!;
  /** Saftpresse (23.11.2026): bar stack above every press, rising "+1 % ..." texts, when each berry's bar last grew */
  private pressEls = new Map<number, HTMLElement>(); private juiceTxt: { el: HTMLElement; p: THREE.Vector3; t: number }[] = [];
  private jcPrev: number[] = []; private jcOn = [0, 0, 0];
  private shake = 0; private dtLast = .016;
  private heat!: GroundHeat; private fire!: FireSprites;
  private bits: Bit[] = [];
  /** goods flying into a building */
  private flyers: { m: THREE.Object3D; fx: number; fy: number; fz: number; tx: number; tz: number; t: number; T: number }[] = [];
  hurtT = 0;
  /** camera distance factor (23.11.2026: default 30 % closer than before; zoom out at most to the old distance, in to another 30 % closer) */
  static readonly ZOOM = { def: .7, min: .49, max: 1 };
  zoom = GameView.ZOOM.def;
  setZoom(z: number) { this.zoom = clamp(z, GameView.ZOOM.min, GameView.ZOOM.max); }
  /** mouse wheel: + zooms out, - zooms in */
  zoomBy(dy: number) { this.setZoom(this.zoom * Math.pow(1.0015, dy)); }
  private berryT = 0;
  private lowHp = 0;
  /** low-HP warning for the local player: red screen edges (life itself shows in the HUD bar + bars over the mates) */
  private lowHpWarn(v: PView, frac: number) {
    const H = this.cfg.hud.hat, now = performance.now() / 1000; frac = clamp(frac, 0, 1);
    if (v.s.id === this.me) this.lowHp = v.s.al && frac <= H.vignetteBelow ? H.vignetteStrength * (.8 + .2 * Math.sin(now * 3)) : 0;
  }
  /** player looks (character editor), by player id; a changed look rebuilds that figure */
  private looks = new Map<number, Look>();
  setLooks(list: { id: number; look?: Look }[]) { for (const p of list) if (p.look) this.looks.set(p.id, cleanLook(p.look)); }
  private lookFor(id: number, c: number): Look { return this.looks.get(id) ?? { name: '', animal: c % 5, fur: c % 5, eyes: c % 5, outfit: c % 6, hat: 1 + c % 5, hatCol: c % 6, glasses: 0, glassCol: 0, earring: 0, pierce: 0, metal: 0 }; }
  private nameLabel(name: string, c: number) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48; const x = cv.getContext('2d')!;
    x.font = '700 30px "Alegreya Sans", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,.75)'; x.strokeText(name, 128, 25);
    x.fillStyle = '#' + new THREE.Color(PLAYER_RING[c % 4]).getHexString(); x.fillText(name, 128, 25);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sp.scale.set(1.2, .225, 1); sp.renderOrder = 5;
    return sp;
  }
  /** lying blueberries glow and pulse more the closer the team is to the next level */
  private berryGlow(dt: number) {
    const s = this.snap; const k = s && s.nx ? clamp(s.xp / s.nx, 0, 1) : 0;
    this.berryT += dt * (1.5 + k * k * 9);
    const pulse = .5 + .5 * Math.sin(this.berryT * Math.PI * 2);
    // a soft base glow so they can be spotted by day, swelling gently towards the next level-up
    GROUND_MAT.blue.emissiveIntensity = .45 + k * k * .35 + pulse * k * k * k * .2;
  }
  private fieldKey = '';
  private frameId = 0;
  /** 25.11.2026 Werkbank on its hex slot (s.bn): model + the idea hanging on it */
  private bench: { g: THREE.Group; wb: Workbench; slot: number; x: number; z: number } | null = null;
  /** grey work dust in front of every hammering player (one instanced draw, dustfx.ts) */
  private benchDust = createDust(scene, { dayU: envU.uDay });
  /** 26.11.2026 Myzel-XP orbs, Myzellen shimmer + auto-harvest bolts */
  private myc = new MycelFx(scene);
  /** 26.11.2026 chest HP bar (animals attack the chest), knock of the last hit */
  private chestBar: THREE.Group | null = null; private chestKick = 0; private chestAtk = false; private chestBat = false;
  /** Steinkohle posts + links (one instanced pool, wallpool.ts); first sync after a load / join without the build-up animation */
  private wallPool = createWallPool(scene);
  private wallInit = false; private wallSig = NaN; private wallList: WallPiece[] = [];
  /** 26.11.2026 Mehlsäcke stacks (sackpool.ts) + aim preview of the local player */
  private sackPool = createSackPool(scene);
  private sackInit = false; private sackSig = NaN; private sackList: SackPiece[] = [];
  localAim: LocalAim = { weapon: null, x: 0, z: 1, show: false };
  onEvent: (e: Ev) => void = () => {};

  constructor() {
    buildWorld();
    const envTex = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
    setArsenalEnv(envTex); setCraftEnv(envTex); // reflections for the weapon props (arsenal + Werkbank kit)
    this.heat = new GroundHeat(scene); this.fire = new FireSprites(scene);
    scene.add(this.dyn); scene.add(flameLight); // shared flamethrower light, always there (see flame.ts)
    // Händler (24.11.2026): squeaks and rumble follow the cart, quieter far from the own player
    const near = (x: number, z: number) => { const me = this.players.get(this.me); const d = me ? hypot(x - me.x, z - me.z) : 8; return Math.max(0, Math.min(1, 1 - (d - 4) / 20)) ** 2; };
    this.merchant.onSqueak = (x, z, v) => { const a = near(x, z) * v; if (a > .02) play('cartSqueak', a); };
    this.merchant.onRoll = (x, z, v) => { const a = near(x, z) * v; if (a > .02) play('cartRoll', a); };
    this.aggro = new THREE.Mesh(GEO.ring, addMat(0xe3b964, .006)); this.aggro.rotation.x = -Math.PI / 2; this.aggro.position.y = .03; scene.add(this.aggro);
  }
  // ---------------- build mode ----------------
  /** true: upgrade card (+1 onto a tile of the same type), false: new tile */
  placeStack = false;
  /** 23.11.2026 hex field from a level-up: the slots it may go on (sim rules: free slot, same type below level 3, chains) */
  allowed: Set<number> | null = null;
  setAllowed(list: number[] | null | undefined) {
    const k = list ? list.join(',') : '';
    if (k === this.allowedKey) return; this.allowedKey = k;
    this.allowed = list ? new Set(list) : null;
  }
  private allowedKey = '';
  /** Cheat-Optionen (24.11.2026): free build mode (every type everywhere), tool = build / downgrade / demolish,
   *  inset = px of the screen covered by the build bar (right on phones, bottom on PC) so the garden is framed in the rest */
  free = false; tool: 'build' | 'down' | 'del' = 'build';
  inset = { t: 0, r: 0, b: 0 };
  setFree(on: boolean, type: FruitType | null, tool: 'build' | 'down' | 'del' = 'build') {
    const changed = this.free !== on || this.tool !== tool;
    this.free = on; this.tool = tool;
    if (changed) { const t = this.placing; this.placing = null; this.setPlacing(on ? type : t); }
    else this.setPlacing(on ? type : null);
    if (!on) this.inset = { t: 0, r: 0, b: 0 };
  }
  /** placing fields (25.11.2026): pinch / wheel zooms into the garden overview (1 = whole garden), one finger pans when zoomed */
  placeZoom = 1; placePan = { x: 0, z: 0 }; private placeExt = 10; private gardenExt = 10;
  static readonly PLACE_ZOOM_MIN = .35; static readonly PLACE_ZOOM_TOUCH = .55;
  setPlaceZoom(z: number) { this.placeZoom = clamp(z, GameView.PLACE_ZOOM_MIN, 1); this.clampPan(); }
  /** pan the zoomed overview by screen pixels (drag) */
  panPlace(dx: number, dy: number) {
    const hh = this.placeExt * this.placeZoom, wpp = 2 * hh / Math.max(1, innerHeight);
    this.placePan.x -= dx * wpp; this.placePan.z -= dy * wpp; this.clampPan();
  }
  private clampPan() { const m = this.gardenExt * (1 - this.placeZoom) / (1 - GameView.PLACE_ZOOM_MIN); // fully zoomed in: the garden edge can reach the screen centre
    this.placePan.x = clamp(this.placePan.x, -m, m); this.placePan.z = clamp(this.placePan.z, -m, m); }
  setPlacing(type: FruitType | null, stack = false) {
    if (this.placing === type && this.placeStack === stack) return;
    if (!this.placing && type) { // phones (25.11.2026, Basti): start closer, around the player; pinch out to see the whole garden
      this.placeZoom = 1; this.placePan = { x: 0, z: 0 };
      const me = this.players.get(this.me);
      if (document.body.dataset.input === 'touch' && !this.free) { this.placeZoom = GameView.PLACE_ZOOM_TOUCH; if (me) { this.placePan = { x: me.x, z: me.z }; this.clampPan(); } }
    }
    this.placing = type; this.placeStack = stack; this.hoverSlot = -1;
    for (const c of [...this.slotOverlay.children]) this.slotOverlay.remove(c);
    this.infoLayer.innerHTML = ''; this.infoEls = []; this.infoKey = []; this.edgeEls = [];
    if (!type || !this.cfg) return;
    const H = hexR(this.cfg);
    for (const s of this.slots) {
      const g = new THREE.Group(); g.position.set(s.x, .06, s.z); g.visible = this.free && this.tool !== 'build' ? !s.chest && !s.bench && (!s.forest || this.fields.has(this.slots.indexOf(s))) : slotFits(this.cfg, s, type); // nut trees only in the forest, everything else only in the garden
      const fill = new THREE.Mesh(new THREE.CircleGeometry(H * .93, 6, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .06, depthWrite: false }));
      const line = new THREE.Mesh(new THREE.RingGeometry(H * .86, H * .95, 6, 1, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false }));
      fill.rotation.x = line.rotation.x = -Math.PI / 2;
      if (s.forest) for (const m of [fill, line]) (m.material as THREE.MeshBasicMaterial).depthTest = false; // forest slots sit between the bushes: draw them on top
      // big fruit badge in the middle: what grows here (top-down: instantly visible what would be overbuilt)
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex('blue'), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      badge.position.set(0, .4, -H * .1); badge.scale.setScalar(H * BADGE); badge.renderOrder = 20; badge.visible = false;
      g.add(fill, line, badge); g.renderOrder = 5; this.slotOverlay.add(g);
      // field info (HTML): level gems on top, below: fruit per second and the step bar to the next rarity
      const el = document.createElement('div'); el.className = 'fInfo'; el.hidden = true;
      el.innerHTML = `<div class="fLv"></div><div class="fBot"><div class="fRate"></div><div class="fBar"></div></div>`;
      this.infoLayer.appendChild(el); this.infoEls.push(el);
    }
  }
  private infoLayer = (() => { const d = document.createElement('div'); d.id = 'fieldInfo'; document.getElementById('dmg')!.after(d); return d; })();
  private infoEls: HTMLElement[] = [];
  private infoKey: string[] = [];
  /** synergy chips on the edges between the hovered slot and its neighbours */
  private edgeEls: HTMLElement[] = [];
  private edgeChip(k: number) {
    let el = this.edgeEls[k];
    if (!el || !el.isConnected) { el = document.createElement('div'); el.className = 'fEdge'; this.infoLayer.appendChild(el); this.edgeEls[k] = el; }
    return el;
  }
  setHover(cx: number, cy: number) { this.hoverSlot = this.slotFromScreen(cx, cy); }
  /** slot kept highlighted while the overbuild confirmation is open */
  confirmSlot = -1;
  /** type of the living field on a slot (null = free or dead) */
  fieldTypeAt(slot: number): FruitType | null { const v = this.fields.get(slot); return v && v.alive ? FRUITS[v.type] : null; }
  /** 29.11.2026 Gebäude-Techtree: what the player can open next to him (Thinktank = techtree, Pilzkomposter, Saftpresse,
   *  Manufaktur, an empty bed = seeds), nearest first within maxD m */
  bldTargets(px: number, pz: number, maxD: number) {
    const out: { k: 'tree' | 'comp' | 'press' | 'myco' | 'seed'; slot: number; x: number; z: number; y: number; d: number }[] = [];
    const add = (k: typeof out[number]['k'], slot: number, x: number, z: number, y: number) => { const d = hypot(px - x, pz - z); if (d <= maxD) out.push({ k, slot, x, z, y, d }); };
    if (this.bench && this.cfg.research?.tank) add('tree', this.bench.slot, this.bench.x, this.bench.z, 2.1);
    for (const [slot, v] of this.fields) { if (!v.alive || !v.bld || ((v.flags ?? 0) & 1)) continue;
      const k = v.ftype === 'compost' ? 'comp' : v.ftype === 'press' ? 'press' : v.ftype === 'myco' ? 'myco' : v.ftype === 'soil' ? 'seed' : null;
      if (k) add(k, slot, v.x, v.z, k === 'seed' ? .7 : 1.9); }
    return out.sort((a, b) => a.d - b.d);
  }
  /** world point -> CSS px (null behind the camera) */
  toScreen(x: number, y: number, z: number) { const v = V(x, y, z).project(camera); if (v.z > 1) return null; return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }
  slotFromScreen(cx: number, cy: number) {
    const nx = cx / innerWidth * 2 - 1, ny = -(cy / innerHeight) * 2 + 1;
    const o = camera.position, d = V(nx, ny, .5).unproject(camera).sub(o).normalize(); if (d.y >= 0) return -1;
    const t = -o.y / d.y;
    const i = slotAt(this.cfg, this.slots, o.x + d.x * t, o.z + d.z * t);
    return i >= 0 && this.placing && !this.canPlaceView(i) ? -1 : i;
  }
  /** upgrade card: only onto a tile of the same type; new tile: free slot or another type (overbuild with confirmation) */
  canPlaceView(i: number) {
    if (this.free && this.tool !== 'build') { const f = this.fields.get(i); return !!f && (this.tool === 'del' || f.rarity > 0); }
    if (this.mycMode && this.allowed && !this.free) return this.allowed.has(i); // 29.11.2026 Myzellenbatterie: crop fields and the chest
    if (!this.placing || !slotFits(this.cfg, this.slots[i], this.placing)) return false;
    if (this.free) return true;
    if (this.allowed) return this.allowed.has(i);
    const f = this.fields.get(i), same = !!f && f.alive && FRUITS[f.type] === this.placing;
    return this.placeStack ? same : !same;
  }
  /** 26.11.2026 placing a Myzelle: the top-down view of the field build, crop fields light up, every field shows its Myzellen slots in a corner */
  mycMode = false;
  setMycMode(on: boolean) { if (this.mycMode === on) return; this.mycMode = on; this.infoKey = []; for (const el of this.infoEls) { el.innerHTML = on ? '' : `<div class="fLv"></div><div class="fBot"><div class="fRate"></div><div class="fBar"></div></div>`; el.classList.toggle('myc', on); } }
  private mycInfo(i: number, f: FieldView | null, ok: boolean, hov: boolean, px: number) {
    const el = this.infoEls[i]; if (!el) return;
    const chest = !!this.slots[i]?.chest && (ok || !!this.snap?.cb); // 29.11.2026 the chest takes one Myzellenbatterie
    const max = chest ? 1 : this.cfg.mycel?.max ?? 5, isCrop = chest || (!!f && f.alive && !f.bld && f.ftype !== 'nut');
    el.hidden = !isCrop; if (el.hidden) { this.infoKey[i] = ''; return; }
    const H = hexR(this.cfg), s0 = this.slots[i], a = cornerAngle(1), p = V(s0.x + Math.cos(a) * H * .6, 0, s0.z + Math.sin(a) * H * .6).project(camera);
    const hw = Math.max(px / 60 * (max * 16 + 14), max * 10 + 14) / 2 + 4, sx = Math.min(innerWidth - hw, Math.max(hw, (p.x + 1) / 2 * innerWidth)); // stays on screen (phone portrait)
    el.style.transform = `translate(${sx}px,${(1 - p.y) / 2 * innerHeight}px) translate(-50%,-50%)`;
    el.style.setProperty('--u', (px / 60).toFixed(3) + 'px');
    const n = chest ? (this.snap?.cb ? 1 : 0) : f!.myc ?? 0, key = `m|${n}|${ok ? 1 : 0}|${hov ? 1 : 0}`; if (this.infoKey[i] === key) return; this.infoKey[i] = key;
    el.classList.toggle('hov', hov); el.classList.toggle('full', n >= max);
    let h = ''; for (let k = 0; k < max; k++) h += `<i class="${k < n ? 'on' : ''}${hov && ok && k === n ? ' nx' : ''}"></i>`;
    el.innerHTML = `<div class="mySl">${h}</div>`;
  }
  private updateOverlay() {
    if (!this.placing) return;
    if (this.mycMode) { // 26.11.2026 Myzelle: only crop fields with room light up
      const H = hexR(this.cfg), s0 = this.slots[0], pa = V(s0.x, 0, s0.z).project(camera), pb = V(s0.x + H, 0, s0.z).project(camera), px = Math.abs(pb.x - pa.x) * innerWidth / 2;
      this.slotOverlay.children.forEach((g, i) => {
        const f = this.fields.get(i) ?? null, [fill, line, badge] = g.children as [THREE.Mesh, THREE.Mesh, THREE.Sprite];
        const ok = this.canPlaceView(i), hov = ok && (i === this.hoverSlot || i === this.confirmSlot);
        if (this.slots[i]?.chest) g.visible = ok || !!this.snap?.cb; // 29.11.2026 chest slot (hidden for fields)
        const bm = badge.material as THREE.SpriteMaterial; badge.visible = !!f && f.alive;
        if (f && f.alive) { const t = badgeTex(FRUITS[f.type], f.rarity); if (bm.map !== t) { bm.map = t; bm.needsUpdate = true; } badge.scale.setScalar(H * BADGE * (hov ? 1.1 : 1)); bm.color.set(ok ? 0xffffff : 0x9a9a9a); bm.opacity = hov ? 1 : ok ? .92 : .5; }
        const col = ok ? 0xc890ff : 0x666666;
        (fill.material as THREE.MeshBasicMaterial).color.set(col); (fill.material as THREE.MeshBasicMaterial).opacity = hov ? .34 : ok ? .1 : .02;
        (line.material as THREE.MeshBasicMaterial).color.set(ok && hov ? 0xffe24a : col); (line.material as THREE.MeshBasicMaterial).opacity = hov ? .95 : ok ? .55 : .1;
        this.mycInfo(i, f, ok, hov, px);
      });
      for (const el of this.edgeEls) if (el) el.hidden = true;
      return;
    }
    const type = FRUITS.indexOf(this.placing);
    // screen scale of one hex (for the HTML labels)
    const H = hexR(this.cfg), s0 = this.slots[0], pa = V(s0.x, 0, s0.z).project(camera), pb = V(s0.x + H, 0, s0.z).project(camera);
    const px = Math.abs(pb.x - pa.x) * innerWidth / 2; // pixels per H
    const pv = this.buildPreview(type);
    this.slotOverlay.children.forEach((g, i) => {
      if (!g.visible) { this.fieldInfo(i, null, false, false, px, pv); return; }
      const [fill, line, badge] = g.children as [THREE.Mesh, THREE.Mesh, THREE.Sprite];
      const f = this.fields.get(i), same = !!f && f.alive && f.type === type && !(this.free && this.tool !== 'build'), ok = this.canPlaceView(i);
      const col = !ok ? 0x666666 : this.free && this.tool === 'del' ? 0xff5a4a : this.free && this.tool === 'down' ? 0xffa040 : !f ? 0xffffff : same ? 0xffd860 : 0xff6a5a;
      const hov = i === this.hoverSlot || i === this.confirmSlot;
      const bm = badge.material as THREE.SpriteMaterial; badge.visible = !!f && f.alive;
      const ghost = hov && pv.slot === i && (!f || !f.alive);
      if (ghost) { // preview of the new field on a free spot
        badge.visible = true; const t = badgeTex(this.placing!, 0); if (bm.map !== t) { bm.map = t; bm.needsUpdate = true; }
        badge.scale.setScalar(hexR(this.cfg) * BADGE * (.96 + .04 * Math.sin(performance.now() / 160))); bm.color.set(0xffffff); bm.opacity = .85;
      } else if (f && f.alive) {
        const t = badgeTex(FRUITS[f.type], f.rarity); if (bm.map !== t) { bm.map = t; bm.needsUpdate = true; }
        const over = !same && hov && !(this.free && this.tool === 'down'), now = performance.now() / 1000;
        badge.scale.setScalar(hexR(this.cfg) * BADGE * (hov ? 1.1 : 1) * (over ? 1 + .05 * Math.sin(now * 10) : 1));
        bm.color.set(over ? 0xffb0a0 : ok ? 0xffffff : 0x9a9a9a); bm.opacity = hov ? 1 : ok ? .92 : .55;
      }
      (fill.material as THREE.MeshBasicMaterial).color.set(col); (fill.material as THREE.MeshBasicMaterial).opacity = hov ? (f && f.alive ? .38 : .16) : ok ? .07 : .02;
      (line.material as THREE.MeshBasicMaterial).color.set(col); (line.material as THREE.MeshBasicMaterial).opacity = hov ? .95 : ok ? .45 : .12;
      this.fieldInfo(i, f && f.alive ? f : null, same, hov, px, pv);
    });
    this.edgeInfo(pv, px);
  }

  /** what the build under the pointer would change: new level on the hovered slot, rates before/after for every tile */
  private buildPreview(type: number) {
    const br = this.snap?.br ?? [];
    const cur = new Map<number, { t: number; r: number }>();
    for (const [slot, v] of this.fields) if (v.alive) cur.set(slot, { t: v.type, r: v.rarity });
    const h = this.confirmSlot >= 0 ? this.confirmSlot : this.hoverSlot;
    const g = h >= 0 ? this.slotOverlay.children[h] : null;
    const next = new Map(cur);
    let slot = -1;
    if (g && g.visible && this.canPlaceView(h)) {
      slot = h; const c = cur.get(h), v = this.fields.get(h);
      if (this.free && this.tool === 'del') next.delete(h);
      else if (this.free && this.tool === 'down' && c) next.set(h, { t: c.t, r: Math.max(0, c.r - 1) });
      else if (this.free && c && c.t === type) next.set(h, { t: type, r: Math.min(c.r + 1, Math.max(0, (this.cfg.tiles.maxLevel ?? 99) - 1)) });
      else if (c && c.t === type && v) next.set(h, { t: type, r: v.prog + 1 >= tileCost(this.cfg, c.r) ? c.r + 1 : c.r });
      else next.set(h, { t: type, r: 0 });
    }
    // neighbour bonus: own contribution + every adjacent tile of the same type
    const bonus = (m: Map<number, { t: number; r: number }>, i: number) => {
      const x = m.get(i); if (!x) return 0; let b = tileContrib(this.cfg, x.r);
      for (const [o, y] of m) if (o !== i && y.t === x.t && hexDist(this.slots[i], this.slots[o]) === 1) b += tileContrib(this.cfg, y.r);
      return b;
    };
    const wb = (t: number) => isBuilding(FRUITS[t]) ? 0 : this.snap?.wb ?? 0; // Brunnen: every crop field +x %
    const rate = (m: Map<number, { t: number; r: number }>, i: number) => { const x = m.get(i); return x ? (br[x.t] ?? 0) * (1 + bonus(m, i) + wb(x.t)) : 0; };
    return { slot, cur, next, bonus: (i: number) => bonus(cur, i), bonusNext: (i: number) => bonus(next, i), rateNow: (i: number) => rate(cur, i), rateNext: (i: number) => rate(next, i) };
  }
  /** arrows on the shared edges of the hovered slot: saturated green = same type (bonus), yellow-green = goods flow
   *  (this tile feeds a building next to it, or this building takes the yield of the neighbour); plus a chip with the
   *  buildings in whose reach the tile lies / the suppliers of a building */
  private edgeInfo(pv: ReturnType<GameView['buildPreview']>, px: number) {
    let k = 0;
    const links: Record<string, number> = {};
    if (pv.slot >= 0 && pv.next.get(pv.slot)) {
      const h = pv.slot, sh = this.slots[h], me = pv.next.get(h)!, T = FRUITS[me.t], out = outType(this.cfg, T);
      const ph = V(sh.x, 0, sh.z).project(camera);
      for (const [o, x] of pv.next) {
        if (o === h || hexDist(sh, this.slots[o]) !== 1) continue;
        const OT = FRUITS[x.t];
        const same = x.t === me.t, feeds = accepts(this.cfg, OT, out), takes = accepts(this.cfg, T, outType(this.cfg, OT));
        if (!same && !feeds && !takes) continue;
        if (feeds) links[OT] = (links[OT] || 0) + 1;
        if (takes) links[OT] = (links[OT] || 0) + 1;
        const so = this.slots[o], po = V(so.x, 0, so.z).project(camera);
        const ax = (ph.x + 1) / 2 * innerWidth, ay = (1 - ph.y) / 2 * innerHeight, bx = (po.x + 1) / 2 * innerWidth, by = (1 - po.y) / 2 * innerHeight;
        const ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
        const arrow = (deg: number, cls: string) => `<svg class="${cls}" viewBox="0 0 20 12" style="transform:rotate(${deg.toFixed(0)}deg)"><path d="M1 6h14M11 1.5l6 4.5-6 4.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
        let html = '';
        if (same) html += arrow(ang, 'same') + arrow(ang + 180, 'same');
        if (feeds) html += arrow(ang, 'flow');
        if (takes) html += arrow(ang + 180, 'flow');
        const el = this.edgeChip(k++); el.hidden = false; el.innerHTML = html;
        el.style.setProperty('--u', (px / 60).toFixed(3) + 'px');
        el.style.transform = `translate(${ax + (bx - ax) * EDGE_T}px,${ay + (by - ay) * EDGE_T}px) translate(-50%,-50%)`;
      }
      // reach chip under the hovered tile: icons of the linked neighbours with their count
      const keys = Object.keys(links);
      if (keys.length) {
        const el = this.edgeChip(k++); el.hidden = false;
        el.innerHTML = `<div class="reach">${keys.map(t => `<span>${fruitIcon(t)}${links[t] > 1 ? '×' + links[t] : ''}</span>`).join('')}</div>`;
        el.style.setProperty('--u', (px / 60).toFixed(3) + 'px');
        const ax = (ph.x + 1) / 2 * innerWidth, ay = (1 - ph.y) / 2 * innerHeight;
        el.style.transform = `translate(${ax}px,${ay + px * .62}px) translate(-50%,0)`;
      }
    }
    for (; k < this.edgeEls.length; k++) if (this.edgeEls[k]) this.edgeEls[k].hidden = true;
  }

  /** HTML label of one slot: level, items per second, step bar to the next level (only for the type being built) */
  private fieldInfo(i: number, f: FieldView | null, same: boolean, hov: boolean, px: number, pv: ReturnType<GameView['buildPreview']>) {
    const el = this.infoEls[i]; if (!el) return;
    const ghost = !f && pv.slot === i; // free spot under the pointer: preview of the new field
    el.hidden = !f && !ghost; if (el.hidden) { this.infoKey[i] = ''; return; }
    el.classList.toggle('ghost', ghost);
    const r = f ? f.rarity : 0, prog = f ? f.prog : 0, n = tileCost(this.cfg, r);
    const ftype = f ? FRUITS[f.type] : this.placing!;
    const now = f ? f.rate : 0, nxt = pv.slot >= 0 ? pv.rateNext(i) : now, bonus = pv.slot >= 0 ? pv.bonusNext(i) : pv.bonus(i), bonusUp = pv.slot >= 0 && Math.abs(bonus - pv.bonus(i)) > 1e-6;
    const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
    const s = this.slots[i], p = V(s.x, 0, s.z).project(camera);
    el.style.transform = `translate(${(p.x + 1) / 2 * innerWidth}px,${(1 - p.y) / 2 * innerHeight}px) translate(-50%,-50%)`;
    el.style.setProperty('--u', (px / 60).toFixed(3) + 'px');
    el.classList.toggle('hov', hov);
    const changes = pv.slot >= 0 && Math.abs(nxt - now) > .0005;
    const key = [ghost ? 'g' : '', ftype, r, prog, now, nxt.toFixed(3), bonus.toFixed(3), bonusUp ? 1 : 0, same ? 1 : 0, hov ? 1 : 0, this.placeStack ? 1 : 0].join('|'); if (this.infoKey[i] === key) return; this.infoKey[i] = key;
    const lv = el.children[0] as HTMLElement, rate = el.querySelector('.fRate') as HTMLElement, bar = el.querySelector('.fBar') as HTMLElement;
    // level: a gem in the colour of the level with its number; blinks when the next build completes the step
    const completes = same && hov && this.placeStack && prog + 1 >= n;
    const rc = (l: number) => hex(RARITY_COL[Math.min(l, RARITY_COL.length - 1)]);
    lv.innerHTML = r > 0 || completes ? `<i class="on${completes ? ' nx' : ''}" style="--c:${rc(completes ? r + 1 : r)}"></i><span>${(completes ? r + 1 : r) + (this.cfg.tiles.maxLevel ? 1 : 0)}</span>` : ''; // 23.11.2026: levels count from 1
    const num = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: v < 1 ? 2 : 1 });
    // items per second; while building: current -> after the build (green up, red down); neighbour bonus as hex chip
    const nbChip = bonus > 0 ? `<em class="nb${bonusUp && !ghost ? ' chg' : ''}"><svg viewBox="0 0 24 20"><path d="M6 1.5l5 2.9v5.8L6 13.1 1 10.2V4.4z M18 6.9l5 2.9v5.8l-5 2.9-5-2.9V9.8z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>+${Math.round(bonus * 100)}%</em>` : '';
    rate.classList.toggle('up', changes && nxt > now); rate.classList.toggle('down', changes && nxt < now);
    rate.hidden = ftype === 'compost'; // 27.11.2026 the composter makes no items per second
    rate.innerHTML = `${fruitIcon(outType(this.cfg, ftype))}<span>${ghost ? '' : changes ? num(now) + '<b>→</b>' : ''}${num(ghost || changes ? nxt : now)}/s</span>${nbChip}`;
    // step bar (upgrade card): one segment per tile still needed for the next level
    bar.hidden = !same || !this.placeStack || r >= (this.cfg.tiles.maxLevel ?? 99) - 1; // level 3 is the top: no step bar
    if (!bar.hidden) {
      let b = '';
      for (let k = 0; k < n; k++) b += `<i class="${k < prog ? 'on' : ''}${hov && k === prog ? ' nx' : ''}"></i>`;
      bar.innerHTML = b + `<b></b>`; bar.style.setProperty('--c', rc(r + 1)); bar.style.setProperty('--c0', rc(r));
    }
  }

  private rakeW = 0;
  /** Händler (24.11.2026) with his cart */
  private merchant = new MerchantFx(scene);
  /** 29.11.2026 rifts in the ground the enemies climb out of; rise progress per enemy id */
  private rifts = new RiftFx(scene); private rise = new Map<number, number>();
  setConfig(cfg: Balancing) {
    this.rakeW = cfg.rake.diameter; this.merchant.setTalk(cfg.merchant?.talkRadius ?? 2);
    this.cfg = cfg; setEnemyLook(cfg.enemies.look, cfg.enemies.variants); // 28.11.2026: Pilzwesen or animals
    setChasms(cfg); // 29.11.2026 Schluchten + ground colours
    this.slots = slotPositions(cfg);
    if (!this.slotOverlay.parent) scene.add(this.slotOverlay);
    for (const k in this.aimInd) scene.remove(this.aimInd[k]);
    this.aimInd = {
      rake: new THREE.Mesh(rectGeo(1, 1), addMat(0xffe3a0, .12)),
      cran: new THREE.Mesh(sectorGeo(1, cfg.skills.cran.cone * Math.PI / 180), addMat(0xff8090, .12)),
      asp: new THREE.Mesh(GEO.plane, addMat(0x9cff70, .2)),
      cab: new THREE.Mesh(GEO.circle, addMat(0xb8f070, .14)),
      chili: new THREE.Mesh(sectorGeo(1, 1), addMat(0xff7a30, .12)),
    };
    for (const k of ['asp', 'cab']) this.aimInd[k].rotation.x = -Math.PI / 2;
    for (const k in this.aimInd) { const m = this.aimInd[k]; (m.material as THREE.Material).side = THREE.DoubleSide; m.position.y = .045; m.visible = false; scene.add(m); }
    this.aggro.scale.setScalar(cfg.enemies.aggroRadius);
    this.flourFx.setConfig(cfg);
  }
  reset() {
    for (const c of [...this.dyn.children]) { this.dyn.remove(c); disposeMerged(c); }
    for (const c of [...barGroup.children]) barGroup.remove(c);
    for (const id of this.players.keys()) benchWork('p' + id, false);
    this.bench = null; this.benchDust.clear(); this.wallPool.clear(); this.wallInit = false; this.wallSig = NaN; this.wallList.length = 0; this.sackPool.clear(); this.sackInit = false; this.sackSig = NaN; this.sackList.length = 0;
    for (const n of this.nums) n.el.remove(); this.nums.length = 0;
    for (const n of this.juiceTxt) n.el.remove(); this.juiceTxt.length = 0; for (const el of this.pressEls.values()) el.remove(); this.pressEls.clear(); this.jcPrev = [];
    [this.players, this.enemies, this.fruits, this.projs, this.bombs, this.mines, this.fields, this.pools, this.bbombs, this.snodes].forEach(m => m.clear()); this.flyers.length = 0; clearComboFx();
    this.setPlacing(null);
    this.vanishing.length = 0; this.confirmSlot = -1;
    this.chest = null; this.chestFn = null; this.merchant.clear(); merchantReset(); this.myc.clear(); this.chestBar = null; this.chestKick = 0;
    this.flourFx.clear(); this._bfx?.clear(); this.rifts.clear(); this.rise.clear(); this.minePool.clear(); this._stars?.clear(); this.shroomPool?.clear(); for (const el of this.shBars.values()) el.remove(); this.shBars.clear(); this.compEl?.remove(); this.compEl = null; this.chestEl?.remove(); this.chestEl = null; this.eggFx.clear(); stopAllLoops(); this.heat.clear(); this.fire.clear(); PART.clear(); clearFx(); clearBolts(); clearEyes(); this.snap = null; this.fieldKey = ''; this.bits.length = 0;
  }

  // ---------------- state ----------------
  apply(s: Snap) {
    this.snap = s; const id = ++this.frameId;
    this.flourFx.sync(s.cl); this.eggFx.sync(s.eg); this.rifts.sync(s.rq);
    this.rise.clear(); if (s.er) for (let i = 0; i < s.er.length; i += 2) this.rise.set(s.er[i], s.er[i + 1]);
    if (s.sh) this.shrooms().sync(s.sh, s.t); else this.shroomPool?.sync(undefined, s.t);
    // Lager-Truhe in the centre on its own earth hex
    if (s.ch !== undefined && !this.chest) {
      const g = new THREE.Group(), H = hexR(this.cfg), bed = buildBed(H, []); g.add(bed); this.chestFn = chestModel(g); this.dyn.add(g); this.chest = g;
    }
    this.chestN = s.ch ?? 0; this.chestBat = !!s.cb;
    this.chestAtk = !!s.cv;
    if (s.cv && this.chest) { // 26.11.2026 the animals attack the chest: HP bar over it while it is hurt
      if (!this.chestBar) { this.chestBar = makeBar(1.1, .1, 0xe3b964); }
      const f = s.cv[1] > 0 ? s.cv[0] / s.cv[1] : 1;
      this.chestBar.visible = f < .999 && s.ph !== 'over'; this.chestBar.position.set(0, 1.55, 0); setBar(this.chestBar, f);
      (this.chestBar.userData.fg.material as THREE.MeshBasicMaterial).color.set(dmgCol(f));
    }
    this.myc.syncOrbs(s.xo, this.smooth ? .5 : 1);
    this.applyBench(s);
    this.applyWalls(s);
    this.applySacks(s);
    // players
    const seenP = new Set<number>();
    for (const ps of s.pl) {
      seenP.add(ps.id); let v = this.players.get(ps.id);
      const look = this.lookFor(ps.id, ps.c), lk = lookKey(look);
      if (v && v.lookKey !== lk) { // look changed (co-op: arrived after the figure was built) -> rebuild the figure
        this.dyn.remove(v.g); disposeFarmer(v.rig); if (v.label) this.dyn.remove(v.label);
        const b = buildPlayer(look, this.cfg.rake.range, ps.ra || this.cfg.rake.diameter); this.dyn.add(b.g);
        Object.assign(v, b, { lookKey: lk, xbow: undefined, label: undefined, cw: undefined });
      }
      if (!v) {
        const b = buildPlayer(look, this.cfg.rake.range, ps.ra || this.cfg.rake.diameter); this.dyn.add(b.g);
        const ring = new THREE.Mesh(GEO.ring, addMat(PLAYER_RING[ps.c % 4], .4)); ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(.5); ring.position.y = .035; this.dyn.add(ring);
        v = { ...b, ring, bar: makeBar(.7, .07, 0x6fcf4a), s: ps, x: ps.x, z: ps.z, rot: ps.f, recoil: 0, lookKey: lk, walk: 0 };
        this.players.set(ps.id, v);
      }
      if (!v.label && ps.id !== this.me && look.name) { v.label = this.nameLabel(look.name, ps.c); this.dyn.add(v.label); }
      if (!this.smooth || hypot(ps.x - v.x, ps.z - v.z) > 3) { v.x = ps.x; v.z = ps.z; }
      v.s = ps;
    }
    for (const [pid, v] of this.players) if (!seenP.has(pid)) { benchWork('p' + pid, false); if (v.dustI !== undefined) this.benchDust.set(v.dustI, 0, 0, 0, false); this.dyn.remove(v.g, v.ring); if (v.label) this.dyn.remove(v.label); disposeFarmer(v.rig); if (v.flame) { this.dyn.remove(v.flame.fx.g, v.flame.gun); loopSfx('flame' + pid, 'weapons.chiliLoop', false); } barGroup.remove(v.bar); if (v.cbar) barGroup.remove(v.cbar); if (v.hbar) barGroup.remove(v.hbar); this.players.delete(pid); }
    // fields
    const slots = this.slots;
    const seenF = new Set<number>();
    for (const f of s.fi) {
      seenF.add(f[0]);
      let v = this.fields.get(f[0]);
      if (v && (v.type !== f[1] || (!v.alive && f[3]))) { this.removeField(f[0], v); v = undefined; } // overbuilt
      if (!v) v = this.makeField(f[0], FRUITS[f[1]], slots[f[0]]);
      if (v.bld) { // building: no wilting, broken/working come as flags
        v.alive = !!f[3]; v.flags = f[11] ?? 0; v.stock = f[12] ?? '';
        if (v.rarity !== f[5]) { v.rarity = f[5]; v.g.scale.setScalar(1 + Math.min(f[5], 6) * .03); }
        v.prog = f[6]; v.rate = f[10] ?? 0; v.edge = f[7]; v.ep = f[8]; v.tilled = !!f[9];
        setBar(v.bar, f[2]); v.bar.visible = v.alive && f[2] < 1; (v.bar.userData.fg.material as THREE.MeshBasicMaterial).color.set(f[11] & 1 ? BAR_RED : dmgCol(f[2]));
        v.shake = f[4]; continue;
      }
      if (v.alive && !f[3]) this.killField(v);
      v.alive = !!f[3];
      // 0 HP: the plant wilts (brown, squashed, no fruit) until it is raked back above 0 HP, then it grows back fresh
      if (v.alive && f[2] <= 0 && !v.wilt) { this.killField(v); v.wilt = true; }
      else if (v.wilt && f[2] > 0) { this.removeField(f[0], v); v = this.makeField(f[0], FRUITS[f[1]], slots[f[0]]); }
      if (v.rarity !== f[5]) { v.rarity = f[5]; (v.rim.material as THREE.MeshBasicMaterial).color.set(RARITY_COL[f[5]] ?? RARITY_COL[0]); v.plant.scale.setScalar(1 + f[5] * .08); }
      v.prog = f[6]; v.rate = f[10] ?? 0; v.edge = f[7]; v.ep = f[8]; v.tilled = !!f[9]; v.cy = f[13] ?? 0;
      setBar(v.bar, f[2]); v.bar.visible = v.alive && f[2] < 1; (v.bar.userData.fg.material as THREE.MeshBasicMaterial).color.set(dmgCol(f[2]));
      v.shake = f[4]; v.plant.scale.y = (v.alive && !v.wilt ? 1 + v.rarity * .08 : .55) * (v.ftype === 'nut' ? 1 : 1 + f[4] * .4); // a tree only sways
      v.myc = f[14] ?? 0; this.myc.setField(f[0], v.x, v.z, v.alive ? v.myc : 0, this.cfg.mycel?.max ?? 5); // 26.11.2026 Myzellen: purple-yellow shimmer
    }
    for (const [slot, v] of this.fields) if (!seenF.has(slot)) { this.myc.dropField(slot); if (v.alive) this.removeField(slot, v); else this.vanishField(slot, v); }
    const fk = s.fi.map(f => f[0]).sort((a, b) => a - b).join(',') + (s.ch !== undefined) + (s.bn ?? -1); if (fk !== this.fieldKey) {
      this.fieldKey = fk; syncTorches([], hexR(this.cfg)); // no torches at the beds any more
      // wet earth around and between the fields (and the chest), meadow everywhere else
      const H = hexR(this.cfg), es = s.fi.map(f => this.slots[f[0]]).filter(Boolean).map(sl => ({ x: sl.x, z: sl.z, r: H * 1.3 }));
      if (s.ch !== undefined) es.push({ x: 0, z: 0, r: H * 1.3 });
      const bs = this.slots[s.bn ?? -1]; if (bs) es.push({ x: bs.x, z: bs.z, r: H * 1.3 }); // Werkbank: on earth like the chest
      setEarthSpots(es);
    }
    // cabbage poison pools
    this.sync(this.pools, s.pu || [], id, p => p[0], (p) => {
      const m = new THREE.Mesh(GEO.circle, p[5] ? addMat(0xff5a10, .3) : new THREE.MeshBasicMaterial({ color: 0x3f9a22, transparent: true, opacity: .3, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.scale.setScalar(p[3]); return m;
    }, (v, p) => {
      v.tx = p[1]; v.ty = .04; v.tz = p[2];
      if (p[5]) { // Kimchi: burning pool, flickering, embers and glowing ground
        ((v.m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (.22 + .08 * Math.sin(performance.now() / 60 + p[0])) * Math.min(1, p[4] * 3);
        if (Math.random() < .6) { const a = rand(0, 7), r = Math.sqrt(Math.random()) * p[3]; PART.spawn(V(p[1] + Math.cos(a) * r, .05, p[2] + Math.sin(a) * r), V(rand(-.1, .1), rand(.6, 1.4), rand(-.1, .1)), Math.random() < .5 ? 0xff6a18 : 0xffc040, rand(.12, .26), rand(.3, .6), { a: .9, s1: .1 }); }
        if (Math.random() < .15) { const a = rand(0, 7), r = Math.sqrt(Math.random()) * p[3]; this.heat.add(p[1] + Math.cos(a) * r, p[2] + Math.sin(a) * r, .25); }
        return;
      }
      ((v.m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = .38 * Math.min(1, p[4] * 3);
      if (Math.random() < .5) { const a = rand(0, 7), r = Math.sqrt(Math.random()) * p[3]; PART.spawn(V(p[1] + Math.cos(a) * r, .05, p[2] + Math.sin(a) * r), V(0, rand(.3, .7), 0), 0x7dff4a, rand(.08, .16), rand(.4, .8), { a: .7 }); }
    });
    // enemies
    for (const e of s.en) {
      let v = this.enemies.get(e[0]);
      if (!v) {
        const type = ENEMIES[e[1]], b = buildEnemy(type, !!(e[7] & EF.boss), e[0]); this.dyn.add(b.g);
        // 23.11.2026: every animal gets a clear dark outline; elites only bigger (no glow) with a bigger health bar
        const elite = !!(e[7] & EF.elite), boss = !!(e[7] & EF.boss);
        // 25.11.2026: the outline is part of the animal material (no second hull mesh), elites a thinner line
        if (!boss) setRim(b.P.a, INK, elite ? .56 : .5);
        if (elite) b.g.scale.setScalar(this.cfg.enemies.elite.scale); void ELITE_COL;
        if (e[7] & EF.boss) { const B = this.cfg.enemies.boss, bk = this.bossKind(type), F = bk === 'frost' ? B.frost : bk === 'earth' ? B.earth : undefined; b.g.scale.setScalar(F?.scale ?? B.scale); setRim(b.P.a, bk === 'frost' ? 0x1d4f9a : bk === 'earth' ? 0x4a2608 : 0x8a4cff, .42); } // boss: huge; outline violet, 29.11.2026 deep blue (frost) / dark brown (earth)
        v = { g: b.g, P: b.P, type, elite, key: b.P.a.key, st: new AnimState(), s: e, x: e[2], z: e[3], squash: 0, carry: '' };
        v.g.position.set(e[2], 0, e[3]); v.g.rotation.y = e[4]; this.enemies.set(e[0], v);
      }
      if (!this.smooth) { v.x = e[2]; v.z = e[3]; }
      v.s = e; (v as any).f = id;
      if (v.carry !== e[8]) this.setCarry(v, e[8]);
    }
    let died: Set<number> | undefined;
    for (const ev of s.ev) if (ev.k === 'die') (died ??= new Set()).add(ev.e);
    for (const [eid, v] of this.enemies) if ((v as any).f !== id) {
      if (v.s[7] & EF.leave) burst(V(v.x, .3, v.z), 0xcfe8b0, 12, 1.4, .08, .35); // wave over: it vanishes in a little puff
      if (v.ind) this.dyn.remove(v.ind); this.enemies.delete(eid);
      if (died?.has(eid) && this.corpses.length < 8) { // 25.11.2026: at most 8 (was 24), the rest vanishes in the puff // killed: plays its death animation, then sinks into the ground
        v.P.stars.visible = false; if (v.P.shield) v.P.shield.visible = false; v.P.carry.clear();
        for (const m of v.P.mats) { m.emissive.setRGB(0, 0, 0); m.opacity = 1; } if (v.P.spines) v.P.spines.emissiveIntensity = 0;
        this.corpses.push({ v, t: 0 });
        const sc = v.g.scale.x, spore = FUNGUS_SPORE[v.key]; if (spore) burst(V(v.x, .35 * sc, v.z), spore, 9, 1.1 * sc, .11 * sc, .7); // Pilzwesen: collapses in a puff of spores in its colour
      } else { if (died?.has(eid)) burst(V(v.x, .3, v.z), FUNGUS_SPORE[v.key] ?? 0xcfe8b0, 10, 1.4, .08, .35); this.dyn.remove(v.g); }
    }
    // fruit
    for (const f of s.fr) {
      let v = this.fruits.get(f[0]);
      if (!v) {
        const type = FRUITS[f[1]], stacked = f[6] === 1;
        let g: THREE.Group;
        if (stacked && f[7] !== undefined) g = juiceBottle(f[7]); // Saftpresse bottle standing in the row
        else if (stacked) { g = new THREE.Group(); const e = new THREE.Mesh(GEO.sph, EGG_STACK); e.scale.set(.047, .06, .047); e.castShadow = true; e.rotation.z = rand(-.08, .08); g.add(e); } // one upright egg of the pyramid
        else g = fruitMesh(type, (this.cfg.fruit.tierScale[f[2]] || 1) * (type === 'flour' ? 2.3 : 1)); // 24.11.2026 flour sacks much bigger
        g.traverse(o => (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).castShadow = true));
        this.dyn.add(g); v = { g, tier: f[2], type, x: f[3], y: f[4], z: f[5], tx: f[3], ty: f[4], tz: f[5], seen: id, st: stacked }; this.fruits.set(f[0], v);
      }
      v.tx = f[3]; v.ty = f[4]; v.tz = f[5]; v.seen = id; if (!this.smooth) { v.x = v.tx; v.y = v.ty; v.z = v.tz; }
    }
    for (const [fid, v] of this.fruits) if (v.seen !== id) { this.dyn.remove(v.g); this.fruits.delete(fid); }
    // boss berry bombs: big blueberry in flight / falling, glowing violet-blue circle on the ground until it explodes
    this.sync(this.bbombs, s.bb || [], id, b => b[0], (b) => {
      if (b[6] === 2) return frostClump(b[7]); // 29.11.2026 frost boss: falling ice clump + growing shadow
      const g = new THREE.Group(); const berry = fruitMesh('blue', b[6] ? 3.4 : 2.4); g.add(berry);
      const ring = new THREE.Mesh(GEO.circle, new THREE.MeshBasicMaterial({ color: 0x7a5cff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(b[7]); g.add(ring); g.userData = { berry, ring }; return g;
    }, (v, b) => {
      v.tx = b[1]; v.ty = 0; v.tz = b[3];
      if (v.m.userData.frost) { animFrostClump(v.m, b[2], b[5], this.dtLast); return; }
      const { berry, ring } = v.m.userData;
      berry.position.y = b[2]; ring.position.y = .06;
      const warn = b[4] || b[6] ? b[5] : 0; (ring.material as THREE.MeshBasicMaterial).opacity = warn ? .15 + .35 * warn * (.6 + .4 * Math.sin(performance.now() / 40)) : 0;
    });
    // projectiles / bombs / mines
    this.sync(this.projs, s.pj, id, p => p[0], p => projObj(p[1]), (v, p) => { v.kind = p[1]; v.tx = p[2]; v.ty = p[3]; v.tz = p[4]; v.m.rotation.y = p[5]; if (p[1] === 0 || p[1] === 4) { const w = p[6] || 1; v.m.scale.set(w, w, 1); }
      if (p[1] === 13) { v.m.scale.setScalar(p[6] || 1); v.m.rotation.x += this.dtLast * 14; return; } // pea: rolls forward through the air
      if (p[1] >= 2 && p[1] < 13) animProj(p[1], v.m, v.x, v.y, v.z, p[5], p[6], this.dtLast); });
    this.minePool.sync(s.bo.filter(b => b[9]), this.smooth); // contact mines lying around: instanced pool (minepool.ts)
    this.sync(this.bombs, s.bo.filter(b => !b[9]), id, b => b[0], (b) => b[6] === EGG_BK ? rawEgg() : b[6] ? bombMesh(b[6], b[8]) : fruitMesh('cab', b[4] ? .6 : 1, false, !b[9]), (v, b) => {
      v.tx = b[1]; v.ty = b[2]; v.tz = b[3];
      if (b[6] === EGG_BK) { v.m.rotation.x += .32; v.m.rotation.y = Math.atan2(v.tx - v.x, v.tz - v.z); if (Math.random() < .3) PART.spawn(V(v.x, v.y, v.z), V(0, .1, 0), 0xfff4d8, .03, .18, { a: .6 }); return; } // raw egg tumbling end over end
      if (b[6]) { animBomb(v.m, b[6], !!b[5], b[7]); return; }
      v.m.rotation.x += .13;
      if (b[5]) v.m.scale.setScalar((b[4] ? .6 : 1) * (1 + Math.sin(performance.now() / 33) * .12));
    });
    // missed cranberries lying on the ground: swell and pulse faster until they pop
    this.sync(this.mines, s.mi, id, m => m[0], m => mineObj(!!m[5]),
      (v, m) => { const k = m[3] || 0, mat = (v.m as THREE.Mesh).material as THREE.MeshStandardMaterial; v.tx = m[1]; v.ty = .06 + (m[4] || 0); v.tz = m[2];
        if (m[5] && Math.random() < .2) PART.spawn(V(v.x, .12, v.z), V(rand(-.1, .1), .7, rand(-.1, .1)), 0xff8a20, .08, .3, { a: .9 }); v.m.scale.setScalar(.065 * (1 + k * .5) * (1 + Math.sin(performance.now() / (160 - k * 110) + m[0]) * (.08 + k * .14))); mat.emissiveIntensity = 1.2 + k * k * 2.6; });
    // Shockgun berries lying on the ground
    this.sync(this.snodes, s.sn || [], id, n => n[0], () => nodeMesh(), (v, n) => { v.tx = n[1]; v.ty = .08; v.tz = n[2]; animNode(v.m, n[1], n[2], n[3]); });
    this.bfx.sync(s, id); // 29.11.2026 boss arrows, frozen ground, earth rifts
    for (const e of s.ev) this.event(e);
  }
  /** 25.11.2026 Werkbank on slot s.bn (earth hex like the chest, sign + bar facing the camera at +z); the idea being researched
   *  hangs on it (icon from the techtree node), the bar shows its progress, ready = glows and swings */
  private applyBench(s: Snap) {
    const sl = this.slots[s.bn ?? -1];
    if (this.bench && (!sl || this.bench.slot !== s.bn)) { this.dyn.remove(this.bench.g); this.bench = null; }
    if (!sl) return;
    if (!this.bench) {
      const g = new THREE.Group(); g.position.set(sl.x, 0, sl.z); g.add(buildBed(hexR(this.cfg), []));
      const wb = createWorkbench({ xpColor: XP_GOLD, tank: !!this.cfg.research?.tank }); g.add(wb.group); this.dyn.add(g);
      this.bench = { g, wb, slot: s.bn!, x: sl.x, z: sl.z };
    }
    const wb = this.bench.wb, rs = s.rs, cur = rs?.[0] ?? -1, node = cur >= 0 ? rNodes(this.cfg)[cur] : undefined; // 26.11.2026 index into the expanded node list (upgrade chains)
    if (!node) { wb.setIdea(null); wb.setProgress(0); wb.setReady(false); return; }
    const ref = node.ref ?? '', N = this.cfg.names;
    // 26.11.2026 Einzelbäume: buildings like fields, an upgrade shows its weapon (+ the upgrade's name)
    const fu = fieldUpOf(node); // 26.11.2026 Feld-Upgrade: the field's art + name
    if (fu) { wb.setIdea({ svg: fieldArt(fu), color: FRUIT_COL[fu as FruitType] ?? '#ffd21f', label: `${N.fields?.[fu as FruitType] ?? fu} · ${N.upgrades?.fld ?? ''} ${node.lv ?? ''}` }); const r0 = !!rs![1]; wb.setReady(r0); wb.setProgress(r0 ? 1 : s.rp?.[cur] ?? 0); return; }
    const place = node.kind === 'field' || node.kind === 'building', wpn = node.kind === 'upgrade' ? ref.slice(0, ref.indexOf('_')) : ref;
    const label = node.kind === 'speed' ? 'Forschungstempo' : place ? N.fields?.[ref as FruitType] ?? N.plants?.[ref as FruitType] ?? ref
      : node.kind === 'upgrade' ? `${N.skills?.[wpn as Weapon] ?? wpn} · ${N.upgrades?.[ref] ?? N.upgrades?.[ref.slice(ref.indexOf('_') + 1)] ?? ''} ${node.lv ?? ''}` : N.skills?.[ref as Weapon] ?? ref;
    const color = place ? FRUIT_COL[ref as FruitType] : node.kind === 'weapon' || node.kind === 'upgrade' ? FRUIT_COL[(wpn === 'wshot' ? 'wheat' : wpn === 'wall' ? 'cab' : wpn === 'sack' ? 'flour' : wpn) as FruitType] : undefined;
    wb.setIdea(node.kind === 'speed' ? { glyph: '\u23E9', color: '#ffd21f', label } : { svg: place ? fieldArt(ref) : skillIcon(wpn), color: color ?? '#ffd21f', label });
    const ready = !!rs![1]; wb.setReady(ready); wb.setProgress(ready ? 1 : s.rp?.[cur] ?? 0);
  }
  /** 25.11.2026 Steinkohle posts: synced into the instanced pool only when something changed (cheap signature) */
  private applyWalls(s: Snap) {
    const wl = s.wl ?? []; let sig = wl.length;
    for (const w of wl) sig = (sig * 31 + w[0] * 7 + Math.round(w[3] * 10) * 13 + Math.round(w[1] * 50) * 3 + Math.round(w[2] * 50)) | 0;
    if (sig === this.wallSig && this.wallInit) return;
    this.wallSig = sig; const L = this.wallList; L.length = wl.length;
    for (let i = 0; i < wl.length; i++) { const w = wl[i]; L[i] = { id: w[0], x: w[1], z: w[2], hp: w[3], maxHp: w[4] }; }
    this.wallPool.sync(L, this.cfg.skills.wall?.linkDist ?? 1, !this.wallInit); this.wallInit = true;
  }
  /** 26.11.2026 Mehlsäcke: stacks into the pool when something changed; preview where the local player would put the next stack */
  private applySacks(s: Snap) {
    const sk = s.sk ?? [], len = hexR(this.cfg); let sig = sk.length;
    for (const k of sk) sig = (sig * 31 + k[0] * 7 + Math.round(k[4]) * 13) | 0;
    if (sig !== this.sackSig || !this.sackInit) {
      this.sackSig = sig; const L = this.sackList; L.length = sk.length;
      for (let i = 0; i < sk.length; i++) { const k = sk[i]; L[i] = { id: k[0], x: k[1], z: k[2], ang: k[3], hp: k[4], maxHp: k[5] }; }
      this.sackPool.sync(L, len, !this.sackInit); this.sackInit = true;
    }
    const me = s.pl.find(q => q.id === this.me), pr = s.me[this.me], si = SKILLS.indexOf('sack');
    let at: { x: number; z: number; ang: number; ok: boolean } | null = null;
    if (me && me.al && me.aw !== undefined && WEAPONS[me.aw] === 'sack' && s.ph === 'play' && (s.sk?.length ?? 0) < (this.cfg.skills.sack?.max ?? 200)) {
      const built = new Set<number>(); for (const f of s.fi) built.add(f[0]);
      this.slots.forEach((sl, i) => { if (sl.chest || sl.bench) built.add(i); });
      const taken = new Set(sk.map(k => `${Math.round(k[1] * 100)}|${Math.round(k[2] * 100)}`));
      const e = sackSpot(this.cfg, this.slots, i => built.has(i), taken, me.x, me.z, Math.sin(me.f), Math.cos(me.f));
      // the midpoint in the snapshot is rounded to cm, the key of a fresh edge too: an edge that already has sacks is never offered
      if (e && !sk.some(k => hypot(k[1] - e.mx, k[2] - e.mz) < .05)) at = { x: e.mx, z: e.mz, ang: e.ang, ok: !pr || (pr.am?.[si] ?? 0) >= (pr.co?.[si] ?? 0) };
    }
    this.sackPool.ghost(at, len);
  }
  private sync<T>(map: Map<number, JView>, arr: T[], id: number, key: (t: T) => number, make: (t: T) => THREE.Object3D, upd: (v: JView, t: T) => void) {
    for (const t of arr) {
      let v = map.get(key(t));
      if (!v) { const m = make(t); this.dyn.add(m); v = { m, kind: 0, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, seen: id }; upd(v, t); v.x = v.tx; v.y = v.ty; v.z = v.tz; map.set(key(t), v); }
      upd(v, t); v.seen = id; if (!this.smooth) { v.x = v.tx; v.y = v.ty; v.z = v.tz; }
    }
    for (const [k, v] of map) if (v.seen !== id) { this.dyn.remove(v.m); map.delete(k); }
  }
  private makeField(slot: number, type: FruitType, p: { x: number; z: number }) {
    const H = hexR(this.cfg);
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); this.dyn.add(g);
    if (isBuilding(type)) { // building: own model on a little pad, no bed / plants
      const bld = buildBuilding(type, H); bld.g.rotation.y = 0; g.add(bld.g);
      const plant = new THREE.Group(); g.add(plant);
      const rim = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: RARITY_COL[0] })); rim.visible = false;
      const v: FieldView = { shadow: new Freezer(g), bedMat: M(0x000000), g, plant, fruits: [], mats: { leaf: M(0x4a3a24), head: M(0x4a3a24) }, rim, bar: makeBar(1.1, .09, 0x6fcf4a), alive: true, type: FRUITS.indexOf(type), rarity: 0, prog: 0, pulse: [], edge: 0, ep: 0, pos: -1, tilled: false, x: p.x, z: p.z, shake: 0, glow: 0, hit: 0, comb: 0, combs: [0, 0, 0, 0, 0, 0], bmats: [], bglow: [0, 0, 0, 0, 0, 0], ftype: type, lavaT: 9, lv: 0, rate: 0, bld, flags: 0, stock: '', sndT: rand(0, 1) };
      v.bar.position.set(p.x, 2.2, p.z);
      this.fields.set(slot, v);
      burst(V(p.x, .4, p.z), 0xe8c88a, 30, 2.5, .2, .8);
      return v;
    }
    // flat bed, flush with the ground: walkable, no collider
    // soft bed: hexagon only hinted (rounded, ragged outline) and fading out into the surrounding ground
    // earth: chili = soft lava rock bed; every other bed = overlapping raked-earth decals + wet earth around the plants
    let bedMat: THREE.MeshStandardMaterial;
    if (type === 'chili') {
      const bm = lavaBedMaterial(); bm.vertexColors = true; bm.transparent = true; bm.depthWrite = false; bedMat = bm;
      const bed = new THREE.Mesh(softBedGeo(H, rand(0, 99)), bm); bed.position.y = .015; bed.renderOrder = -1; // decals sit above at .03+
      bed.receiveShadow = true; g.add(bed);
    } else {
      const spots: [number, number][] = type === 'nut' ? [[0, 0]] : [0, 1, 2, 3, 4, 5].map(k => triPlant(0, 0, H, k));
      const bed = buildBed(H, spots); g.add(bed); bedMat = (bed.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    }
    // rim kept only as data holder for the rarity colour (no visible UI line any more)
    const rim = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: RARITY_COL[0] })); rim.visible = false;
    const mats = { leaf: M(type === 'pea' ? 0x2f7428 : type === 'blue' ? 0x264a2c : type === 'black' ? 0x1f3a32 : type === 'asp' ? 0x6aa83c : type === 'cran' ? 0x3f8a2a : type === 'lemon' ? 0x3d6a2a : type === 'chili' ? 0x2c6328 : type === 'nut' ? 0x3f6a2c : 0x4f8a35), head: M(type === 'pea' ? 0x5aa840 : type === 'blue' ? 0x3f8a3a : type === 'black' ? 0x3c3a2c : type === 'lemon' ? 0x5a4026 : type === 'chili' ? 0x3f7a2a : type === 'nut' ? 0x4a3220 : 0x9ad870) };
    const plant = new THREE.Group(); g.add(plant); const fruits: THREE.Mesh[] = [];
    if (type === 'nut') { // one broadleaf tree from the nature pack in the middle (loaded async), nuts hanging in its crown
      const tree = new THREE.Group(); tree.rotation.y = rand(0, 7); plant.add(tree);
      const ch = this.cfg.enemies.squirrel?.crownHeight ?? 2.4;
      for (let i = 0; i < 16; i++) { const a = rand(0, 7), y = ch + rand(-.45, .45), r = rand(.75, 1.05) - Math.abs(y - ch) * .3; fruits.push(part(tree, GEO.sph, BUSH_MAT.nut, .06, .055, .06, Math.cos(a) * r, y, Math.sin(a) * r, false)); }
      const name = Math.random() < .5 ? 'CommonTree_1' : 'CommonTree_5';
      loadNature().then(() => { const m = natureMesh(name, NUT_TREE_SCALE * (ch / 2.4), new THREE.Color().setHSL(rand(.25, .32), .5, .3)); if (m) tree.add(m); }).catch(() => {});
    }
    else for (let k = 0; k < 6; k++) { // one low plant per triangle of the hex (the rake works per triangle)
      const b = buildPlant(type, mats), [px, pz] = triPlant(0, 0, H, k);
      b.g.position.set(px, 0, pz); b.g.scale.set(.56, .5, .56); b.g.userData.sy = .5; b.g.userData.sx = .56; b.g.userData.fr = b.fruits; b.g.rotation.y = rand(0, 7);
      plant.add(b.g); fruits.push(...b.fruits);
    }
    // own fruit material per plant, so the berries of a raked plant can light up on their own
    const bmats = plant.children.map(c => {
      const m = BUSH_MAT[type].clone(); if (type !== 'lemon') m.emissive.set(FRUIT_HEX[type]); m.emissiveIntensity = 0;
      c.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh && me.material === BUSH_MAT[type]) me.material = m; });
      return m;
    });
    const pulse: THREE.Sprite[] = [];
    // (no wandering markers on the field edge any more: they only irritated, 17.11.2026)
    let lava: THREE.Mesh | undefined;
    if (type === 'chili') { // the bed glows like lava at every harvest, as if it was breathing
      lava = new THREE.Mesh(softBedGeo(H * .92, rand(0, 99)), new THREE.MeshBasicMaterial({ map: lavaTex, vertexColors: true, color: 0xff5a10, transparent: true, opacity: .05, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      lava.position.y = .03; lava.rotation.y = rand(0, 7); lava.renderOrder = 2; g.add(lava);
    }
    for (const m of fruits) m.userData.mat0 = m.material; // ripe material (unripe: green, see animCrop)
    // 30.11.2026 one mesh per material and clump instead of ~50 single parts (plantmerge.ts): fruits become anchors
    if (type !== 'nut') { const swap = new Map<THREE.Object3D, THREE.Mesh>();
      for (const c of plant.children) { const fr = (c.userData.fr || []) as THREE.Mesh[], { anchors, merged } = mergeClump(c, fr); fr.forEach((m, i) => swap.set(m, anchors[i])); c.userData.fr = anchors; c.userData.mc = merged; }
      for (let i = 0; i < fruits.length; i++) fruits[i] = swap.get(fruits[i]) ?? fruits[i]; }
    const shadow = type !== 'nut' ? new Freezer(plant) : undefined; // the plant group shakes as a whole when animals hit the field
    const v: FieldView = { order: plantOrder(slot), leafC: mats.leaf.color.clone(), headC: mats.head.color.clone(), bedMat, g, plant, fruits, mats, rim, bar: makeBar(1.1, .09, 0x6fcf4a), alive: true, type: FRUITS.indexOf(type), rarity: 0, prog: 0, pulse, edge: 0, ep: 0, pos: -1, tilled: false, x: p.x, z: p.z, shake: 0, glow: 0, hit: 0, comb: 0, combs: [0, 0, 0, 0, 0, 0], bmats, bglow: [0, 0, 0, 0, 0, 0], ftype: type, lava, lavaT: 9, lv: 0, rate: 0, shadow };
    v.bar.position.set(p.x, 1.1, p.z);
    this.fields.set(slot, v);
    burst(V(p.x, .4, p.z), 0x8fe36a, 30, 2.5, .2, .8);
    return v;
  }
  /** rim = loading bar: an energy pulse runs clockwise, one edge per harvest; tilled fields glow and wiggle */
  private animField(v: FieldView, dt: number) {
    const H = hexR(this.cfg) * .935, now = performance.now() / 1000;
    if (v.bld) {
      const broken = !!((v.flags ?? 0) & 1), working = v.ftype === 'compost' ? this.compBusy(v) : !!((v.flags ?? 0) & 2) && v.tilled; // 23.11.2026: buildings only move while someone works there
      v.bld.anim(dt, now, working, broken, v.x, v.z);
      v.g.rotation.z = Math.sin(now * 50) * v.shake * .05;
      v.shadow?.update(dt);
      // work sound now and then while the building runs (only near the player, see buildingSound)
      v.sndT = (v.sndT ?? 0) - dt; if (working && v.sndT <= 0) { v.sndT = BUILD_SND_EVERY[v.ftype as BuildingType] ?? 1.5; buildingSound(v.ftype as BuildingType, 'work', v.x, v.z); }
      return;
    }
    const target = v.edge + v.ep; // 0..6 around the rim
    if (v.pos < 0 || !this.smooth) v.pos = target;
    else { let d = target - v.pos; if (d < -3) d += 6; if (d > 3) d -= 6; v.pos += d * Math.min(1, dt * 10); if (v.pos >= 6) v.pos -= 6; if (v.pos < 0) v.pos += 6; }
    v.glow = lerp(v.glow, v.tilled ? 1 : 0, Math.min(1, dt * 6));
    const at = (pp: number) => { pp = ((pp % 6) + 6) % 6; const k = Math.floor(pp), t = pp - k; const a0 = cornerAngle(k), a1 = cornerAngle(k + 1);
      return [v.x + lerp(Math.cos(a0), Math.cos(a1), t) * H, v.z + lerp(Math.sin(a0), Math.sin(a1), t) * H]; };
    v.pulse.forEach((s, i) => {
      s.visible = v.alive; if (!v.alive) return;
      const [x, z] = at(v.pos - i * .05); s.position.set(x, .12, z);
      const head = 1 - i / v.pulse.length, sz = .3 * head;
      s.scale.set(sz, sz, 1); (s.material as THREE.SpriteMaterial).opacity = .35 * head;
    });
    // raked plants: their fruit lights up with the strength of the stroke there, then fades
    const oneB = v.bmats.length === 1, base = v.ftype === 'lemon' ? BUSH_MAT.lemon.emissiveIntensity : 0;
    for (let k = 0; k < 6; k++) v.bglow[k] = Math.max(0, v.bglow[k] - dt * 1.6);
    v.bmats.forEach((m, i) => { const gl = oneB ? Math.max(...v.bglow) : v.bglow[i]; m.emissiveIntensity = base + gl * gl * .55; });
    if (v.lava) { // lava breath: swells up quickly after a harvest, then sinks back slowly
      v.lavaT += dt; const t = v.lavaT, want = !v.alive ? 0 : t < .25 ? Math.sin(t / .25 * Math.PI / 2) : Math.exp(-(t - .25) * 2.2);
      v.lv = lerp(v.lv, want, Math.min(1, dt * 5));
      const m = v.lava.material as THREE.MeshBasicMaterial; m.opacity = v.alive ? .05 + v.lv * .5 : 0;
      m.color.setRGB(1, .16 + v.lv * .22, .02);
      v.bedMat.emissiveIntensity = v.alive ? .15 + v.lv * 2.2 : 0;
      if (v.alive && Math.random() < dt * v.lv * 10) { const a = rand(0, 7), r = Math.sqrt(Math.random()) * hexR(this.cfg) * .8; PART.spawn(V(v.x + Math.cos(a) * r, .05, v.z + Math.sin(a) * r), V(rand(-.1, .1), rand(.4, .9), rand(-.1, .1)), Math.random() < .5 ? 0xff6a10 : 0xffb030, rand(.05, .1), rand(.6, 1.1)); }
    }
    // shake on hits/harvest, gentle wiggle while tilled
    v.plant.rotation.z = Math.sin(now * 50) * v.shake * .25 + Math.sin(now * 11) * .06 * v.glow;
    v.plant.rotation.x = Math.sin(now * 9 + 1) * .04 * v.glow;
    // combed through: every clump is yanked and rattles out with a decaying wobble
    v.comb = Math.max(0, v.comb - dt * 2.2);
    for (let k = 0; k < 6; k++) v.combs[k] = Math.max(0, v.combs[k] - dt * 2.2);
    const one = v.plant.children.length === 1; // nut tree: one tree for all 6 triangles
    v.plant.children.forEach((c, i) => {
      const cv = Math.max(v.comb, one ? Math.max(...v.combs) : v.combs[i] || 0), cb = cv * cv;
      c.rotation.x = Math.sin(now * 31 + i * 2.1) * .28 * cb;
      c.rotation.z = Math.cos(now * 27 + i * 1.3) * .28 * cb;
      c.scale.y = (c.userData.sy ?? 1) * (c.userData.gy ?? 1) * (1 - (one ? .05 : .18) * cb + Math.sin(now * 38 + i) * .08 * cb);
    });
    if (!one) { this.animCrop(v, dt); for (const c of v.plant.children) if (c.userData.mc && syncClump(c.userData.mc)) v.shadow?.touch(); }
    v.shadow?.update(dt);
  }
  /** crop cycle look (23.11.2026, Basti: clear states, no soft fading, every change snaps):
   *  ripe / being harvested: full plants, big coloured fruit (wheat golden); fruit shaken off by the rake grows back right away.
   *  harvest over: at once dried up: bushes brown with brown berries, wheat/asparagus wilted and bent over, cabbage withers,
   *  shrinks and blows away as dust. Then young: small green plants with small green fruit. Ripe: snaps to big and coloured. */
  private night = 0;
  private chest: THREE.Group | null = null; private chestFn: ((dt: number, n: number, atk?: boolean, kick?: number) => void) | null = null; private chestN = 0;
  private animCrop(v: FieldView, dt: number) {
    if (v.ftype !== 'wheat') { this.animCropSnap(v, dt); return; } // 24.11.2026: wheat keeps its look, every other plant snaps between 3 sizes
    const h = v.cy ?? 0, t: FruitType = v.ftype as FruitType;
    const cut = t === 'wheat' || t === 'asp', head = t === 'cab';
    const ripe = h < 1, r = ripe ? 0 : h - 1, dead = !ripe && r < CROP_DEAD, st = !v.alive ? 0 : ripe ? 0 : dead ? 1 : 2;
    if (v.cst !== st) { // state change: snap
      if (st === 1 && head) v.dust = .0001; // cabbage: wither, shrink, blow away
      if (st !== 1) { v.dust = 0; for (const m of [v.mats.leaf, v.mats.head]) { m.transparent = false; m.opacity = 1; } }
      v.cst = st;
      const lc = st === 1 ? DRY_COL : st === 0 && t === 'wheat' ? WHEAT_GOLD : v.leafC!;
      v.mats.leaf.color.copy(lc); v.mats.head.color.copy(st === 1 ? DRY_HEAD : v.headC!);
    }
    // cabbage dust: the heads shrink and fade while dust drifts off with the wind
    let dk = 1;
    if (v.dust && v.dust < 1) {
      v.dust = Math.min(1, v.dust + dt / .9); dk = 1 - v.dust;
      for (const m of [v.mats.leaf, v.mats.head]) { m.transparent = true; m.opacity = Math.max(0, dk * 1.4 - .2); }
      if (Math.random() < dt * 60 * dk) { const a = rand(0, 7), rr = Math.sqrt(Math.random()) * hexR(this.cfg) * .7; PART.spawn(V(v.x + Math.cos(a) * rr, rand(.1, .35), v.z + Math.sin(a) * rr), V(rand(.6, 1.3), rand(.15, .5), rand(.2, .7)), Math.random() < .5 ? 0x8a7650 : 0x6e5c3a, rand(.08, .16), rand(.9, 1.6), { s1: 2.2, a: .55 }); }
    } else if (v.dust && v.dust >= 1) dk = 0;
    v.plant.children.forEach((c, i) => {
      const fr = (c.userData.fr || []) as THREE.Mesh[];
      let gy = 1, gx = 1, fs = 1, show = true, mat: 'ripe' | 'green' | 'dead' = 'ripe';
      c.visible = true;
      // harvest countdown (bushes + wheat): the 6 clumps dry up one after another while the harvest time runs (23.11.2026)
      const k = v.order!.indexOf(i), gone = st === 0 && !head && t !== 'asp' && v.alive && Math.floor(h * 6 + 1e-6) > k; // 24.11.2026: one plant per rake stroke, in the sim's plantOrder
      this.dryClump(v, c, gone);
      if (gone) {
        mat = 'dead';
        if (cut) { gy = .8; if (c.userData.bx === undefined) { const a = rand(0, 7), b = rand(.75, 1.05); c.userData.bx = Math.cos(a) * b; c.userData.bz = Math.sin(a) * b; } c.rotation.x += c.userData.bx; c.rotation.z += c.userData.bz; }
        else fs = .9;
      } else if (st === 1) {
        mat = 'dead';
        if (cut) { gy = .8; if (c.userData.bx === undefined) { const a = rand(0, 7), b = rand(.75, 1.05); c.userData.bx = Math.cos(a) * b; c.userData.bz = Math.sin(a) * b; } c.rotation.x += c.userData.bx; c.rotation.z += c.userData.bz; }
        else if (head) { gy = gx = .2 + .8 * dk; c.visible = dk > 0; }
        else fs = .9;
      } else if (st === 2) {
        mat = 'green';
        if (cut) { gy = .45; gx = .8; } else if (head) { gy = gx = .5; } else fs = .5;
      }
      c.userData.gy = gy; c.scale.x = c.scale.z = (c.userData.sx ?? .56) * gx;
      for (const m of fr) {
        m.visible = show && v.alive;
        const mm = mat === 'dead' ? DEAD_FRUIT : mat === 'green' ? UNRIPE[t] ?? UNRIPE.blue : m.userData.mat0; if (m.material !== mm) m.material = mm;
        if (!m.userData.s0) m.userData.s0 = m.scale.clone();
        // shaken off by a rake stroke during the harvest: grows back right away (0 -> full in .6 s)
        let g = 1; if (m.userData.rg !== undefined) { m.userData.rg += dt / .6; g = Math.min(1, m.userData.rg); if (g >= 1) m.userData.rg = undefined; }
        m.scale.copy(m.userData.s0).multiplyScalar(fs * (st === 0 ? g * g * (3 - 2 * g) : 1));
      }
    });
    this.cropGlow(v, dt, ripe, r);
  }
  /** crop look of every plant except wheat (24.11.2026, Basti): growing in 2 stages (tiny, small, green with small green fruit),
   *  ripe snaps at once to full size with bigger fruit (berry bushes: leaves a bit desaturated and browner).
   *  Each harvested plant is at once tiny and green again: no wilted phase. */
  private animCropSnap(v: FieldView, dt: number) {
    const h = v.cy ?? 0, t = v.ftype;
    const ripe = h < 1, r = ripe ? 0 : h - 1, st = !v.alive ? 0 : ripe ? 0 : 2;
    if (v.cst !== st) { v.cst = st; v.mats.leaf.color.copy(v.leafC!); v.mats.head.color.copy(v.headC!); }
    const bush = t === 'blue' || t === 'black' || t === 'cran';
    const S = CROP_STAGE[t] ?? CROP_STAGE.def;
    v.plant.children.forEach((c, i) => {
      const fr = (c.userData.fr || []) as THREE.Mesh[];
      c.visible = true;
      const k = v.order!.indexOf(i), gone = st === 0 && v.alive && Math.floor(h * 6 + 1e-6) > k; // one plant per rake stroke, in the sim's plantOrder
      // stage: 0 tiny, 1 small, 2 ripe
      const stage = !v.alive ? 2 : gone ? 0 : st === 0 ? 2 : r < .5 ? 0 : 1;
      this.tintClump(v, c, stage === 2 && bush && v.alive ? 2 : 0);
      const gs = stage === 2 ? 1 : S[stage];
      c.userData.gy = gs * (stage < 2 && S.h ? S.h : 1); c.scale.x = c.scale.z = (c.userData.sx ?? .56) * gs;
      const fs = stage === 2 ? S.f : .55;
      for (const m of fr) {
        m.visible = v.alive && stage > 0;
        const mm = stage === 1 ? UNRIPE[t] ?? UNRIPE.blue : m.userData.mat0; if (m.material !== mm) m.material = mm;
        if (!m.userData.s0) m.userData.s0 = m.scale.clone();
        // shaken off by a rake stroke during the harvest: grows back right away (0 -> full in .6 s)
        let g = 1; if (m.userData.rg !== undefined) { m.userData.rg += dt / .6; g = Math.min(1, m.userData.rg); if (g >= 1) m.userData.rg = undefined; }
        m.scale.copy(m.userData.s0).multiplyScalar(fs * (stage === 2 ? g * g * (3 - 2 * g) : 1));
      }
    });
    this.cropGlow(v, dt, ripe, r);
  }
  /** ripe berry bushes: own leaf material per field, a bit desaturated and browner (per clump, so harvested clumps turn green at once) */
  private tintClump(v: FieldView, c: THREE.Object3D, mode: 0 | 2) {
    if ((c.userData.tint ?? 0) === mode) return; c.userData.tint = mode;
    if (mode && !v.ripeM) {
      v.ripeM = (v.mats.leaf as THREE.MeshStandardMaterial).clone(); v.ripeM.color.copy(ripeTint(v.leafC!));
      v.ripeH = (v.mats.head as THREE.MeshStandardMaterial).clone(); v.ripeH.color.copy(ripeTint(v.headC!));
    }
    c.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return;
      if (mode) { if (m.material === v.mats.leaf) { m.userData.m0 = m.material; m.material = v.ripeM!; } else if (m.material === v.mats.head) { m.userData.m0 = m.material; m.material = v.ripeH!; } }
      else if (m.userData.m0) { m.material = m.userData.m0; m.userData.m0 = undefined; } });
  }
  private cropGlow(v: FieldView, dt: number, ripe: boolean, r: number) {
    const t = v.ftype, now = performance.now() / 1000;
    // golden shimmer: builds up in the last moment before ripeness, bursts at the snap
    v.ripeT = Math.max(0, (v.ripeT ?? 0) - dt);
    const pre = !ripe && r > .85 ? (r - .85) / .15 : 0, gold = pre * .6 + v.ripeT * 1.6;
    if (gold > 0 && Math.random() < dt * gold * 30) { const a = rand(0, 7), rr = Math.sqrt(Math.random()) * hexR(this.cfg) * .8; PART.spawn(V(v.x + Math.cos(a) * rr, rand(.15, .55), v.z + Math.sin(a) * rr), V(rand(-.1, .1), rand(.3, .7), rand(-.1, .1)), Math.random() < .5 ? 0xffd860 : 0xfff0a0, rand(.06, .12), rand(.5, .9)); }
    // at night ripe fruit glows faintly and pulses slowly (the only bloom on the farm besides the lanterns, 23.11.2026)
    const np = ripe && v.alive ? this.night * (.3 + .4 * (.5 + .5 * Math.sin(now * 2.2 + v.x * 1.7 + v.z))) : 0;
    if (t !== 'lemon') v.bmats.forEach(m => { m.emissive.set(v.ripeT! > 0 ? 0xffc840 : FRUIT_HEX[t]); m.emissiveIntensity = Math.max(m.emissiveIntensity, v.ripeT! * 1.2, np); });
  }
  /** one clump dried up on its own (harvest countdown): its leaves / stalks switch to a dry material, back when it grows again */
  private dryClump(v: FieldView, c: THREE.Object3D, on: boolean) {
    if (!!c.userData.dry === on) return; c.userData.dry = on;
    if (on && !v.dryM) { v.dryM = (v.mats.leaf as THREE.MeshStandardMaterial).clone(); v.dryM.color.copy(DRY_COL); v.dryH = (v.mats.head as THREE.MeshStandardMaterial).clone(); v.dryH.color.copy(DRY_HEAD); }
    c.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return;
      if (on) { if (m.material === v.mats.leaf) { m.userData.m0 = m.material; m.material = v.dryM!; } else if (m.material === v.mats.head) { m.userData.m0 = m.material; m.material = v.dryH!; } }
      else if (m.userData.m0) { m.material = m.userData.m0; m.userData.m0 = undefined; } });
  }
  /** crop events: last harvest -> "all picked" sound (dry rustle for bushes), ripe -> chime + golden burst */
  private cropEvent(slot: number, ripe: boolean) {
    const v = this.fields.get(slot); if (!v || !v.alive || v.bld) return;
    const me = this.players.get(this.me), near = !me || hypot(me.x - v.x, me.z - v.z) < 11;
    if (ripe) {
      v.ripeT = .8;
      burst(V(v.x, .4, v.z), 0xffd860, 22, 1.6, .12, .8, { g: -.5 });
      if (near) play('cropRipe');
    } else {
      const t = v.ftype;
      if (t === 'wheat' || t === 'asp') burst(V(v.x, .15, v.z), t === 'wheat' ? 0xd8b050 : 0x6aa83c, 14, 1.4, .08, .6, { g: 4 });
      else burst(V(v.x, .3, v.z), 0x7ab850, 14, 1.2, .1, .7, { g: 3 }); // 24.11.2026: no wilting any more, fresh green leaves fly off
      if (near) play(t === 'wheat' ? 'cropDoneWheat' : t === 'asp' || t === 'cab' ? 'cropDoneCut' : 'cropDoneDry');
    }
  }
  /** feedback for one rake stroke on a field: flash, comb the plants, shake off fruit, whirl leaves, rustle */
  private rakeStroke(slot: number, a: number, mask: number, w?: number[]) {
    const v = this.fields.get(slot); if (!v || !v.alive) return;
    const hitK: number[] = []; for (let k = 0; k < 6; k++) if (mask & (1 << k)) { v.combs[k] = 1; hitK.push(k); v.bglow[k] = Math.max(v.bglow[k], .35 + .65 * (w?.[k] ?? a)); }
    if (!hitK.length) return;
    play('rustle');
    const lm = leafMat(v.mats.leaf.color), clumps = v.plant.children;
    // (the real harvest shaken loose by the stroke falls out of the raked plants as normal fruit, see sim produce)
    // ripe: a few fruits of the raked plants are shaken off and grow back at once (animCrop)
    if ((v.cy ?? 0) < 1) for (const k of hitK) { const c = clumps.length === 1 ? clumps[0] : clumps[k]; for (const m of (c?.userData.fr || []) as THREE.Mesh[]) if (Math.random() < .35) m.userData.rg = 0; }
    // leaves whirl up out of the raked plants only and flutter down
    const n = Math.max(2, Math.round(hitK.length * rand(2, 3)));
    for (let i = 0; i < n; i++) {
      const k = hitK[i % hitK.length], c = clumps.length === 1 ? clumps[0] : clumps[k], p = c ? c.getWorldPosition(V()) : V(v.x, 0, v.z);
      const m = new THREE.Mesh(LEAF_GEO, lm); m.position.set(p.x + rand(-.25, .25), rand(.3, .6), p.z + rand(-.25, .25)); m.rotation.set(rand(0, 7), rand(0, 7), rand(0, 7)); this.dyn.add(m);
      const a = rand(0, 7), sp = rand(.6, 1.6);
      this.bits.push({ m, vx: Math.cos(a) * sp, vy: rand(1.6, 3), vz: Math.sin(a) * sp, t: 0, life: rand(1, 1.6), leaf: true, spin: rand(6, 14) * (Math.random() < .5 ? -1 : 1), s0: rand(.8, 1.4), landed: false });
    }
  }
  private updateFlyers(dt: number) {
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i]; f.t += dt; const k = Math.min(1, f.t / f.T);
      f.m.position.set(lerp(f.fx, f.tx, k), lerp(f.fy, 1.1, k) + Math.sin(k * Math.PI) * 1.2, lerp(f.fz, f.tz, k)); f.m.rotation.y += dt * 8;
      f.m.scale.setScalar(k > .8 ? 1 - (k - .8) / .2 * .9 : 1);
      if (k >= 1) { this.dyn.remove(f.m); this.flyers.splice(i, 1); }
    }
  }
  private updateBits(dt: number) {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i], m = b.m; b.t += dt; const k = b.t / b.life;
      if (k >= 1) { this.dyn.remove(m); this.bits.splice(i, 1); continue; }
      if (b.leaf) { // flutter: strong drag, slow fall, swirl sideways
        b.vy -= 4.5 * dt; const drag = Math.exp(-dt * 3); b.vx *= drag; b.vz *= drag; b.vy = Math.max(b.vy * drag, -.7);
        m.position.x += (b.vx + Math.sin(b.t * 9 + i) * .5) * dt; m.position.z += (b.vz + Math.cos(b.t * 8 + i) * .5) * dt; m.position.y += b.vy * dt;
        if (m.position.y < .04) { m.position.y = .04; b.vy = 0; b.vx *= .5; b.vz *= .5; } else { m.rotation.x += b.spin * dt; m.rotation.y += b.spin * .6 * dt; }
      } else if (!b.landed) {
        b.vy -= 9.8 * dt; m.position.x += b.vx * dt; m.position.y += b.vy * dt; m.position.z += b.vz * dt; m.rotation.z += b.spin * dt;
        if (m.position.y < .06) { m.position.y = .06; if (b.vy < -1.2) { b.vy *= -.35; b.vx *= .5; b.vz *= .5; } else b.landed = true; }
      }
      m.scale.setScalar(b.s0 * (k < .7 ? 1 : 1 - (k - .7) / .3));
    }
  }
  /** dead plant sinks into the ground and crumbles to dust, then the slot is empty */
  private vanishing: { g: THREE.Group; pl: THREE.Group; t: number }[] = [];
  private vanishField(slot: number, v: FieldView) {
    this.dyn.remove(...v.pulse); barGroup.remove(v.bar); this.fields.delete(slot);
    burst(V(v.x, .3, v.z), 0x6a5236, 26, 1.6, .22, .9, { g: 3 });
    v.shadow?.off(); this.vanishing.push({ g: v.g, pl: v.plant, t: 0 });

  }
  private animVanish(dt: number) {
    for (let i = this.vanishing.length - 1; i >= 0; i--) {
      const q = this.vanishing[i]; q.t += dt; const k = Math.min(1, q.t / .6);
      q.pl.scale.set(1 - k * .6, Math.max(.01, (1 - k) * .55), 1 - k * .6); q.pl.position.y = -k * .15;
      if (k >= 1) { this.dyn.remove(q.g); disposeMerged(q.g); this.vanishing.splice(i, 1); }
    }
  }
  private removeField(slot: number, v: FieldView) { this.dyn.remove(v.g, ...v.pulse); disposeMerged(v.g); barGroup.remove(v.bar); this.fields.delete(slot); }
  private killField(v: FieldView) {
    v.mats.leaf.color.set(0x4a3a24); v.mats.head.color.set(0x5a4a2a); v.plant.scale.set(1, .55, 1);
    v.fruits.forEach(f => f.visible = false);
    for (const c of v.plant.children) if (c.userData.mc) syncClump(c.userData.mc);
  }
  private setCarry(v: EView, carry: string) {
    v.carry = carry; const c = v.P.carry; for (const ch of [...c.children]) c.remove(ch);
    const cs = carry ? carry.split(',') : []; for (let i = 0; i < cs.length; i++) { const m = fruitMesh(FRUITS[+cs[i]], .8), a = i * 2.4, r = i % 5 ? .1 : 0; m.position.set(Math.cos(a) * r, .62 + Math.floor(i / 5) * .08 + (i % 5 ? 0 : .03), -.1 + Math.sin(a) * r * .8); c.add(m); } // a heap on the back (loot can be 25+ items)
  }

  // ---------------- events ----------------
  private comboCtx = {
    shake: (n: number) => { this.shake = Math.min(.45, this.shake + n); },
    recoil: (pid: number) => { const pv = this.players.get(pid); if (pv) { pv.recoil = .12; pv.cwT = 0; } },
    heat: (x: number, z: number, v: number) => this.heat.add(x, z, v),
  };
  private event(e: Ev) {
    if (comboEvent(e, this.comboCtx)) return;
    this._bfx?.event(e, this.comboCtx.shake);
    switch (e.k) {
      case 'snd': play(e.n); break;
      case 'overheat': for (let i = 0; i < 10; i++) PART.spawn(V(e.x + rand(-.2, .2), 1, e.z + rand(-.2, .2)), V(rand(-.2, .2), rand(.6, 1.1), rand(-.2, .2)), 0xd8d4cc, rand(.15, .25), rand(.8, 1.3), { s1: 2, a: .45 }); break; // Körner-MP: steam
      case 'sfx': sfx(e.s, e.x, e.z); break;
      case 'burst': burst(V(e.x, e.y, e.z), e.c, e.n, e.sp, e.sz, e.lf, { g: e.g, a: e.a }); break;
      case 'num': this.floatNum(e.x, e.z, String(Number.isInteger(e.v) ? e.v : e.v.toLocaleString('de-DE', { maximumFractionDigits: 1 })), NUM_COL[e.c] || '#fff', !!e.b); break;
      case 'punch': {
        punchStar(e.x, e.z);
        const v = this.enemies.get(e.e); if (v) v.squash = .14;
        break;
      }
      case 'punches': play('punches', e.n); this.shake = Math.min(.22, this.shake + .05 + e.n * .03); break;
      case 'impact': punchStar(e.x, e.z, .45); // 25.11.2026 c 4 = pea (green splat), c 5 = wheat grain (golden chaff)
        if (e.c === 4) { burst(V(e.x, .45, e.z), 0x8fd050, 10, 2, .1, .3); decal(e.x, e.z, 0x6aa83a, .12, 1.2, { op: .5 }); }
        else if (e.c === 5) burst(V(e.x, .45, e.z), 0xe8c060, 4, 1.4, .05, .25);
        break;
      case 'wallPut': { const pv = this.players.get(e.p); if (pv) pv.wallT = performance.now(); break; } // the sound comes from the sim (weapons.wall)
      case 'sackHit': { const k = this.snap?.sk?.find(q => q[0] === e.i); if (k) sfx('sack.hit', k[1], k[2]); break; } // 26.11.2026 Mehlsäcke
      case 'wallHit': { const w = this.snap?.wl?.find(q => q[0] === e.i); if (w) sfx('wall.hit', w[1], w[2]); break; }
      case 'swipe': {
        rakeSweep(e.x, e.z, e.a, e.r || this.cfg.rake.range, e.w || this.cfg.rake.diameter);
        break;
      }
      case 'shot': {
        if (e.w === 'pan') { // the eggs leave the pan: a puff of steam and spattering fat (the eggs themselves are the EggFX)
          const pv = this.players.get(e.p); if (pv) pv.panT = performance.now();
          for (let i = 0; i < 6; i++) PART.spawn(V(e.x + rand(-.15, .15), .9, e.z + rand(-.15, .15)), V(rand(-.3, .3), rand(.4, .8), rand(-.3, .3)), 0x6a6864, .18, rand(.6, 1), { s1: .45, a: .5 });
          break;
        }
        if (e.w === 'sling') { // Eierschleuder: the band snaps forward, a puff of leather dust, the egg is on its way (bombs)
          const pv = this.players.get(e.p); if (pv) pv.slingT = performance.now();
          for (let i = 0; i < 4; i++) PART.spawn(V(e.x, .95, e.z), V(rand(-.4, .4), rand(.1, .4), rand(-.4, .4)), 0x8a6a48, .04, .25, { a: .6 });
          break;
        }
        if (e.w === 'wheat') { // Körner-MP: tiny muzzle puff of chaff, small recoil
          if (Math.random() < .5) PART.spawn(V(e.x, .75, e.z), V(rand(-.3, .3), rand(.2, .5), rand(-.3, .3)), 0xe8d090, .07, .3);
          const pv = this.players.get(e.p); if (pv) pv.recoil = .05;
          break;
        }
        if (e.w === 'flour') { // spin throw: flour puffs flung out in a ring (the cloud itself is the FlourFX)
          for (let i = 0; i < 18; i++) { const an = i / 18 * Math.PI * 2; PART.spawn(V(e.x, .7, e.z), V(Math.cos(an) * 3.6, .5, Math.sin(an) * 3.6), 0xf4efe4, .3, .5, { drag: 3 }); }
          break;
        }
        if (e.w === 'pea') { const pv = this.players.get(e.p); if (pv) pv.peaT = performance.now(); } // slide blows back (animBaseHeld)
        const col = e.w === 'pea' ? 0x9ad860 : e.w === 'wshot' ? 0xe8c060 : e.w === 'asp' ? 0xb8ff70 : e.w === 'cran' ? 0xff4060 : e.w === 'chili' ? 0xff7a20 : e.w === 'lemon' ? 0xfff070 : 0xc8ff90;
        burst(V(e.x, .75, e.z), col, 10, 2.2, .2, .22); PART.spawn(V(e.x, .75, e.z), V(0, 0, 0), col, .9, .12);
        const pv = this.players.get(e.p); if (pv) { pv.recoil = e.w === 'lemon' ? .04 : .12; if (e.w === 'lemon') pv.lemonMat.emissiveIntensity = .55; } // wand: the lemon flares up
        break;
      }
      case 'boom': {
        const r = e.r, mini = !!e.m;
        decal(e.x, e.z, 0x9cff60, .2, .45, { ring: true, add: true, grow: r, op: .8 });
        decal(e.x, e.z, 0x2a3a18, r * .7, 4, { op: .5 });
        for (let i = 0; i < (mini ? 14 : 34); i++) { const a = rand(0, 7), sp = rand(.4, 1.6) * r * 1.3; PART.spawn(V(e.x, rand(.1, .5), e.z), V(Math.cos(a) * sp, rand(.2, 1), Math.sin(a) * sp), i % 3 ? 0x5fb030 : 0xb8f070, rand(.35, .7) * (mini ? .6 : 1), rand(.8, 1.4), { drag: 2.5, a: .35, s1: .9 }); }
        burst(V(e.x, .3, e.z), 0xd8ff90, 12, 3, .12, .4);
        this.shake = Math.min(.25, this.shake + (mini ? .03 : .08));
        break;
      }
      case 'eggBoom': { // raw egg bursts: sulphur-yellow flash ring, yolk splat, shell bits, a yellow puff (additive colours without blue, so they stay yellow when they pile up)
        const r = e.r;
        decal(e.x, e.z, 0xe0b000, .15, .4, { ring: true, add: true, grow: r, op: .7 });
        decal(e.x, e.z, 0xc8a010, r * .8, 4, { op: .55 });
        decal(e.x + rand(-.05, .05), e.z + rand(-.05, .05), 0xf0a000, r * .3, 4, { op: .85 });
        for (let k = 0; k < 4; k++) decal(e.x + rand(-1, 1) * r * .7, e.z + rand(-1, 1) * r * .7, 0xf4ecd0, rand(.04, .07), 3.5, { op: .75 });
        for (let i = 0; i < 12; i++) { const a = rand(0, 7), sp = rand(.4, 1.4) * r * 1.6; PART.spawn(V(e.x, rand(.1, .4), e.z), V(Math.cos(a) * sp, rand(.3, 1), Math.sin(a) * sp), i % 3 ? 0x5a4800 : 0x8a7000, rand(.25, .45), rand(.9, 1.5), { drag: 2.5, a: .5, s1: 1 }); }
        for (let i = 0; i < 8; i++) { const a = rand(0, 7), sp = rand(1, 2.2); PART.spawn(V(e.x, .3, e.z), V(Math.cos(a) * sp, rand(1, 2), Math.sin(a) * sp), 0x9a9070, rand(.03, .05), rand(.4, .6), { g: 6 }); }
        burst(V(e.x, .3, e.z), 0xa08000, 8, 2.4, .1, .35);
        this.shake = Math.min(.25, this.shake + .04);
        break;
      }
      case 'decal': decal(e.x, e.z, e.c, e.r, e.l, { op: e.op, ring: !!e.ring, add: !!e.add, grow: e.grow }); break;
      case 'splat': {
        decal(e.x, e.z, 0x8a0a1a, rand(.1, .2), 5, { op: .8 });
        for (let k = 0; k < 4; k++) decal(e.x + rand(-.15, .15), e.z + rand(-.15, .15), 0xa01020, rand(.03, .06), 5, { op: .8 });
        break;
      }
      case 'berryPop': { // lying cranberry pops into a red stain
        burst(V(e.x, .15, e.z), 0xff2040, 12, 1.8, .12, .35, { g: 5 });
        decal(e.x, e.z, 0xff3050, .05, .25, { ring: true, add: true, grow: e.r, op: .7 });
        decal(e.x, e.z, 0x8a0a1a, e.r * rand(.55, .7), 3.5, { op: .6 });
        for (let k = 0; k < 4; k++) decal(e.x + rand(-1, 1) * e.r * .8, e.z + rand(-1, 1) * e.r * .8, 0xa01020, rand(.04, .08), 3.5, { op: .7 });
        break;
      }
      case 'bleed': PART.spawn(V(e.x, .4, e.z), V(rand(-.3, .3), 1, rand(-.3, .3)), 0xff2030, .12, .5, { g: 5 }); break;
      case 'stomp': setTimeout(() => { // 29.11.2026 Stelzstumpf slams its trunk down: dust, a lilac shock ring, spores
        dustCloud(e.x, e.z); burst(V(e.x, .2, e.z), 0xb48ad8, 14, 2.2, .14, .5); decal(e.x, e.z, 0xc070ff, .1, .4, { ring: true, add: true, grow: e.r, op: .6 }); decal(e.x, e.z, 0x3a2a30, e.r * .45, 2.5, { op: .35 });
        this.shake = Math.min(.3, this.shake + .1); }, 220); break;
      case 'poof': dustCloud(e.x, e.z); this.shake = Math.min(.25, this.shake + .07); break; // sheep ram hit: comic dust cloud around the player
      case 'lick': setTimeout(() => { burst(V(e.x, .3, e.z), 0xff5a80, 8, 1.4, .1, .3); decal(e.x, e.z, 0xff4070, .12, .6, { op: .5 }); }, (e.d || 0) * 1000); break;
      case 'dust': PART.spawn(V(e.x, .1, e.z), V(rand(-.5, .5), .6, rand(-.5, .5)), 0x8a7050, .3, .5, { a: .45 }); break;
      case 'imm': play('imm'); break;
      case 'berryBoom': { burst(V(e.x, .3, e.z), 0x6a5cff, 26, 3, .2, .5); burst(V(e.x, .3, e.z), 0x3550e0, 14, 2, .3, .6, { g: 4 }); decal(e.x, e.z, 0x7a5cff, .2, .45, { ring: true, add: true, grow: e.r, op: .9 }); decal(e.x, e.z, 0x221a50, e.r * .6, 3, { op: .5 }); this.shake = Math.min(.25, this.shake + .04); break; }
      case 'bossEat': burst(V(e.x, .5, e.z), 0x5a74ff, 6, 1.5, .12, .3); break;
      case 'bossDead': burst(V(e.x, .8, e.z), 0x8a4cff, 80, 5, .3, 1.2); burst(V(e.x, .8, e.z), 0xffe0b0, 40, 4, .2, .8); this.shake = .35; break;
      case 'zap': { // Citrateaser: fine, realistic lightning out of the lemon on the wand; more targets = more forks
        const sgs = e.s as number[][], pv = this.players.get(e.p);
        let tip: THREE.Vector3 | null = null;
        if (pv && e.a !== undefined) { pv.rot = e.a; pv.g.rotation.y = e.a; pv.wand.visible = true; pv.g.updateMatrixWorld(true); tip = pv.wandTip.getWorldPosition(V()); pv.lemonMat.emissiveIntensity = .55; }
        const miss = sgs.length === 1 && sgs[0][4] === 2, hits = sgs.length;
        const list: [THREE.Vector3, THREE.Vector3, number][] = sgs.map(sg => {
          const d = miss ? 0 : sg[4], from = d === 0 && tip ? tip.clone() : V(sg[0], .5, sg[1]);
          return [from, V(sg[2], miss ? .2 : .42, sg[3]), d];
        });
        // 26.11.2026 Basti: much stronger look. Thick, bright yellow-white bolts with many forks; a direct hit (e.h) adds a second
        // re-strike, a flash ring and a scorch on the ground at every target. Only additive particles / decals (no lights: prewarm rule)
        const hv = !!e.h && !miss;
        lightning(list, { fork: miss ? 1 : hits * 2 + (hv ? 3 : 1), width: miss ? .03 : hv ? .13 : .07, life: hv ? .4 : .3, core: 0xfff4b8, halo: 0xffc828, gain: hv ? 2.2 : 1.6 });
        if (hv) lightning(list.map(([a, b, d]) => [a.clone(), b.clone(), d + 1] as [THREE.Vector3, THREE.Vector3, number]), { fork: hits + 1, width: .06, life: .3, core: 0xffffff, halo: 0xb8c8ff, gain: 1.5 });
        if (!miss) for (const sg of sgs) {
          const at = V(sg[2], .42, sg[3]);
          burst(at, 0xfff2a0, hv ? 14 : 8, hv ? 3 : 2.2, .08, .26); burst(at, 0xc8d8ff, hv ? 8 : 4, 1.8, .06, .2);
          decal(sg[2], sg[3], 0xffe070, .14, hv ? .35 : .25, { ring: true, add: true, grow: hv ? 1.1 : .7, op: hv ? .75 : .45 });
          if (hv) decal(sg[2], sg[3], 0x2a2418, .16, 1.6, { op: .35 });
        }
        if (pv && tip) burst(tip, 0xfff6c0, 10, 2, .06, .2); // muzzle flash on the wand
        this.shake = Math.min(.25, this.shake + (hv ? .06 : .03)); break;
      }
      case 'till': this.rakeStroke(e.s, e.a ?? 1, e.m ?? 63, e.w); break;
      case 'cropDone': this.cropEvent(e.s, false); break;
      case 'cropRipe': this.cropEvent(e.s, true); break;
      case 'rustleTree': { // squirrel appears in the crown of a nut tree: leaves fall, the crown shakes
        for (const v of this.fields.values()) if (hypot(v.x - e.x, v.z - e.z) < .5) { v.comb = Math.max(v.comb, .6); v.shake = Math.max(v.shake, .3); }
        for (let i = 0; i < 10; i++) { const a = rand(0, 7), r = rand(.3, 1.1); PART.spawn(V(e.x + Math.cos(a) * r, rand(2, 2.8), e.z + Math.sin(a) * r), V(rand(-.4, .4), rand(-.2, .3), rand(-.4, .4)), Math.random() < .5 ? 0x5a8a3a : 0x8aa840, rand(.06, .1), rand(.8, 1.4), { g: 1.5 }); }
        break;
      }
      case 'lemonZap': { // harvest: lightning jumps between the lemons of the tree
        const v = this.fields.get(e.s); if (!v) break;
        const ps = v.fruits.filter(m => m.visible).sort(() => Math.random() - .5).slice(0, 4).map(m => m.getWorldPosition(V()));
        if (ps.length > 1) lightning(ps.slice(1).map((q, i) => [ps[i], q, 1] as [THREE.Vector3, THREE.Vector3, number]), { fork: 1, width: .008, life: .22 });
        BUSH_MAT.lemon.emissiveIntensity = 2.6; break;
      }
      case 'wildfire': { // a burning enemy died: fire jumps to the enemies around it
        decal(e.x, e.z, 0xff6a10, .2, .5, { ring: true, add: true, grow: e.r, op: e.a ? .9 : .4 });
        for (let i = 0; i < (e.a ? 26 : 10); i++) { const b = rand(0, 7), sp = rand(1, 3) * e.r; PART.spawn(V(e.x, rand(.2, .5), e.z), V(Math.cos(b) * sp, rand(.5, 1.4), Math.sin(b) * sp), i % 3 ? 0xff7a18 : 0xffc040, rand(.15, .3), rand(.35, .6), { drag: 2.5, a: .8, s1: .05 }); }
        break;
      }
      case 'chiliGlow': { const v = this.fields.get(e.s); if (v) v.lavaT = 0; break; }
      case 'feed': { // goods fly in an arc from the field / player into the building
        const b = this.fields.get(e.b); if (!b) break;
        let fx = 0, fz = 0, fy = .6;
        if (e.s >= 0) { const sl = this.slots[e.s]; fx = sl.x; fz = sl.z; } else { const pv = this.players.get(e.p); if (!pv) break; fx = pv.x; fz = pv.z; fy = 1; }
        const m = fruitMesh(FRUITS[e.t], .9); this.dyn.add(m); m.position.set(fx, fy, fz);
        this.flyers.push({ m, fx, fy, fz, tx: b.x, tz: b.z, t: 0, T: .45 + Math.random() * .15 });
        break;
      }
      case 'bwork': { const v = this.fields.get(e.s); if (v) { v.sndT = 0; v.bld?.set?.('work', e.j ?? -1); } break; }
      case 'juiceUp': { // a berry bar of the press ran full: splash in the berry colour + "+1 % Bleeding-Effizienz" rising up
        const v = this.fields.get(e.s), b = BERRIES[e.b]; if (!v || !b) break;
        const c = FRUIT_HEX[b] === 0x5a2a6a ? 0x9a4ac0 : FRUIT_HEX[b];
        burst(V(v.x, 1.6, v.z), c, 34, 2.6, .14, .8); burst(V(v.x, 1.6, v.z), 0xffffff, 10, 1.6, .08, .5);
        decal(v.x, v.z, c, .25, .8, { ring: true, add: true, grow: hexR(this.cfg) * .9, op: .9 });
        play('juiceUp');
        const J = this.cfg.juice, pct = Math.round((J?.step ?? .01) * 100), el = document.createElement('div');
        el.className = 'juiceUp jb-' + b; el.innerHTML = `<i>${mini(DEBUFF_ICON[b])}</i><span></span>`;
        el.querySelector('span')!.textContent = `+${pct} % ${J?.names?.[b] ?? b}-Effizienz`;
        this.dmgLayer.appendChild(el); this.juiceTxt.push({ el, p: V(v.x, 1.75, v.z), t: 0 });
        break;
      }
      case 'juice': { const v = this.fields.get(e.s), x = v ? v.x : e.x, z = v ? v.z : e.z; if (x !== undefined) this.floatNum(x, z, `+${String(e.v).replace('.', ',')} XP`, '#ffe08a'); break; }
      case 'sackFly': { const me = this.players.get(this.me); if (!me || hypot(me.x - e.x, me.z - e.z) < 12) play('sackFly'); break; } // flour sack thrown out of the mill
      case 'bdone': { const v = this.fields.get(e.s); if (v) { v.bld?.set?.('done', 0); buildingSound(v.ftype, 'done', v.x, v.z); if (v.ftype !== 'press') burst(V(v.x, 1, v.z), FRUIT_HEX[outType(this.cfg, v.ftype)] ?? 0xffe08a, 10, 1.6, .12, .5); } break; }
      case 'broken': { const v = this.fields.get(e.s); if (v) { buildingSound('any', 'break', v.x, v.z); burst(V(v.x, .8, v.z), 0x7a6048, 40, 3, .25, 1, { g: 5 }); } break; }
      case 'repair': { const v = this.fields.get(e.s); if (v) { buildingSound('any', 'repair', v.x, v.z); burst(V(v.x, .9, v.z), 0xc8a070, 6, 1.5, .08, .4, { g: 6 }); } break; }
      case 'repaired': { const v = this.fields.get(e.s); if (v) { buildingSound('any', 'repaired', v.x, v.z); burst(V(v.x, 1, v.z), 0x9aff7a, 30, 2.2, .14, .7); } break; }
      case 'rarity': { const sl = this.slots[e.s]; if (sl) { burst(V(sl.x, .3, sl.z), RARITY_COL[e.r] ?? 0xffffff, 60, 3.5, .25, 1.1); decal(sl.x, sl.z, RARITY_COL[e.r] ?? 0xffffff, .3, .7, { ring: true, add: true, grow: hexR(this.cfg) * 1.2, op: .9 }); } break; }
      case 'merge': burst(V(e.x, .3, e.z), FRUIT_HEX[FRUITS[e.t]], 18, 2, .18, .6); sfx('collect.merge', e.x, e.z); break;
      case 'collect': {
        burst(V(e.x, .9, e.z), FRUIT_HEX[FRUITS[e.t]], 6 + e.tier * 6, 1.8, .12, .35);
        if (e.p === this.me) sfx(e.tier > 0 ? 'collect.big' : e.t === 0 ? 'collect.xp' : 'collect.ammo');
        break;
      }
      case 'hurt': if (e.p === this.me) { sfx('player.hurt'); this.hurtT = .35; this.shake = Math.min(.2, this.shake + .06); } break;
      case 'warn': warnEyes(e.d, e.ty, e.w); play('warn'); break;
      case 'cycle': if (e.p === this.me) sfx('ui.weaponCycle'); break;
      case 'over': sfx('ui.gameOver'); break;
      // ---- 26.11.2026 Truhe, Samen, Myzel ----
      case 'chestHit': this.chestKick = 1; if (Math.random() < .5) PART.spawn(V(rand(-.4, .4), .7, rand(-.3, .3)), V(rand(-1, 1), 1.4, rand(-1, 1)), 0x8a5a30, .05, .5, { g: 6 }); break;
      case 'chestBreak': this.chestKick = 2; this.shake = .35; break;
      case 'seed': { burst(V(0, 1, 0), 0x9fe060, 30, 2.4, .1, .8); decal(0, 0, 0x9fe060, .3, .8, { ring: true, add: true, grow: 2, op: .8 }); this.onSeed(e.t); break; }
      // ---- 27.11.2026 Wildpilze, Dünger, Truhen-Ausbau ----
      case 'shPick': { const c = MUSH_HEX[MUSHROOMS[e.m]] ?? 0xffffff; burst(V(e.x, .3, e.z), c, 12, 1.8, .08, .5); burst(V(e.x, .15, e.z), 0x6a5238, 6, 1.2, .1, .4); break; }
      case 'juiceFx': { const c = [0x6f8a34, 0x9fdcff, 0xd0203a, 0xffe44a, 0xff7a20, 0xb8f070][e.f] ?? 0xffffff; burst(V(e.x, .8, e.z), c, 10, 1.6, .08, .4); break; } // 29.11.2026 Saft-Debuff
      case 'fert': { const v = this.fields.get(e.s); if (v) { burst(V(v.x, 1, v.z), 0x9fe060, 26, 2.2, .1, .8); decal(v.x, v.z, 0x9fe060, .3, .8, { ring: true, add: true, grow: 1.6, op: .8 }); } break; }
      case 'chestUp': { burst(V(0, 1, 0), 0xffd860, 34, 2.6, .1, .9); decal(0, 0, 0xffd860, .3, .9, { ring: true, add: true, grow: 2, op: .8 }); this.chestKick = 1; this.chestUpT = 1.2; break; }
      case 'myz': { // auto harvest: lightning onto the next plant
        const v = this.fields.get(e.s); if (!v) break; const [px, pz] = triPlant(v.x, v.z, hexR(this.cfg), e.j ?? 0);
        this.myc.zap(px, pz, e.d ?? .5); sfx('mycel.zap', px, pz); break;
      }
      case 'mycIn': { const sl = this.slots[e.s]; if (sl) this.myc.inField(sl.x, sl.z); break; }
      case 'mycel': { const pv = this.players.get(e.p); if (pv) this.myc.gain(pv.x, pv.z); break; }
      case 'xo': if (e.p === this.me) sfx('mycel.orb'); break;
      case 'lvUp': { for (const pv of this.players.values()) if (pv.s.al) { burst(V(pv.x, 1, pv.z), 0xffe24a, 24, 2.2, .1, .7); decal(pv.x, pv.z, 0xb060ff, .3, .7, { ring: true, add: true, grow: 1.4, op: .7 }); } break; }
    }
    this.onEvent(e);
  }
  floatNum(x: number, z: number, txt: string, color = '#fff', big = false) {
    if (this.nums.length > 40) { const o = this.nums.shift()!; o.el.remove(); }
    const el = document.createElement('b'); el.textContent = txt; el.style.color = color; if (big) el.style.fontSize = '19px';
    this.dmgLayer.appendChild(el); this.nums.push({ el, p: V(x + rand(-.15, .15), 1.1, z), t: 0 });
  }

  /** 26.11.2026 a seed was found at the chest (index in research.trees): main.ts shows the new tree briefly */
  onSeed: (tree: number) => void = () => {};
  // ---------------- per frame ----------------
  /** 23.11.2026: build one of every weapon / projectile / effect / enemy model once and draw it (tiny, for one frame),
   *  so three.js compiles their shaders and uploads their textures while the menu is open. Before, the first switch to a
   *  weapon (or its first shot) compiled them in the middle of the game: a freeze of up to seconds. */
  async prewarm() {
    const G = new THREE.Group(), add = (o: THREE.Object3D) => { G.add(o); return o; }, cfg = this.cfg;
    try {
      add(buildPlayer(this.lookFor(-1, 0), cfg.rake.range, cfg.rake.diameter).g); // wand, rake, stars ... (all made visible below)
      add(flourSack()); add(fryingPan().g); add(eggSling().g); add(rawEgg()); add(cabHeld()); add(aspCrossbow().g); add(chiliThrower()); add(friedEgg(.13)); add(riftMesh());
      for (const k of ['cran', ...BERRIES]) { const gun = cranGun(); tintBerries(gun.g, k); add(gun.g); }
      const fl = makeFlame(); add(fl.g); fl.power = 1; updateFlame(fl, 0, 30, 3.5, true, 0);
      for (const cid of COMBOS) add(buildHeld(cid).g);
      for (let k = 0; k <= 11; k++) add(projObj(k));
      for (let k = 1; k <= 3; k++) add(bombMesh(k, 0));
      add(fruitMesh('cab', 1, false, true)); add(fruitMesh('cab', .6, false, false)); add(nodeMesh()); add(mineObj(false)); add(mineObj(true));
      for (const f of FRUITS) add(fruitMesh(f, 1));
      this.stunStars.warm();
      this.herd.warm([...ENEMIES.filter(e => e !== 'squirrel').map(e => animalKey(e)), animalKey('raccoon', true), ...Object.values(BOSS_KEY), ...variantKeys()]); // instanced animals: one of each species (baked motion)
      add(merchantWarm()); // Händler: paled colours, golden sweep, tarp dissolve
      // 25.11.2026 Werkbank-Techtree: pea pistol + pea, wheat shotgun, workbench (sign, bar, glow), hammer, pea vines
      add(peaPistol().g); add(peaProjectile()); add(wheatShotgun().g); add(createWorkbench({ xpColor: XP_GOLD }).group); add(createHammer().g);
      add(buildPlant('pea', { leaf: M(0x4f9a3a), head: M(0x6ab84a) }).g);
      for (const k of MUSHROOMS) add(mushMesh(k)); // 27.11.2026 Wildpilze (single meshes; the instanced pool is warmed below)
    } catch (e) { console.warn('prewarm', e); }
    this.minePool.warm(); // instanced variant of the cabbage material
    if (cfg.mushrooms) this.shrooms().warm();
    this.benchDust.warm(); this.wallPool.warm(); this.sackPool.warm(); this.myc.warm(); this.myc.frame(0); // work dust + cabbage wall + Myzel orb / shimmer: one invisible instance each
    this.bfx.warm(); // 29.11.2026 ice arrows, ice ground, rift + tentacles, clump, ice block, frost screen pass
    G.traverse(o => { if (!(o as THREE.Light).isLight) o.visible = true; o.frustumCulled = false; });
    G.traverse(o => { if ((o as THREE.Light).isLight) o.parent?.remove(o); }); // no extra lights: that would change every shader
    G.scale.setScalar(1e-4); G.position.set(0, -.5, 0); scene.add(G);
    try { const r = renderer as THREE.WebGLRenderer & { compileAsync?: (s: THREE.Object3D, c: THREE.Camera) => Promise<unknown> }; if (r.compileAsync) await r.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch { /* the render below still compiles */ }
    // a burning flour cloud through its normal path (for this one frame only), then draw everything once:
    // shadow pass + post: depth variants, texture uploads
    this.flourFx.sync([[-1, 0, 0, 2, 1, 6, .1, 0, 0]]); this.flourFx.frame(.016);
    enemyBars.begin(); enemyBars.add(0, -50, 0, .6, .07, .5, .5, 0xd23a2e); enemyBars.end(); // 29.11.2026 bars live in their own scene: compile them here too
    const wb = makeBar(.5, .05, 0xd23a2e); wb.position.set(0, -50, 0);
    try { renderer.compile(barScene, camera); } catch { /* the render below still compiles */ }
    syncBarPass(); composer.render(); barGroup.remove(wb); enemyBars.begin(); enemyBars.end();
    scene.remove(G); this._stars?.clear(); this.bfx.unwarm(); this.myc.unwarm(); this.flourFx.clear(); this.minePool.clear(); this.shroomPool?.clear(); this.benchDust.clear(); this.wallPool.clear(); this.wallSig = NaN; this.sackPool.clear(); this.sackSig = NaN; merchantReset();
  }
  frame(dt: number) {
    dt = Math.max(0, dt); // 25.11.2026: the first rAF after a long prewarm can hand in a negative dt (timers ran backwards: red hurt screen)
    resetFlameLight();
    windU.value += dt * (1 - (this._bfx?.iced ?? 0)); this.flourFx.frame(dt); // 29.11.2026 frozen ground: wind (grass, crops, trees) stands still this.eggFx.frame(dt); this.minePool.frame(dt, this.smooth ? 1 - Math.exp(-dt * 16) : 1);
    this.heat.update(dt, performance.now() / 1000); this.fire.setScale(pxScale); this.fire.update(dt);
    const s = this.snap, k = this.smooth ? 1 - Math.exp(-dt * 16) : 1, now = performance.now() / 1000;
    if (!s && this._herd) { this._herd.begin(); this._herd.end(); }
    if (s) {
      for (const v of this.players.values()) this.animPlayer(v, dt, k);
      enemyBars.begin(); this.herd.begin(); this.stunStars.begin();
      for (const v of this.enemies.values()) { this.animEnemy(v, dt, k, now); this.herd.push(this.herdItem(v)); if (v.P.stars.visible) this.stunStars.push(v.g, v.P.stars); }
      enemyBars.end(); this.stunStars.end();
      for (let i = this.corpses.length - 1; i >= 0; i--) { // baked death motion, then sinks into the ground
        const c = this.corpses[i]; c.t += dt; if (c.t >= DEATH_TIME) { this.dyn.remove(c.v.g); this.corpses.splice(i, 1); continue; }
        const v = c.v; v.st.death(this.herd.baked(v.key), c.t); v.P.body.position.set(0, 0, 0); v.P.body.scale.set(1, 1, 1);
        const sink = clamp((c.t - 1) / (DEATH_TIME - 1), 0, 1); v.g.position.y = -sink * sink * (3 - 2 * sink) * (v.P.a.h + .25) * v.g.scale.x;
        this.herd.push(this.herdItem(v));
      }
      this.herd.end();
      for (const v of this.fruits.values()) {
        v.x = lerp(v.x, v.tx, k); v.y = lerp(v.y, v.ty, k); v.z = lerp(v.z, v.tz, k); v.g.position.set(v.x, v.y, v.z);
        if (v.tier > 0) { v.g.rotation.y += dt; if (Math.random() < dt * v.tier * 2) PART.spawn(V(v.x + rand(-.15, .15), v.y + .1, v.z + rand(-.15, .15)), V(0, .6, 0), FRUIT_HEX[v.type], .1, .8); }
        else if (!v.st) v.g.rotation.y += dt * (v.ty > .25 ? 5 : 0);
      }
      for (const v of this.projs.values()) {
        v.x = lerp(v.x, v.tx, k); v.y = lerp(v.y, v.ty, k); v.z = lerp(v.z, v.tz, k); v.m.position.set(v.x, v.y, v.z);
        if (v.kind === 14) { if (Math.random() < .25) PART.spawn(v.m.position, V(0, .1, 0), 0xe8c060, .07, .18); } // wheat pellets: faint chaff
        else if (Math.random() < .7) PART.spawn(v.m.position, V(0, .15, 0), v.kind === 13 ? 0x9ad860 : v.m.children.length > 1 ? 0x9cff60 : 0xff3050, v.kind === 13 ? .2 : .14, .22);
      }
      for (const map of [this.bombs, this.mines, this.pools, this.bbombs]) for (const v of map.values()) { v.x = lerp(v.x, v.tx, k); v.y = lerp(v.y, v.ty, k); v.z = lerp(v.z, v.tz, k); v.m.position.set(v.x, v.y, v.z); }
      freezeFrame(); for (const [, f] of this.fields) { f.bar.quaternion.copy(camera.quaternion); this.animField(f, dt); }
    }
    this.merchant.sync(s?.mc, dt, pxScale);
    this.animVanish(dt);
    this.updateOverlay();
    this.updateAim();
    updateDayNight(dt, s ? s.dh ?? 0 : 0, s?.dc || 24, this.cfg.dayNight?.dayWaves ?? 16);
    updateEyes(dt); updateFog(dt); updateGround(dt); updateTorches(dt); setArsenalLight(dayNow().day); setCraftLight(dayNow().day);
    this.night = 1 - dayNow().day;
    if (this.chestBat && this.chest && s?.ph === 'play') { // 29.11.2026 Myzellenbatterie in the chest: yellow-purple Myzel sparks, rising faster while it repairs
      const rep = !!s.cv && s.cv[0] < s.cv[1];
      for (let i = rep ? 2 : 1; i > 0; i--) if (Math.random() < dt * (rep ? 12 : 3)) PART.spawn(V(rand(-.45, .45), rand(.6, 1), rand(-.35, .35)), V(rand(-.06, .06), rep ? .9 : .35, rand(-.06, .06)), Math.random() < .5 ? 0xb46bff : 0xffd860, rep ? .15 : .1, rep ? 1.3 : .9, { a: 1, s1: .03 });
    }
    this.chestFn?.(dt, this.chestN, this.chestAtk, this.chestKick); this.chestKick = Math.max(0, this.chestKick - dt * 5); if (this.chestBar) this.chestBar.quaternion.copy(camera.quaternion);
    this.myc.frame(dt); this.shroomPool?.frame(dt); this.updateChips(dt);
    this.bench?.wb.update(dt, camera); this.benchDust.update(dt); this.wallPool.update(dt); this.sackPool.update(dt);
    this.berryGlow(dt);
    BUSH_MAT.lemon.emissiveIntensity = Math.max(0, BUSH_MAT.lemon.emissiveIntensity - dt * 5); // lemon flash after a harvest bolt
    const night = 1 - dayNow().day;
    if (Math.random() < dt * 2 * night) { const a = rand(0, 7), r = rand(2, 13); PART.spawn(V(Math.cos(a) * r, rand(.3, 1.6), Math.sin(a) * r), V(rand(-.2, .2), rand(-.05, .15), rand(-.2, .2)), Math.random() < .5 ? 0xd8ff70 : 0xffd070, .07, rand(3, 6), { a: .8 }); } // fireflies
    else if (Math.random() < dt * 2.5 * (1 - night)) { const a = rand(0, 7), r = rand(2, 15); PART.spawn(V(Math.cos(a) * r, rand(.4, 2), Math.sin(a) * r), V(rand(.15, .4), rand(-.03, .08), rand(-.1, .1)), 0xfff4d0, .05, rand(4, 7), { a: .35 }); } // pollen drifting in the sun
    { const me = this.players.get(this.me); if (this._bfx) { this._bfx.meFrz = me?.s.iz ?? 0; this._bfx.frame(dt, me?.x ?? 0, me?.z ?? 0); } }
    this.dtLast = dt; updateComboFx(dt); PART.update(dt); updateFx(dt); updateBolts(dt); this.updateBits(dt); this.updateNums(dt); this.updatePress(dt); this.updateFlyers(dt);
    this.updateCamera(dt);
    const meV = this.players.get(this.me);
    this.hurtT = Math.max(0, this.hurtT - dt);
    gradePass.uniforms.uHurt.value = meV ? this.hurtT * .7 + (meV.s.al ? 0 : .3) : 0;
    gradePass.uniforms.uLow.value = meV ? this.lowHp : 0;
    (document.getElementById('hurt') as HTMLElement).style.opacity = (this.hurtT * 1.2).toFixed(2);
    if (this.noRender) return; // Werkstatt open: the world is hidden behind the full-screen shop, nothing to draw
    barOccluders.length = 0; for (const v of this.players.values()) barOccluders.push(v.g); syncBarPass(); // 29.11.2026 only players cover health bars
    composer.render();
  }
  /** true while a full-screen UI covers the world (Werkstatt): skip the 3D render */
  noRender = false;
  /** tool for the field in front of a player (centre of the rake circle): 1 sickle (wheat), 2 hand rake (berries), 0 rake */
  private toolFor(v: PView, a: number, centre: number) {
    const x = v.x + Math.sin(a) * centre, z = v.z + Math.cos(a) * centre;
    const i = slotAt(this.cfg, this.slots, x, z); if (i < 0) return 0;
    const f = this.fields.get(i); if (!f || !f.alive) return 0;
    return f.ftype === 'wheat' ? 1 : f.ftype === 'blue' || f.ftype === 'black' || f.ftype === 'cran' || f.ftype === 'pea' ? 2 : 0; // 25.11.2026 peas: hand rake like the berries
  }
  private animPlayer(v: PView, dt: number, k: number) {
    const s = v.s, ox = v.x, oz = v.z;
    v.x = lerp(v.x, s.x, k); v.z = lerp(v.z, s.z, k);
    const spd = dt > 0 ? hypot(v.x - ox, v.z - oz) / dt : 0;
    v.walk = lerp(v.walk, s.al ? clamp(spd / 2.2, 0, 1) : 0, 1 - Math.exp(-dt * 10));
    // 25.11.2026 Werkbank: hammering player steps up to the bench top (visual only, <= ~.5 m) and faces the spot the hammer hits
    if (s.bw) v.bwAt = s.bw; // 26.11.2026 1 = Werkbank, 2 = chest (heal / seed search): same hammer, other spot
    const atChest = v.bwAt !== 1, cf = v.bwAt === 3 ? this.workField(s) : null, B0 = v.bwAt === 3 ? (cf ? { x: cf.x, z: cf.z } : null) : atChest ? (this.chest ? { x: 0, z: 0 } : null) : this.bench;
    const med = v.bwAt === 1 && !!this.cfg.research?.tank; // 29.11.2026 Thinktank: sits down beside the tank and meditates
    const bw = !!s.bw && !!s.al && !!B0;
    v.bwk = clamp((v.bwk ?? 0) + (bw ? dt : -dt) * 5, 0, 1);
    let px = v.x, pz = v.z, workRot: number | null = null;
    if (B0 && v.bwk > 0 && med) { // seat to the right of the tank (BENCH_WORK_SPOT), facing it
      const e = v.bwk * v.bwk * (3 - 2 * v.bwk); v.hx = B0.x + .2; v.hz = B0.z;
      px = lerp(v.x, B0.x + 1.08, e); pz = lerp(v.z, B0.z + .1, e); if (bw) workRot = -Math.PI / 2;
    } else if (B0 && v.bwk > 0) {
      const B = B0, lx = v.x - B.x, lz = v.z - B.z, hx = clamp(lx, atChest ? -.5 : -.55, atChest ? .5 : .55), hz = clamp(lz, atChest ? -.32 : -.2, atChest ? .32 : .2); // nearest point of the bench top / chest
      let dx = lx - hx, dz = lz - hz; const L = hypot(dx, dz);
      if (L < .05) { const l2 = hypot(lx, lz) || 1; dx = lx / l2; dz = lz / l2; } else { dx /= L; dz /= L; }
      v.hx = B.x + hx; v.hz = B.z + hz;
      const e = v.bwk * v.bwk * (3 - 2 * v.bwk);
      px = lerp(v.x, v.hx + dx * .62, e); pz = lerp(v.z, v.hz + dz * .62, e);
      if (bw) workRot = Math.atan2(-dx, -dz);
    }
    v.g.position.set(px, 0, pz); v.g.visible = !!s.al; v.ring.visible = !!s.al; v.ring.position.set(px, .035, pz);
    this.bfx.playerIce(v.g, s.al ? s.iz : undefined, dt); // 29.11.2026 frozen solid by the frost boss
    { // 29.11.2026 thorns of the earth boss tentacles: a thorny vine wraps around the player
      const u = v as any, on = !!s.it && !!s.al;
      if (on && !u.thorn) { u.thorn = thornWrap(); u.thorn.scale.set(.36, .95, .36); u.thorn.position.y = .12; v.g.add(u.thorn); u.thornK = 0; }
      if (u.thorn) { u.thornK = clamp(u.thornK + (on ? dt * 6 : -dt * 3), 0, 1); u.thorn.visible = u.thornK > 0; u.thorn.rotation.y += dt * .8; u.thorn.children[0].scale.set(1, u.thornK, 1); }
    }
    const swinging = s.sw > 0;
    v.rot = lerpAngle(v.rot, workRot ?? (swinging ? s.sd : s.f), swinging ? .55 : .25); // a running stroke turns with the player at once
    const sp = s.sp || 0; // Mehlsack: one full turn, fast start, soft stop; Bratpfanne: whips round and stops almost dead
    v.g.rotation.y = v.rot + (sp > 0 ? (s.sk ? Math.min(1, Math.pow(sp, 1.15) * 1.04) : 1 - Math.pow(1 - sp, 2.2)) * Math.PI * 2 : 0);
    v.body.position.y = s.al ? Math.abs(Math.sin(s.wk)) * .05 : 0;
    const stepN = Math.floor(s.wk / Math.PI); if (stepN !== v.stepN) { if (v.stepN !== undefined && s.al) sfx('player.step', v.x, v.z, s.id === this.me ? 1 : .6); v.stepN = stepN; }
    v.recoil = Math.max(0, v.recoil - dt); v.body.position.z = -v.recoil * .6;
    // rake model: handle from the hands (pivot .62 m up) to the head; head distance d and height y set length + tilt
    const R = this.cfg.rake, reach = s.rr || R.range, L0 = R.range - .12, HY = .62;
    const rw = s.ra || R.diameter; // diameter upgrade: rebuild the head with more tines (nothing stretched)
    if (v.head.userData.w !== rw) { const h = rakeHead(rw); h.position.copy(v.head.position); v.rake.remove(v.head); v.rake.add(h); v.head = h; }
    v.rake.position.z = 0;
    const aimRake = (d: number, y: number) => { v.rake.scale.z = hypot(HY - y, d) / L0; v.rake.rotation.x = Math.atan2(HY - y, d); };
    // 23.11.2026 (Basti): the tool depends on the field in front (wheat: sickle, berries: hand rake, else the rake);
    // every stroke (harvest and attack) is the same: one swing forward through ~60°, randomly left->right or right->left
    const newStroke = swinging && (v.swLast ?? 1) > s.sw;
    if (!swinging || newStroke) v.toolK = this.toolFor(v, swinging ? s.sd : v.rot, reach - rw / 2); // chosen at the start of every stroke
    const tk = v.toolK ?? 0;
    if (tk && !v.tool) {
      const pivot = new THREE.Group(); pivot.position.set(.16, .95, .05); pivot.rotation.order = 'YXZ'; v.g.add(pivot);
      const sickle = sickleModel(), hrake = handRakeModel(); for (const t of [sickle, hrake]) { t.position.z = .34; t.scale.setScalar(1.5); pivot.add(t); }
      const grip = new THREE.Object3D(); grip.position.set(0, 0, .37); pivot.add(grip);
      v.tool = { pivot, sickle, hrake, grip };
    }
    if (newStroke) v.swSide = Math.random() < .5 ? 1 : -1; // a new stroke: pick the side
    v.swLast = swinging ? s.sw : 1;
    const side = v.swSide ?? 1, ARC = Math.PI / 6; // ±30° = 60° in front
    let yaw = 0, lift = 0;
    if (swinging) { // short wind-up to the start side, then a quick sweep across the front (impact at the end)
      const k = s.sw, W = .3;
      if (k < W) { const t = k / W, e = t * t * (3 - 2 * t); yaw = side * ARC * 1.15 * e; lift = .12 * e; }
      else { const t = (k - W) / (1 - W), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; yaw = side * ARC * (1.15 - 2.15 * e); lift = .12 * (1 - e); }
    }
    if (tk === 0) {
      if (swinging) { v.rake.rotation.y = yaw; aimRake(reach - .05, .03 + lift); v.body.rotation.x = .12; v.twist = yaw * .45; }
      else {
        v.rake.rotation.y = lerp(v.rake.rotation.y, -.55, .2); v.body.rotation.x = lerp(v.body.rotation.x, 0, .2); v.twist = lerp(v.twist || 0, 0, .2);
        const L = reach - .12; v.rake.scale.z = lerp(v.rake.scale.z, L / L0, .2); v.rake.rotation.x = lerp(v.rake.rotation.x, Math.atan2(.5, L), .2);
      }
    } else {
      // one-hand tool: arm stretched forward, the blade sweeps flat over the crop; held low at the side when idle
      const T = v.tool!;
      T.sickle.visible = tk === 1; T.hrake.visible = tk === 2;
      if (swinging) { T.pivot.rotation.y = yaw; T.pivot.rotation.x = .55 - lift; v.body.rotation.x = .3; v.twist = yaw * .5; }
      else { T.pivot.rotation.y = lerp(T.pivot.rotation.y, .35, .2); T.pivot.rotation.x = lerp(T.pivot.rotation.x, 1.05, .2); v.body.rotation.x = lerp(v.body.rotation.x, 0, .2); v.twist = lerp(v.twist || 0, 0, .2); }
    }
    v.head.scale.z = 1 / Math.max(.05, v.rake.scale.z); // the handle stretches with the reach, the head keeps its shape
    v.wand.visible = !!s.lw && !!s.al; v.lemonMat.emissiveIntensity = Math.max(0, v.lemonMat.emissiveIntensity - dt * 3);
    v.stars.visible = !!s.st; v.stars.rotation.y += dt * 6;
    this.lowHpWarn(v, s.hp / s.mhp);
    { // weapon back <-> hand: follows the sim at the draw speed (smooth between network snapshots)
      const tgt = s.dk ?? 0, r = dt / Math.max(.01, this.cfg.player.drawTime ?? .1) * 1.3;
      v.dk = v.dk === undefined ? tgt : v.dk + clamp(tgt - v.dk, -r, r);
    }
    carryRestore(this.carried(v)); // hand pose for the weapon animations below (the back pose is applied in poseFarmer)
    this.animFlame(v, dt);
    this.animXbow(v);
    this.animBaseHeld(v);
    this.animCombo(v, dt);
    // the rake goes away while another weapon is in the hand (wand, crossbow, flamethrower)
    const otherHeld = !!(v.wand.visible || v.xbow?.g.visible || v.flame?.gun.visible || v.cw?.g.visible || v.gun?.g.visible || v.smg?.g.visible || v.cabH?.visible || v.sack?.visible || v.pan?.g.visible || v.sling?.g.visible || v.chiliH?.visible || v.pea?.g.visible || v.wgun?.g.visible || v.wallH?.visible);
    if (v.tool) v.tool.pivot.visible = !bw && !!s.rh && !!v.toolK && (s.sw > 0 || !otherHeld);
    v.rake.visible = !bw && !v.toolK && !!s.rh && (s.sw > 0 || !otherHeld);
    this.animHammer(v, dt, bw);
    this.poseFarmer(v, dt);
    const other = s.id !== this.me;
    if (v.label) { v.label.visible = other && !!s.al; v.label.position.set(v.x, 1.86, v.z); }
    v.bar.visible = other && !!s.al; v.bar.position.set(v.x, 1.6, v.z); v.bar.quaternion.copy(camera.quaternion); setBar(v.bar, s.hp / s.mhp);
    // charge bar of a held throw (cabbage): fills while held, glows when full
    const ch = s.ch ?? -1;
    if (ch >= 0 && s.al) {
      if (!v.cbar) v.cbar = makeBar(.6, .07, 0xb8f070);
      const full = ch >= 1, fg = v.cbar.userData.fg.material as THREE.MeshBasicMaterial;
      fg.color.setHex(full ? 0xeaffb0 : 0x9ad850); if (full) fg.color.multiplyScalar(1 + .35 * (.5 + .5 * Math.sin(performance.now() / 70)));
      v.cbar.visible = true; v.cbar.position.set(v.x, other ? 1.75 : 1.6, v.z); v.cbar.quaternion.copy(camera.quaternion); setBar(v.cbar, ch);
    } else if (v.cbar) v.cbar.visible = false;
    // Körner-MP heat bar: small, under the HP bar; yellow -> orange -> red, blinks red while overheated
    const ht = s.ht ?? 0, hot = ht >= 2, hv = hot ? ht - 2 : ht;
    if (hv > .01 && s.al) {
      if (!v.hbar) v.hbar = makeBar(.42, .05, 0xffb030);
      const fg = v.hbar.userData.fg.material as THREE.MeshBasicMaterial;
      if (hot) fg.color.setHex(Math.sin(performance.now() / 60) > 0 ? 0xff2a10 : 0x8a1a08); else fg.color.setRGB(1, .85 - hv * .65, .25 - hv * .2);
      v.hbar.visible = true; v.hbar.position.set(v.x, other ? 1.5 : 1.45, v.z); v.hbar.quaternion.copy(camera.quaternion); setBar(v.hbar, hv);
    } else if (v.hbar) v.hbar.visible = false;
  }
  /** held weapon models that hang on the back while the weapon is put away (24.11.2026) */
  private carried(v: PView) { return [v.cw?.g, v.gun?.g, v.smg?.g, v.cabH, v.sack, v.pan?.g, v.sling?.g, v.xbow?.g, v.chiliH, v.pea?.g, v.wgun?.g, v.wallH]; }
  /** 25.11.2026 Werkbank: hammer in the +x hand, blows at ~2 per second (hammerSwing), each landing knocks the bench, puffs the
   *  grey dust in front of the player and plays a blow; saw / screw noises run in a loose cycle (audio.benchWork) */
  private animHammer(v: PView, dt: number, bw: boolean) {
    if (v.bwAt === 1 && this.cfg.research?.tank) { // 29.11.2026 Thinktank: no hammer, calm golden motes rise from the meditating player
      benchWork('p' + v.s.id, false, v.x, v.z, 1); if (v.ham) v.ham.pivot.visible = false; v.hph = 0; v.lean = 0;
      if (bw && this.bench) { const p0 = v.hph2 ?? 0, p1 = p0 + dt * .5; v.hph2 = p1 % 64; if (Math.floor(p0) < Math.floor(p1)) this.bench.wb.hit(.35);
        if (Math.random() < dt * 5) PART.spawn(V(v.g.position.x + rand(-.25, .25), rand(.6, 1.1), v.g.position.z + rand(-.25, .25)), V(rand(-.05, .05), rand(.25, .45), rand(-.05, .05)), XP_GOLD, rand(.03, .06), rand(1, 1.6), { a: .7 }); }
      if (v.dustI !== undefined) this.benchDust.set(v.dustI, v.x, 0, v.z, false, .75);
      return;
    }
    const s = v.s, cf = v.bwAt === 3 ? this.workField(s) : null, B = v.bwAt === 3 ? (cf ? { wb: { hit: () => { cf.shake = Math.max(cf.shake, .5); } } } : null) : v.bwAt === 2 ? (this.chest ? { wb: { hit: () => { this.chestKick = Math.max(this.chestKick, .45); } } } : null) : this.bench;
    if (v.dustI === undefined) { const used = new Set([...this.players.values()].map(q => q.dustI)); for (let i = 0; i < DUST_CAP; i++) if (!used.has(i)) { v.dustI = i; break; } }
    benchWork('p' + s.id, bw, v.hx ?? v.x, v.hz ?? v.z, 1);
    if (bw && !v.ham) {
      const pivot = new THREE.Group(); pivot.position.set(.17, 1.0, .1); pivot.rotation.order = 'YXZ'; pivot.rotation.y = -.12; v.g.add(pivot);
      const h = createHammer(); h.g.position.z = .06; pivot.add(h.g); v.ham = { pivot, h };
    }
    if (v.ham) {
      v.ham.pivot.visible = bw;
      if (bw && B) {
        const p0 = v.hph ?? 0, p1 = p0 + dt * 2, sw = hammerSwing(p1); v.hph = p1 % 64;
        v.ham.pivot.rotation.x = sw.pitch; v.lean = sw.lean;
        if (Math.floor(p0 - .68) < Math.floor(p1 - .68)) { // the blow lands (window crossed, also at low frame rates)
          B.wb.hit(1); if (v.dustI !== undefined) this.benchDust.pulse(v.dustI, 1);
          sfx('bench.hit', v.hx!, v.hz!, s.id === this.me ? 1 : .6, rand(.75, 1));
        }
      } else { v.hph = 0; v.lean = 0; }
    }
    if (v.dustI !== undefined) {
      const k = hypot((v.hx ?? 0) - v.g.position.x, (v.hz ?? 0) - v.g.position.z) || 1;
      this.benchDust.set(v.dustI, (v.hx ?? 0) + ((v.hx ?? 0) - v.g.position.x) / k * .05, BENCH_TOP, (v.hz ?? 0) + ((v.hz ?? 0) - v.g.position.z) / k * .05, bw && (v.bwk ?? 0) > .5, .75);
    }
  }
  /** legs walk with the walk phase; hands grip whatever is in use (rake handle, wand, crossbow, flamethrower) via IK */
  private poseFarmer(v: PView, dt: number) {
    if (!v.g.visible) return;
    const R = v.rig, s = v.s;
    animateLegs(R, dt, s.wk, v.walk);
    const sit = v.bwAt === 1 && this.cfg.research?.tank && s.al ? v.bwk ?? 0 : 0; sitPose(R, sit); // 29.11.2026 Thinktank: meditates cross-legged
    R.torso.rotation.y += v.twist || 0; // rake stroke: upper body turns with the swing
    const ham = v.ham?.pivot.visible ? v.ham : null;
    if (ham) R.torso.rotation.x += (v.lean ?? 0) * (v.bwk ?? 0); // hammering: leans over the bench
    v.pkk = clamp((v.pkk ?? 0) + (s.pk && s.al ? dt : -dt) * 6, 0, 1); // 28.11.2026 picking a mushroom: bends down to it
    if (v.pkk > 0) R.torso.rotation.x += .55 * v.pkk * v.pkk * (3 - 2 * v.pkk);
    v.g.updateMatrixWorld(true);
    const back = 1 - (v.dk ?? 0), held = this.carried(v);
    if (held.some(o => o?.visible)) { carryApply(held, back, v.g, R.torso); v.g.updateMatrixWorld(true); }
    let t0: THREE.Vector3 | null = null, t1: THREE.Vector3 | null = null; // t0: hand on the +x side, t1: -x side
    const F = v.flame;
    if (back < .999) { // weapon in the hand or on its way: the +x hand holds the grip, the other one joins at the end of the draw
      if (v.cw && v.cw.g.visible) { v.cw.anim.updateMatrixWorld(true); t0 = v.cw.anim.localToWorld(v.cw.t0.clone()); t1 = v.cw.anim.localToWorld(v.cw.t1.clone()); }
      else if (F && F.gun.visible) { F.gun.updateMatrixWorld(true); t0 = F.gun.localToWorld(V(.02, -.035, -.1)); t1 = F.gun.localToWorld(V(-.02, -.04, .07)); }
      else if (v.chiliH && v.chiliH.visible) { t0 = v.chiliH.localToWorld(V(.02, -.035, -.1)); t1 = v.chiliH.localToWorld(V(-.02, -.04, .07)); }
      else if (v.xbow && v.xbow.g.visible) { t0 = v.xbow.g.localToWorld(V(0, -.075, -.17)); t1 = v.xbow.g.localToWorld(V(0, -.035, .1)); }
      else if (v.gun && v.gun.g.visible) { t0 = v.gun.anim.localToWorld(V(0, -.09, -.165)); t1 = v.gun.anim.localToWorld(V(0, -.01, .12)); }
      else if (v.smg && v.smg.g.visible) { t0 = v.smg.anim.localToWorld(V(0, -.09, -.07)); t1 = v.smg.anim.localToWorld(V(0, -.07, .1)); }
      else if (v.pea && v.pea.g.visible) { v.pea.anim.updateMatrixWorld(true); t0 = v.pea.anim.localToWorld(v.pea.t0.clone()); t1 = v.pea.anim.localToWorld(v.pea.t1.clone()); }
      else if (v.wgun && v.wgun.g.visible) { t0 = v.wgun.anim.localToWorld(V(0, -.09, -.165)); t1 = v.wgun.anim.localToWorld(V(0, -.01, .12)); }
      else if (v.wallH && v.wallH.visible) { t0 = v.wallH.localToWorld(V(.02, -.09, 0)); }
      else if (v.cabH && v.cabH.visible) { t0 = v.cabH.localToWorld(V(.02, -.09, 0)); }
      else if (v.sack && v.sack.visible) { t0 = v.sack.localToWorld(V(0, .01, 0)); }
      else if (v.pan && v.pan.g.visible) { v.pan.g.updateMatrixWorld(true); t0 = v.pan.pan.localToWorld(V(0, .05, -.4)); }
      else if (v.sling && v.sling.g.visible) { v.sling.g.updateMatrixWorld(true); t0 = v.sling.anim.localToWorld(V(0, -.05, 0)); t1 = v.sling.pouch.localToWorld(V(0, 0, -.02)); } // grip + the hand drawing the band
      if (back > .25) t1 = null;
    }
    if (ham) { ham.pivot.updateMatrixWorld(true); t0 = ham.h.anim.localToWorld(ham.h.grip.clone()); t1 = v.g.localToWorld(V(-.2, BENCH_TOP + .07, .67)); } // the other hand holds the board
    else if (!t0 && v.tool?.pivot.visible) { v.tool.pivot.updateMatrixWorld(true); t0 = v.tool.grip.getWorldPosition(V()); }
    else if (!t0 && v.rake.visible) {
      const sz = Math.max(.05, v.rake.scale.z);
      t0 = v.rake.localToWorld(V(0, 0, .2 / sz)); t1 = v.rake.localToWorld(V(0, 0, .44 / sz));
    }
    if (v.wand.visible && !(F && F.gun.visible) && !(v.xbow && v.xbow.g.visible) && !(v.cw && v.cw.g.visible)) t1 = v.wandGrip.localToWorld(V(0, -.01, .0));
    if (sit > .4) { const py = R.pelvis.position.y + .06; t0 = v.g.localToWorld(V(.13, py, .17)); t1 = v.g.localToWorld(V(-.13, py, .17)); } // hands resting on the knees
    animateArms(R, dt, s.wk, [t0, t1]);
  }
  /** combo weapon in the hand (rebuilt when the combo changes), recoil / slam animation */
  private animCombo(v: PView, dt: number) {
    const cid = comboOf(v.s.cw ?? -1), on = !!cid && !!v.s.al;
    v.cwT = (v.cwT ?? 9) + dt;
    if (v.cw && (!on || v.cw.cid !== cid)) { v.g.remove(v.cw.g); v.cw = undefined; }
    if (!on || !cid) return;
    if (!v.cw) { v.cw = buildHeld(cid); v.g.add(v.cw.g); }
    v.cw.g.visible = true; animHeld(v.cw, v.cwT);
  }
  /** cranberry blunderbuss / tied cabbage in the hand while that weapon is active */
  private animBaseHeld(v: PView) {
    const aw = v.s.aw ? WEAPONS[v.s.aw] : 'rake', al = !!v.s.al;
    const gunOn = al && (aw === 'cran' || aw === 'blue'), cabOn = al && aw === 'cab';
    if (gunOn && !v.gun) { const m = cranGun(); m.g.position.set(.2, .78, .22); v.g.add(m.g); v.gun = m; }
    if (v.gun && gunOn) { const kind = aw === 'blue' ? BERRIES[v.s.be ?? 0] : 'cran', gg = v.gun as typeof v.gun & { kind?: string }; if (gg.kind !== kind) { gg.kind = kind; tintBerries(v.gun.g, kind); } }
    if (v.gun) { v.gun.g.visible = gunOn; v.gun.anim.position.z = -v.recoil * .5; v.gun.anim.rotation.x = -v.recoil * 2; }
    const smgOn = al && aw === 'wheat';
    if (smgOn && !v.smg) { const m = grainSmg(); m.g.position.set(.2, .8, .22); v.g.add(m.g); v.smg = m; }
    if (v.smg) { v.smg.g.visible = smgOn; v.smg.anim.position.z = -v.recoil * .4; v.smg.anim.rotation.x = -v.recoil * .8 + (smgOn && v.recoil > 0 ? Math.sin(performance.now() / 18) * .015 : 0); }
    if (cabOn && !v.cabH) { const c = cabHeld(); c.position.set(.25, .86, .24); v.g.add(c); v.cabH = c; }
    if (v.cabH) v.cabH.visible = cabOn && v.recoil < .02; // thrown away, the next one is in the hand right after
    const sackOn = al && (aw === 'flour' || aw === 'sack'); // 26.11.2026 Mehlsäcke: the same sack in the hand
    if (sackOn && !v.sack) { const m = flourSack(); m.position.set(.26, .86, .1); v.g.add(m); v.sack = m; }
    const panOn = al && aw === 'pan';
    if (panOn && !v.pan) { const m = fryingPan(); m.g.position.set(.24, .84, .3); v.g.add(m.g); v.pan = m; }
    if (v.pan) {
      v.pan.g.visible = panOn;
      const sp = v.s.sp || 0, now = performance.now();
      // swung round flat at arm's length while spinning, then held out in front, the pan jiggling a little
      v.pan.g.position.x = .24 + (sp > 0 ? .18 : 0); v.pan.g.rotation.x = sp > 0 ? -.25 : lerp(v.pan.g.rotation.x, Math.sin(now / 300) * .04, .2);
      v.pan.g.rotation.y = sp > 0 ? -.6 : lerp(v.pan.g.rotation.y, 0, .25);
      v.pan.eggs.visible = now - (v.panT ?? 0) > 1400 || (sp > 0 && sp < .9); // fresh ones are back in the pan after a moment
      v.pan.eggs.children.forEach((c, i) => { c.position.y = .01 + Math.abs(Math.sin(now / 90 + i * 2)) * .004; }); // sizzling
    }
    const chiliOn = al && aw === 'chili' && !v.flame?.gun.visible; // 24.11.2026: the flamethrower also hangs on the back / in the hand while it does not burn
    if (chiliOn && !v.chiliH) { const m = chiliThrower(); m.position.set(.2, .74, .3); v.g.add(m); v.chiliH = m; }
    if (v.chiliH) v.chiliH.visible = chiliOn;
    const slingOn = al && aw === 'sling';
    if (slingOn && !v.sling) { const m = eggSling(); m.g.position.set(.16, .98, .3); v.g.add(m.g); v.sling = m; }
    if (v.sling) {
      v.sling.g.visible = slingOn;
      // shot: the band snaps forward (egg gone), wobbles between the tips, then a new egg goes in and is drawn back
      const k = (performance.now() - (v.slingT ?? -1e4)) / 1000, S = v.sling;
      if (k < .07) { S.setPull(1 - k / .07); S.egg.visible = false; }
      else if (k < .35) { S.setPull(0, Math.sin(k * 60) * (1 - k / .35)); S.egg.visible = false; }
      else if (k < .6) { S.setPull((k - .35) / .25); S.egg.visible = true; }
      else { S.setPull(1); S.egg.visible = true; }
      S.anim.rotation.x = k < .3 ? -Math.sin(k / .3 * Math.PI) * .15 : 0; // little kick of the fork
    }
    // 25.11.2026 Werkbank-Techtree: Erbsenpistole (slide blows back, the pea in the muzzle is gone for a moment), Weizen-Schrotflinte
    // (berry gun with golden grains + wheat ears), Steinkohle (a cabbage in the hand, pressed down onto the ground with every post)
    const peaOn = al && aw === 'pea';
    if (peaOn && !v.pea) { const m = peaPistol(); m.g.position.set(.2, .9, .3); v.g.add(m.g); v.pea = m; }
    if (v.pea) {
      v.pea.g.visible = peaOn;
      const r = Math.max(0, 1 - (performance.now() - (v.peaT ?? -1e4)) / 250);
      v.pea.slide.position.z = -Math.min(1, r * 2) * .035; v.pea.anim.rotation.x = -r * .25; v.pea.anim.position.z = -r * .05; v.pea.loaded.visible = r < .3;
    }
    const wsOn = al && aw === 'wshot';
    if (wsOn && !v.wgun) { const m = wheatShotgun(); m.g.position.set(.2, .78, .22); v.g.add(m.g); v.wgun = m; }
    if (v.wgun) { v.wgun.g.visible = wsOn; v.wgun.anim.position.z = -v.recoil * .5; v.wgun.anim.rotation.x = -v.recoil * 2; }
    const wallOn = al && aw === 'wall';
    if (wallOn && !v.wallH) { const c = cabHeld(); c.scale.setScalar(.8); c.position.set(.25, .86, .24); v.g.add(c); v.wallH = c; }
    if (v.wallH) {
      v.wallH.visible = wallOn;
      const k = (performance.now() - (v.wallT ?? -1e4)) / 1000, d = k < .3 ? Math.sin(k / .3 * Math.PI) : 0; // set down: a quick dip forward
      v.wallH.position.set(.25, .86 - d * .3, .24 + d * .12); v.wallH.rotation.x = d * .6;
    }
    if (v.sack) { v.sack.visible = sackOn; const sp = v.s.sp || 0; v.sack.rotation.z = sp > 0 ? -Math.sin(sp * Math.PI) * 1.3 : lerp(v.sack.rotation.z, Math.sin(performance.now() / 260) * .06, .2); v.sack.position.x = .26 + (sp > 0 ? Math.sin(sp * Math.PI) * .22 : 0); }
  }
  /** asparagus crossbow in the hand: wooden stock, asparagus bow, string, an asparagus bolt loaded on top */
  private animXbow(v: PView) {
    const on = !!v.s.xb && !!v.s.al;
    if (!on && !v.xbow) return;
    if (!v.xbow) { // walnut crossbow with bundled asparagus limbs (arsenal.ts)
      const { g, bolt } = aspCrossbow();
      v.g.add(g); g.position.set(.2, .78, .22);
      v.xbow = { g, bolt };
    }
    const X = v.xbow; X.g.visible = on; if (!on) return;
    X.bolt.visible = v.recoil < .04; // bolt gone right after the shot, reloaded before the next one
    X.g.position.z = .22 - v.recoil * .5; X.g.rotation.x = -v.recoil * 1.2;
  }
  /** flamethrower: chili-shaped nozzle at the hand, shader flame (flame.ts), embers, light; start burst / roar loop / tail sounds */
  private animFlame(v: PView, dt: number) {
    const s = v.s, playing = !!this.snap && this.snap.ph === 'play' && (this.snap.ts ?? 1) > .5;
    const on = !!s.fo && !!s.al && playing;
    if (!on && !v.flame) return;
    if (!v.flame) {
      const fx = makeFlame(); this.dyn.add(fx.g);
      const gun = chiliThrower(); // chili-pod flamethrower pointing along +z (arsenal.ts)
      this.dyn.add(gun);
      v.flame = { fx, gun, ang: s.fa, was: false };
    }
    const F = v.flame;
    if (on !== F.was) { // ignition / tail
      F.was = on;
      sfx(on ? 'weapons.chiliStart' : 'weapons.chiliEnd', v.x, v.z, s.id === this.me ? 1 : .7);
    }
    loopSfx('flame' + s.id, 'weapons.chiliLoop', on, v.x, v.z);
    F.ang = this.smooth ? lerpAngle(F.ang, s.fa, Math.min(1, dt * 20)) : s.fa;
    const a = F.ang, dx = Math.sin(a), dz = Math.cos(a), r = s.fr || 3.5, half0 = Math.min(Math.PI, (s.fc || 30) * Math.PI / 360);
    F.gun.visible = !!s.al && (on || F.fx.power > .05);
    F.gun.position.set(v.x + dx * .32, .72, v.z + dz * .32); F.gun.rotation.set(0, a, 0);
    F.fx.g.position.set(v.x + dx * .4, 0, v.z + dz * .4); F.fx.g.rotation.y = a;
    updateFlame(F.fx, dt, s.fc || 30, r, on, performance.now() / 1000);
    if (!on) return;
    // the ground under the flame starts to glow (and cools down slowly, see GroundHeat)
    v.heatT = (v.heatT || 0) - dt;
    while (v.heatT <= 0) {
      v.heatT += .045;
      const b = a + rand(-half0, half0) * .9, d = rand(.35, 1) * r * F.fx.power;
      const hx = v.x + dx * .4 + Math.sin(b) * d, hz = v.z + dz * .4 + Math.cos(b) * d;
      if (hypot(hx, hz) < (this.cfg.arena.radius + 1)) this.heat.add(hx, hz, rand(.3, .5) + d * .08);
    }
    this.fire.emit(dt, v.x + dx * .45, v.z + dz * .45, a, half0, r, F.fx.power);
    // a few embers drift out of the flame and rise
    const half = Math.min(Math.PI, (s.fc || 30) * Math.PI / 360);
    if (Math.random() < dt * 40) {
      const b = a + rand(-half, half) * .8, d = rand(.3, 1) * r;
      PART.spawn(V(v.x + Math.sin(b) * d, rand(.4, .9), v.z + Math.cos(b) * d), V(Math.sin(b) * rand(.5, 1.5), rand(.6, 1.6), Math.cos(b) * rand(.5, 1.5)), Math.random() < .5 ? 0xff8a20 : 0xffc040, rand(.04, .08), rand(.5, 1), { drag: 1, a: .9 });
    }
  }
  private animEnemy(v: EView, dt: number, k: number, now: number) {
    const e = v.s, fl = e[7];
    v.x = lerp(v.x, e[2], k); v.z = lerp(v.z, e[3], k);
    if (fl & EF.leave) { // wave over: walks off and shrinks away during the last 0.8 s of waves.leaveTime
      const u = v as any; u.base ??= v.g.scale.x; u.leaveT = (u.leaveT ?? 0) + dt;
      const L = this.cfg.waves.leaveTime ?? 3, f = clamp(1 - (u.leaveT - (L - .8)) / .8, 0, 1);
      v.g.scale.setScalar(u.base * (.15 + .85 * f * f));
    }
    const sq = v.type === 'squirrel', hy = sq ? (this.smooth ? lerp(v.g.position.y, e[10], k) : e[10]) : 0;
    const rf = this.rise.get(e[0]); // 29.11.2026 climbing up out of a rift / a Schlucht: comes from below
    v.g.position.set(v.x, hy - (rf === undefined ? 0 : (1 - rf) * (1 - rf) * (this.cfg.chasms?.emerge?.depth ?? 1.6)), v.z);
    v.g.rotation.y = lerpAngle(v.g.rotation.y, e[4], .2);
    const stun = fl & EF.stun, air = !!(fl & EF.air), H = this.cfg.enemies.hedgehog, TA = this.cfg.enemies.toad.airShare ?? .5;
    // toad crouch: flattens shortly before the jump to gather momentum, short landing squash (23.11.2026)
    let crouch = 0;
    // hedgehog puff 0..1: jerky puff up, slow contraction
    let puff: number | undefined;
    if (v.type === 'hedgehog') { const up = (H.puffUp ?? .12) / (H.puffEvery || 2), ph = e[9], k2 = ph < up ? ph / up : 1 - (ph - up) / (1 - up); puff = ph < up ? k2 : k2 * k2; }
    // rig animation (gait, idle, attack, hit, stun) driven by the snapshot
    v.P.body.position.set(0, 0, 0); v.P.body.rotation.set(0, 0, 0); // baked motion (herd.ts): only the extra offsets below go on the body
    const tongue = v.type === 'toad' && fl & EF.tongue ? e[10] : 0;
    if (v.P.tongue) { v.P.tongue.visible = tongue > 0; (v.P.tongue.userData.len as THREE.Object3D).scale.set(1, 1, Math.max(.01, tongue)); }
    const iceStill = !!this._bfx && this._bfx.iced > .3 && !!(fl & EF.frozen) && !(fl & EF.boss); // 29.11.2026 frozen ground: animals stand still mid-motion
    if (!iceStill) v.st.step(v.type, this.herd.baked(v.key), {
      x: v.x, z: v.z, yaw: v.g.rotation.y, dt, now, stun: !!stun, flee: !!(fl & EF.flee), flash: !!(fl & EF.flash), lunge: !!(fl & EF.lunge), carry: e[8].length,
      air: v.type === 'toad' ? (air ? clamp(e[9] / TA, 0, 1) : 0) : sq ? e[10] / ((this.cfg.enemies.squirrel?.hopHeight ?? .22) || .22) : 0,
      climb: sq && e[9] === 1, windup: fl & EF.windup ? e[9] : 0, charge: !!(fl & EF.charge), puff,
      surge: v.type === 'stump' && !(fl & EF.boss) ? e[9] : undefined,
      tongue: v.type === 'toad' && fl & EF.tongue ? e[10] : 0, rear: fl & EF.boss && (e[9] === 1 || (e[9] === 5 && this.bossKind(v.type) === 'frost')) ? clamp(e[10] * 3, 0, 1) : 0,
    });
    v.P.stars.visible = !!stun; if (stun) v.P.stars.rotation.y += dt * 6;
    { // Dornenfessel: a thorny vine wraps twice around the animal (23.11.2026)
      const u = v as any, on = !!(fl & EF.thorn);
      if (on && !u.thorn) { u.thorn = thornWrap(); const R = this.cfg.enemies[v.type as EnemyType].radius; u.thorn.scale.set(R * 1.25, R * 1.7, R * 1.25); u.thorn.position.y = R * .35; v.g.add(u.thorn); u.thornK = 0; }
      if (u.thorn) { u.thornK = clamp(u.thornK + (on ? dt * 5 : -dt * 3), 0, 1); u.thorn.visible = u.thornK > 0; u.thorn.rotation.y += dt * .6; const k = u.thornK; u.thorn.children[0].scale.set(1, k, 1); }
    }
    if (v.type === 'toad') {
      const ph = e[9];
      v.P.body.position.y += air ? Math.sin(ph / TA * Math.PI) * 1.375 : 0; // 2.5x as high as before (.55)
      if (!air && !stun) { const pre = (ph - .86) / .14, land = (ph - TA) / .08; crouch = pre > 0 ? Math.sin(Math.min(1, pre) * Math.PI / 2) : land > 0 && land < 1 ? Math.sin(land * Math.PI) * .5 : 0; }
      for (const m of v.P.mats) m.opacity = air ? .4 : 1;
      if (!air && Math.random() < dt * 3) PART.spawn(V(v.x + rand(-.25, .25), rand(.15, .4), v.z + rand(-.25, .25)), V(0, .5, 0), 0xb0d4ff, rand(.05, .08), .5, { a: .6 }); // faint shimmer while sitting
    }
    if (v.type === 'hedgehog') { // the spines flash once per puff
      const ph = e[9];
      v.P.puff!.scale.setScalar(1 + (H.puffScale ?? .3) * (puff ?? 0));
      v.P.spines!.emissiveIntensity = ph < .15 ? (1 - ph / .15) * 1.6 : 0;
      if (v.ph !== undefined && ph < v.ph - .3) { burst(V(v.x, .35, v.z), v.key === 'f_qualle' ? 0xffa040 : 0xfff0c0, 10, 1.6, .07, .25); decal(v.x, v.z, 0xffe0a0, .3, .25, { ring: true, add: true, grow: (H.radius * (1 + (H.puffScale ?? .3)) + (H.puffRadius ?? .5)) * v.g.scale.x, op: .5 }); }
      v.ph = ph;
    }
    if (v.type === 'sheep') {
      const wind = !!(fl & EF.windup);
      v.P.body.position.x += wind ? Math.sin(now * 40) * .03 * e[9] : 0;
      v.P.eyes!.forEach(m => (m.material as THREE.MeshBasicMaterial).color.setRGB(1, wind ? 1 - e[9] : 1, wind ? 1 - e[9] : 1));
      if (wind) {
        if (!v.ind) { v.ind = new THREE.Mesh(GEO.plane, addMat(0xff4030, 0)); v.ind.rotation.x = -Math.PI / 2; this.dyn.add(v.ind); }
        const a = e[10], dx = Math.sin(a), dz = Math.cos(a);
        v.ind.visible = true; v.ind.scale.set(.6, 7, 1); (v.ind.material as THREE.MeshBasicMaterial).opacity = .08 + e[9] * .25;
        v.ind.position.set(v.x + dx * 3.5, .05, v.z + dz * 3.5); v.ind.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz));
        if (Math.random() < .3) PART.spawn(V(v.x + rand(-.2, .2), .05, v.z + rand(-.2, .2)), V(rand(-.5, .5), .8, rand(-.5, .5)), 0x8a7050, .25, .5, { a: .5 });
      } else if (v.ind) v.ind.visible = false;
      const sk = e[6]; v.P.shield!.visible = sk > 0; ((v.P.shield!.material as THREE.ShaderMaterial).uniforms.uStr.value = .1 + Math.max(0, sk) * .22); // faint shield, no bloom
    }
    // punch squash
    v.squash = Math.max(0, v.squash - dt); const q = v.squash / .14;
    v.P.body.scale.set(1 + q * .25 + crouch * .22, 1 - q * .3 - crouch * .38, 1 + q * .25 + crouch * .22);
    const bleedGlow = fl & EF.bleed ? (.5 + .5 * Math.sin(now * 12)) * .9 : 0;
    if (fl & EF.boss && this.bossKind(v.type)) { this.animBoss(v, dt, now); return; } // 29.11.2026 frost / earth boss
    if (fl & EF.boss && e[9] === 1) { // boss charging: shakes and glows violet
      v.P.body.position.x += Math.sin(now * 45) * .04 * e[10]; for (const m of v.P.mats) m.emissive.setRGB(.25 * e[10], .1 * e[10], .5 * e[10]);
      if (Math.random() < .4) PART.spawn(V(v.x + rand(-.6, .6), rand(.3, 1.2), v.z + rand(-.6, .6)), V(0, .8, 0), 0x8a4cff, .2, .5); return;
    }
    const burning = fl & EF.burn, fire = burning ? .5 + .3 * Math.sin(now * 23 + e[0]) + .15 * Math.sin(now * 37) : 0;
    // toad: glows brighter and shimmers while sitting, the glow goes out when it jumps off
    const tg = v.type === 'toad' && !(fl & EF.air) ? (.22 + .1 * Math.sin(now * 17 + e[0]) + .06 * Math.sin(now * 29)) * Math.min(1, (e[9] - TA) * 12) * .5 : 0;
    if (fl & EF.frozen) { // frozen by a blueberry: icy blue, sparkles
      for (const m of v.P.mats) m.emissive.setRGB(.18, .38, .62);
      if (Math.random() < dt * 8) PART.spawn(V(v.x + rand(-.25, .25), rand(.2, .6), v.z + rand(-.25, .25)), V(0, .3, 0), 0xc8f0ff, .07, .5);
      return;
    }
    for (const m of v.P.mats) { if (fl & EF.flash) m.emissive.setRGB(.42, .42, .42); else if (burning) m.emissive.setRGB(fire * .55, fire * .16, 0); else m.emissive.setRGB(bleedGlow + tg * .2, tg * .5, bleedGlow * .05 + tg); }
    if (burning && Math.random() < dt * 9) { const sc = v.g.scale.x; this.fire.burn(v.x, .35 * sc, v.z, sc); }
    if (burning && Math.random() < dt * 14) { const sc = v.g.scale.x; PART.spawn(V(v.x + rand(-.2, .2) * sc, rand(.3, .6) * sc, v.z + rand(-.2, .2) * sc), V(rand(-.15, .15), rand(1, 1.8), rand(-.15, .15)), Math.random() < .5 ? 0xff7a18 : 0xffc040, rand(.16, .26) * sc, rand(.3, .5), { s1: .05, a: .9 }); }
    if (fl & EF.poison) { // poisoned: cabbage = sickly green, egg (Eierschleuder) = sulphur yellow; shimmer and rising bubbles
      const sc = v.g.scale.x, pg = .18 + .1 * Math.sin(now * 9 + e[0]), y = !!(fl & EF.sulfur);
      if (!burning && !(fl & EF.flash)) for (const m of v.P.mats) y ? m.emissive.setRGB(pg, pg * .85, 0) : m.emissive.setRGB(pg * .35, pg, pg * .1);
      if (Math.random() < dt * 10) PART.spawn(V(v.x + rand(-.22, .22) * sc, rand(.25, .65) * sc, v.z + rand(-.22, .22) * sc), V(rand(-.1, .1), rand(.4, .8), rand(-.1, .1)), Math.random() < .6 ? (y ? 0xffd000 : 0x7dff4a) : (y ? 0xc8a800 : 0xb8f070), rand(.06, .12) * sc, rand(.4, .7), { a: .8 });
    }
    if (fl & EF.shock) { // under current: white-yellow crackle around the body
      const sc = v.g.scale.x; if (Math.random() < dt * 22) PART.spawn(V(v.x + rand(-.25, .25) * sc, rand(.2, .7) * sc, v.z + rand(-.25, .25) * sc), V(rand(-1.2, 1.2), rand(-.2, 1.2), rand(-1.2, 1.2)), Math.random() < .5 ? 0xfff6c0 : 0x9fd0ff, rand(.04, .08), rand(.08, .16), { a: 1 });
      if (!burning) for (const m of v.P.mats) m.emissive.setRGB(.25 + .2 * Math.random(), .25 + .2 * Math.random(), .12);
    }
    // health bar only while hurt (25.11.2026 Basti), all bars in one instanced draw call (core.ts enemyBars)
    if ((fl & EF.bar) && (e[5] < .999 || (e[6] >= 0 && e[6] < .999)))
      enemyBars.add(v.x, (v.type === 'toad' || v.type === 'squirrel' ? .85 : v.type === 'stump' ? 2.95 : 1.05) + hy, v.z, v.elite || v.type === 'stump' ? 1 : .6, v.elite ? .12 : .07, e[5], e[6], 0xd23a2e);
  }
  /** 29.11.2026 frost Umärmling / Erdpilz: glow while winding up, ice / dirt particles, the Erdpilz tips over and rolls as a log */
  private animBoss(v: EView, dt: number, now: number) {
    const e = v.s, a = e[9], p = e[10], kind = this.bossKind(v.type), sc = v.g.scale.x, u = v as any, fl = e[7];
    const glow = (r: number, g: number, b: number) => { for (const m of v.P.mats) m.emissive.setRGB(r, g, b); };
    const flash = fl & EF.flash ? .35 : 0;
    if (kind === 'frost') {
      const wind = a === 1 || a === 5 ? p : 0;
      if (wind) v.P.body.position.x += Math.sin(now * 45) * .04 * wind;
      const pulse = .5 + .5 * Math.sin(now * 6);
      glow(flash + .04 + .1 * wind, flash + .12 + .3 * wind + .04 * pulse, flash + .26 + .55 * wind + .06 * pulse);
      if (wind && Math.random() < dt * (a === 5 ? 40 : 18)) { const b = rand(0, 7), r = rand(.6, 1.6) * sc * .5; PART.spawn(V(v.x + Math.cos(b) * r, rand(.2, .6), v.z + Math.sin(b) * r), V(-Math.cos(b) * .8, rand(.8, 1.8), -Math.sin(b) * .8), Math.random() < .5 ? 0xe8f8ff : 0x6ac8ff, rand(.1, .2), .6, { a: .9 }); }
      if (a === 3 && Math.random() < dt * 20) PART.spawn(V(v.x + rand(-.5, .5), rand(.5, 1.5) * sc * .5, v.z + rand(-.5, .5)), V(rand(-2, 2), .4, rand(-2, 2)), 0xd8f2ff, .12, .4); // spin: frost spray
      if (a === 6 && Math.random() < dt * 60) PART.spawn(V(v.x + rand(-.4, .4) * sc, rand(.1, .5) * sc, v.z + rand(-.4, .4) * sc), V(rand(-.3, .3), rand(.2, .8), rand(-.3, .3)), Math.random() < .5 ? 0xffffff : 0x8fd4ff, rand(.14, .26), .5, { a: .9, s1: .05 }); // ram: ice trail
      if (Math.random() < dt * 4) PART.spawn(V(v.x + rand(-.5, .5) * sc * .5, rand(.8, 1.4) * sc * .5, v.z + rand(-.5, .5) * sc * .5), V(0, -.2, 0), 0xe8f8ff, .06, 1.2, { a: .8 }); // cold breath, always
    } else {
      const wind = a === 1 ? p : 0;
      if (wind) v.P.body.position.x += Math.sin(now * 40) * .05 * wind;
      glow(flash + .12 * wind + .03, flash + .06 * wind + .015, flash);
      if (wind && Math.random() < dt * 20) PART.spawn(V(v.x + rand(-.6, .6) * sc * .5, .1, v.z + rand(-.6, .6) * sc * .5), V(rand(-.4, .4), rand(.6, 1.4), rand(-.4, .4)), Math.random() < .5 ? 0xd99a3a : 0x5a3a1c, rand(.08, .16), .5, { g: 4 });
      // log roll: tips over sideways (lies across the way it rolls), spins with the distance it travels
      const tipT = a === 2 ? p : a === 6 || a === 7 ? 1 : 0;
      u.tip = a === 2 ? p : lerp(u.tip ?? 0, tipT, 1 - Math.exp(-dt * 8));
      const ox = u.lx ?? v.x, oz = u.lz ?? v.z; u.lx = v.x; u.lz = v.z;
      const h = v.P.a.h || 2.4, rr = Math.max(.35, h * .2);
      if (a === 6) u.roll = (u.roll ?? 0) + hypot(v.x - ox, v.z - oz) / (rr * sc);
      else u.roll = lerp(u.roll ?? 0, Math.round((u.roll ?? 0) / Math.PI) * Math.PI, 1 - Math.exp(-dt * 6));
      const t = u.tip;
      if (t > .001) { v.P.body.rotation.set(u.roll * t, 0, t * Math.PI / 2); v.P.body.position.x += t * h * .5; v.P.body.position.y += t * rr; }
      if (a === 6 && Math.random() < dt * 40) PART.spawn(V(v.x + rand(-1, 1) * sc * .6, .1, v.z + rand(-1, 1) * sc * .6), V(rand(-1, 1), rand(.5, 1.5), rand(-1, 1)), Math.random() < .6 ? 0x6a4a28 : 0xa8865a, rand(.15, .3), .6, { a: .6, g: 3 });
    }
    if ((fl & EF.bar) && e[5] < .999) enemyBars.add(v.x, (v.P.a.h || 1) * sc + .35, v.z, 1.6, .14, e[5], e[6], 0xd23a2e);
  }
  private shrooms() {
    if (!this.shroomPool) { this.shroomPool = new ShroomPool(scene, this.cfg.mushrooms?.life ?? 120); this.shroomPool.sparkle = (x, y, z, c) => PART.spawn(V(x, y, z), V(0, .25, 0), c, .05, .7, { a: .8 }); }
    return this.shroomPool;
  }
  /** 29.11.2026 the building a player works at (bw 3): its slot comes with the snapshot, the composter as fallback */
  private workField(s: { ws?: number }) { const f = s.ws !== undefined && s.ws >= 0 ? this.fields.get(s.ws) : undefined; return f && f.alive ? f : this.compField(); }
  private compField() { for (const v of this.fields.values()) if (v.ftype === 'compost' && v.alive) return v; return null; }
  private compBusy(v: FieldView) { void v; return !!this.snap?.pl.some(p => p.bw === 3 && p.al); }
  /** 27.11.2026 chips in the world (no text): over the composter the fertilizer in work with its mushrooms (have / need) and the
   *  bar; over the chest its Ausbau bar while someone works on it or stands next to it */
  private updateChips(dt: number) {
    const s = this.snap, me = this.players.get(this.me), cfg = this.cfg, T = cfg.research?.trees ?? [];
    this.chestUpT = Math.max(0, this.chestUpT - dt);
    // composter
    const cf = s && cfg.compost && cfg.compost.mode !== 'soil' && !this.placing && s.ph === 'play' ? this.compField() : null, ti = s?.rs?.[6] ?? -1, tree = T[ti];
    const nearC = !!cf && !!me && hypot(me.x - cf.x, me.z - cf.z) < 4.5;
    const pc = cf && tree && nearC ? this.worldScreen(cf.x, 2.05, cf.z) : null;
    if (pc && s && tree) {
      if (!this.compEl) { this.compEl = document.createElement('div'); this.compEl.className = 'wchip comp'; this.dmgLayer.appendChild(this.compEl); }
      const el = this.compEl, R = fertRecipe(cfg, tree.id), st = s.sm ?? [], key = tree.id + '|' + R.map(([i, n]) => (st[i] ?? 0) + '/' + n).join(',');
      if (el.dataset.k !== key) {
        el.dataset.k = key;
        el.innerHTML = `<span class="fi">${fruitIcon(tree.icon)}<i>${mini('fert')}</i></span>` + R.map(([i, n]) => `<span class="m${(st[i] ?? 0) >= n ? ' ok' : ''}"><i>${mushIcon(MUSHROOMS[i])}</i>${Math.min(st[i] ?? 0, 99)}/${n}</span>`).join('') + '<s><u></u></s>';
      }
      (el.querySelector('u') as HTMLElement).style.width = ((s.rs?.[7] ?? 0) * 100).toFixed(1) + '%';
      el.style.transform = `translate(${pc.x.toFixed(1)}px,${pc.y.toFixed(1)}px) translate(-50%,-100%)`;
    } else if (this.compEl) { this.compEl.remove(); this.compEl = null; }
    // 28.11.2026 wild mushrooms being picked: a mini bar over each
    const shSeen = new Set<number>();
    if (s?.sh && s.ph === 'play' && !this.placing) for (const r of s.sh) {
      if (!(r[5] > 0)) continue; const p = this.worldScreen(r[2], .75, r[3]); if (!p) continue;
      shSeen.add(r[0]); let el = this.shBars.get(r[0]);
      if (!el) { el = document.createElement('div'); el.className = 'wchip shBar'; el.innerHTML = '<s><u></u></s>'; this.dmgLayer.appendChild(el); this.shBars.set(r[0], el); }
      (el.firstChild!.firstChild as HTMLElement).style.width = (Math.min(1, r[5]) * 100).toFixed(1) + '%';
      el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`;
    }
    for (const [k, el] of this.shBars) if (!shSeen.has(k)) { el.remove(); this.shBars.delete(k); }
    // chest Ausbau
    const cv = s?.cv, up = cv ? cv[3] ?? -1 : -1, full = !!cv && cv[0] >= cv[1];
    const nearK = !!me && hypot(me.x, me.z) < 2.6, busy = !!s?.pl.some(p => p.bw === 2 && p.al);
    const pk = cv && up >= 0 && s!.ph === 'play' && !this.placing && (this.chestUpT > 0 || (full && (nearK || busy))) ? this.worldScreen(0, 1.75, 0) : null;
    if (pk && cv) {
      if (!this.chestEl) { this.chestEl = document.createElement('div'); this.chestEl.className = 'wchip chestUp'; this.dmgLayer.appendChild(this.chestEl); }
      const el = this.chestEl, key = String(cv[2]);
      if (el.dataset.k !== key) { el.dataset.k = key; el.innerHTML = `<i>${mini('chest')}</i><s><u></u></s><span>+${Math.round((cfg.chest?.upgrade?.step ?? .25) * 100)} %</span>`; }
      (el.querySelector('u') as HTMLElement).style.width = (up * 100).toFixed(1) + '%';
      el.style.transform = `translate(${pk.x.toFixed(1)}px,${pk.y.toFixed(1)}px) translate(-50%,-100%)`;
    } else if (this.chestEl) { this.chestEl.remove(); this.chestEl = null; }
  }
  /** Saftpresse: one thin bar per berry that was pressed, with its debuff icon; the bar being filled right now glows */
  private updatePress(dt: number) {
    const jc = this.snap?.jc, seen = new Set<number>(), now = performance.now() / 1000; void dt;
    if (jc) {
      for (let i = 0; i < BERRIES.length; i++) { if (this.jcPrev.length && jc[i * 2] !== this.jcPrev[i * 2]) this.jcOn[i] = now; }
      this.jcPrev = jc.slice();
      const step = (this.cfg.juice?.step ?? .01) * 100;
      for (const [slot, v] of this.fields) {
        if (v.ftype !== 'press' || !v.alive || this.placing) continue;
        const rows = BERRIES.map((b, i) => ({ b, i, w: jc[i * 2], lv: jc[i * 2 + 1] })).filter(o => o.w > 0 || o.lv > 0);
        const p = rows.length ? this.worldScreen(v.x, 1.75, v.z) : null; if (!p) continue;
        seen.add(slot);
        let el = this.pressEls.get(slot);
        if (!el) { el = document.createElement('div'); el.className = 'pressBars'; this.dmgLayer.appendChild(el); this.pressEls.set(slot, el); }
        const key = rows.map(o => o.b + o.lv).join(',');
        if (el.dataset.k !== key) {
          el.dataset.k = key;
          el.innerHTML = rows.map(o => `<div class="pb jb-${o.b}" data-b="${o.i}"><i>${mini(DEBUFF_ICON[o.b])}</i><s><u></u></s><em>${o.lv ? '+' + Math.round(o.lv * step) + ' %' : ''}</em></div>`).join('');
        }
        for (const o of rows) {
          const r = el.querySelector(`[data-b="${o.i}"]`) as HTMLElement | null; if (!r) continue;
          (r.querySelector('u') as HTMLElement).style.width = (o.w * 100).toFixed(1) + '%';
          r.classList.toggle('on', now - this.jcOn[o.i] < .6);
        }
        el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`;
      }
    }
    for (const [k, el] of this.pressEls) if (!seen.has(k)) { el.remove(); this.pressEls.delete(k); }
    const w = innerWidth, h = innerHeight, tv = V();
    for (let i = this.juiceTxt.length - 1; i >= 0; i--) {
      const n = this.juiceTxt[i]; n.t += dt; if (n.t > 2.2) { n.el.remove(); this.juiceTxt.splice(i, 1); continue; }
      tv.copy(n.p); tv.project(camera);
      const rise = 58 + 60 * (1 - Math.pow(1 - Math.min(1, n.t / 2.2), 2)); // starts just above the bars of the press
      n.el.style.transform = `translate(${((tv.x * .5 + .5) * w).toFixed(1)}px,${((-tv.y * .5 + .5) * h - rise).toFixed(1)}px) translate(-50%,-50%) scale(${n.t < .15 ? .5 + n.t / .15 * .5 : 1})`;
      n.el.style.opacity = String(n.t < 1.5 ? 1 : 1 - (n.t - 1.5) / .7);
    }
  }
  private updateNums(dt: number) {
    const w = innerWidth, h = innerHeight, tv = V();
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt; if (n.t > .8) { n.el.remove(); this.nums.splice(i, 1); continue; }
      tv.copy(n.p); tv.y += n.t * 1.2; tv.project(camera);
      n.el.style.transform = `translate(${(tv.x * .5 + .5) * w}px,${(-tv.y * .5 + .5) * h}px) translate(-50%,-50%) scale(${n.t < .1 ? .6 + n.t * 4 : 1})`;
      n.el.style.opacity = String(n.t < .55 ? 1 : 1 - (n.t - .55) / .25);
    }
  }
  private updateAim() {
    for (const k in this.aimInd) this.aimInd[k].visible = false;
    const me = this.players.get(this.me), a = this.localAim;
    if (!me || !me.s.al || !a.show || !a.weapon || !this.snap) return;
    const w = a.weapon, ang = Math.atan2(a.x, a.z), px = me.x, pz = me.z, priv = this.snap.me[this.me];
    const rng = (id: SkillId) => priv ? priv.rg[SKILLS.indexOf(id)] : 1;
    const cid = w !== 'rake' && priv ? comboOf(priv.cb?.[SKILLS.indexOf(w)] ?? -1) : '';
    if (cid === 'chilight') { // lightning wave: long strip as wide as the wave
      const m = this.aimInd.asp, r = rng('chili'), C = this.cfg.combos!.list.chilight;
      m.visible = true; m.scale.set(C.width, r, 1); m.position.set(px + a.x * r / 2, .045, pz + a.z * r / 2); m.rotation.set(-Math.PI / 2, 0, ang + Math.PI); return;
    }
    if (w === 'rake' || w === 'cran' || w === 'blue') {
      const m = this.aimInd[w === 'blue' ? 'cran' : w], r = w === 'rake' ? (priv?.rr || this.cfg.rake.range) : rng(w);
      if (w === 'rake') return; // no marker: the scratches of the stroke show where the rake worked
      m.visible = true; m.scale.set(r, 1, r); m.position.set(px, .045, pz); m.rotation.y = ang;
    } else if (w === 'asp' || w === 'lemon' || w === 'wheat') {
      const m = this.aimInd.asp, r = rng(w);
      m.visible = true; m.scale.set(.12, r, 1); m.position.set(px + a.x * r / 2, .045, pz + a.z * r / 2); m.rotation.set(-Math.PI / 2, 0, ang + Math.PI);
    } else if (w === 'chili') { // whole swept area (sweep + flame width), a full circle once it spins
      const m = this.aimInd.chili, arc = Math.min(359.9, (me.s.fw || 40) + (me.s.fc || 30));
      if (m.userData.arc !== arc) { m.userData.arc = arc; m.geometry.dispose(); m.geometry = sectorGeo(1, arc * Math.PI / 180, 32); }
      const r = me.s.fr || rng('chili'); m.visible = true; m.scale.set(r, 1, r); m.position.set(px, .045, pz); m.rotation.y = ang;
    } else if (w === 'cab' && !cid) { // cabbage mine: blast radius right under the player
      const m = this.aimInd.cab; m.visible = true; m.scale.setScalar(rng('cab')); m.position.set(px, .045, pz);
    } else if (w === 'cab') {
      // charged throw: the marker walks out from throwMin to the max distance while the charge fills
      const C = this.cfg.skills.cab, max = cid ? this.cfg.combos!.list[cid].throwDistance ?? C.throwMax : C.throwMax, mn = Math.min(C.throwMin, max);
      const d = mn + (max - mn) * Math.max(0, Math.min(1, me.s.ch ?? 0));
      const m = this.aimInd.cab;
      m.visible = true; m.scale.setScalar(rng('cab')); m.position.set(px + a.x * d, .045, pz + a.z * d);
    }
  }

  /** weapon test room: bare earth, player on the left side of the screen */
  sandbox = false; sbSheet = false;
  setSandbox(on: boolean) { this.sandbox = on; setBareRoom(on); }
  private camX = 0; private camZ = 0;
  private updateCamera(dt: number) {
    const portrait = innerHeight > innerWidth;
    const z = this.zoom, off = V(0, (portrait ? 18 : 13.5) * z, (portrait ? 11.6 : 9.3) * z);
    if (this.me < 0 && !this.sandbox) { // menus: slow cinematic orbit around the garden, low angle; garden sits left of the menu
      const t = performance.now() / 1000 * .03 + .7, R = portrait ? 14 : 10.8, H = portrait ? 8.5 : 4.4;
      camera.position.set(Math.sin(t) * R, H + Math.sin(t * 2.3) * .25, Math.cos(t) * R);
      const sh = portrait ? 0 : .6;
      camera.lookAt(Math.cos(t) * sh, portrait ? -1.5 : .7, -Math.sin(t) * sh);
      gardenLight.position.set(0, 6, 1); torch.position.set(0, 3, .6);
      moon.position.set(camera.position.x - 9, 18, camera.position.z - 2); moon.target.position.set(camera.position.x, 0, camera.position.z - 8);
      return;
    }
    const me = this.players.get(this.me);
    let tx = me ? me.x : 0, tz = me ? me.z : 0;
    if (DBG_CAM) { tx = DBG_CAM[0]; tz = DBG_CAM[1]; } // dev only: ?cam=x,z looks at that spot (screenshots)
    let follow = .92;
    if (this.sandbox) { // look a bit to the right of the player, so the room in front of him (where enemies come from) is in view
      const halfW = off.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
      tx += Math.min(9, halfW * .48); follow = 1;
      if (this.sbSheet && portrait) tz += off.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * .62; // settings sheet covers the lower half: player moves up
    }
    this.camX = lerp(this.camX, tx * follow, 1 - Math.pow(.001, dt)); this.camZ = lerp(this.camZ, tz * .92 + (portrait ? 0 : .6), 1 - Math.pow(.001, dt));
    this.shake = Math.max(0, this.shake - dt * 1.2);
    const sx = this.shake ? rand(-1, 1) * this.shake * .5 : 0, sz = this.shake ? rand(-1, 1) * this.shake * .5 : 0;
    // build mode: blend to a top-down view of the whole garden
    this.placeT = clamp(this.placeT + (this.placing ? dt : -dt) * 3, 0, 1);
    const k = this.placeT * this.placeT * (3 - 2 * this.placeT);
    const forestIn = (s: Slot, i: number) => this.free && this.tool !== 'build' ? this.fields.has(i) : !!this.placing && slotFits(this.cfg, s, this.placing);
    const ext = this.slots.filter((s, i) => !s.forest || forestIn(s, i)).reduce((m, s) => Math.max(m, hypot(s.x, s.z)), 0) + hexR(this.cfg) + .8;
    // Cheat build mode: frame the garden in the part of the screen the build bar leaves free (in = px covered top / right / bottom)
    const In = this.inset, Wp = innerWidth, Hp = innerHeight, aw = Math.max(80, Wp - In.r), ah = Math.max(80, Hp - In.t - In.b);
    const hh0 = ext / Math.min(ah / Hp, camera.aspect * aw / Wp); this.placeExt = hh0; this.gardenExt = ext; // half the visible ground height of the whole garden
    const hh = hh0 * this.placeZoom, wpp = 2 * hh / Hp; // zoomed in (pinch / wheel while placing), world units per px
    const topH = hh / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const cx = In.r / 2 * wpp + this.placePan.x, cz = (In.b - In.t) / 2 * wpp + this.placePan.z;
    camera.position.set(lerp(this.camX + off.x + sx, cx, k), lerp(off.y, topH, k), lerp(this.camZ + off.z + sz, cz + .01, k));
    camera.lookAt(lerp(this.camX + sx, cx, k), 0, lerp(this.camZ + sz, cz, k));
    if (this.sandbox) gardenLight.position.set(this.camX - 2, 6, this.camZ + 1); // test room: the night light hangs over the action
    else gardenLight.position.set(0, 6, 1);
    const px = me ? me.x : tx, pz = me ? me.z : tz;
    torch.position.set(px, 3, pz + .6); setListener(px, pz);
    this.aggro.position.set(px, .03, pz); this.aggro.visible = !!(me && me.s.al) && !this.sandbox;
    moon.position.set(camera.position.x - 9, 18, camera.position.z - 2); moon.target.position.set(camera.position.x, 0, camera.position.z - 8);
  }
  // ---- 29.11.2026 Bauen: ghost of a researched field on the slot near the player (walking around), faint outlines on every slot it fits ----
  private bGhost: { g: THREE.Group; type: FruitType } | null = null;
  private bMat = new THREE.MeshBasicMaterial({ color: 0xaaffb8, transparent: true, opacity: .5, depthWrite: false });
  private bRingMat = new THREE.MeshBasicMaterial({ color: 0xfff2c8, transparent: true, opacity: .16, depthWrite: false });
  private bFillMat = new THREE.MeshBasicMaterial({ color: 0xaaffb8, transparent: true, opacity: .25, depthWrite: false });
  private bRings: THREE.Mesh[] = []; private bRingGeo: THREE.BufferGeometry | null = null;
  /** local player position (predicted), null without a figure */
  myPos(): { x: number; z: number } | null { const me = this.players.get(this.me); return me ? { x: me.x, z: me.z } : null; }
  private ghostModel(type: FruitType) {
    const H = hexR(this.cfg), g = new THREE.Group();
    const fill = new THREE.Mesh(new THREE.CircleGeometry(H * .93, 6, Math.PI / 2), this.bFillMat); fill.rotation.x = -Math.PI / 2; fill.position.y = .05; g.add(fill);
    const m = new THREE.Group(); g.add(m);
    if (isBuilding(type)) m.add(buildBuilding(type as BuildingType, H).g);
    else for (let k = 0; k < 6; k++) { const b = buildPlant(type, { leaf: M(0x4f8a35), head: M(0x9ad870) }), [px, pz] = triPlant(0, 0, H, k); b.g.position.set(px, 0, pz); b.g.scale.set(.56, .5, .56); m.add(b.g); }
    m.traverse(o => { const me = o as THREE.Mesh; if (me.isMesh && me !== fill) { me.material = this.bMat; me.castShadow = false; me.receiveShadow = false; me.renderOrder = 6; } });
    fill.renderOrder = 5; return g;
  }
  /** ghost on slot (ok = it can be built there), rings on the slots it fits; null hides all */
  setBuildGhost(o: { type: FruitType; slot: number; ok: boolean; slots: number[] } | null) {
    if (!this.cfg) return;
    if (this.bGhost && (!o || this.bGhost.type !== o.type)) { scene.remove(this.bGhost.g); this.bGhost = null; }
    const sl = o && o.slot >= 0 ? this.slots[o.slot] : null;
    if (o && sl) {
      if (!this.bGhost) { this.bGhost = { g: this.ghostModel(o.type), type: o.type }; scene.add(this.bGhost.g); }
      const t = performance.now() / 1000;
      this.bGhost.g.position.set(sl.x, 0, sl.z); this.bGhost.g.visible = true;
      this.bMat.color.set(o.ok ? 0xc8ffd0 : 0xff8070); this.bMat.opacity = (o.ok ? .6 : .38) + .1 * Math.sin(t * 5);
      this.bFillMat.color.set(o.ok ? 0x9dffb0 : 0xff6a5a); this.bFillMat.opacity = (o.ok ? .26 : .2) + .06 * Math.sin(t * 5);
    } else if (this.bGhost) this.bGhost.g.visible = false;
    const list = o ? o.slots : [];
    if (!this.bRingGeo) { const H = hexR(this.cfg); this.bRingGeo = new THREE.RingGeometry(H * .9, H * .95, 6, 1, Math.PI / 2); }
    while (this.bRings.length < list.length) { const r = new THREE.Mesh(this.bRingGeo, this.bRingMat); r.rotation.x = -Math.PI / 2; r.renderOrder = 5; scene.add(r); this.bRings.push(r); }
    this.bRings.forEach((r, i) => { const s = this.slots[list[i]]; r.visible = !!s && list[i] !== o?.slot; if (s) r.position.set(s.x, .05, s.z); });
  }
  /** 28.11.2026 tutorial: world centre of a slot (field, bench), null if unknown */
  slotXZ(i: number): { x: number; z: number } | null { const s = this.slots[i]; return s ? { x: s.x, z: s.z } : null; }
  /** screen position (px) of a point above the local player's head, or null */
  /** world point -> screen pixels (null behind the camera) */
  worldScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = V(x, y, z).project(camera); if (v.z > 1) return null;
    return { x: (v.x * .5 + .5) * innerWidth, y: (-v.y * .5 + .5) * innerHeight };
  }
  playerScreen(): { x: number; y: number } | null {
    const me = this.players.get(this.me); if (!me || !me.s.al) return null;
    const v = V(me.x, 1.75, me.z).project(camera);
    return { x: (v.x * .5 + .5) * innerWidth, y: (-v.y * .5 + .5) * innerHeight };
  }
  /** screen point -> ground direction from local player (for mouse aim) */
  groundDir(cx: number, cy: number): [number, number] | null {
    const me = this.players.get(this.me); if (!me) return null;
    const nx = cx / innerWidth * 2 - 1, ny = -(cy / innerHeight) * 2 + 1;
    const o = camera.position, d = V(nx, ny, .5).unproject(camera).sub(o).normalize(); if (d.y >= 0) return null;
    const t = -o.y / d.y; const px = o.x + d.x * t, pz = o.z + d.z * t;
    const vx = px - me.x, vz = pz - me.z, l = hypot(vx, vz); if (l < .05) return null; return [vx / l, vz / l];
  }
}
export { FRUIT_COL, EYE_COL, clamp };
