// Host-authoritative game simulation. Pure data, no rendering: the view and the network
// only ever see Snap objects + events produced here.
import { hypot } from '../hyp';
import { surgeF, MUSHROOMS, MUSH_RARITIES, Balancing, BuildingType, BUILDINGS, ComboId, COMBOS, coopF, ENEMIES, EnemyType, FRUITS, FruitType, isBuilding, isGun, isWeaponFruit, SKILLS, SkillId, Weapon, WEAPONS, AMMO_OF, SOURCE_OF, Berry, BERRIES, isBerry, ammoPool, JUICE_FX, type ResearchNode } from '../config';
import { BSnap, emptyIntent, EF, ESnap, Ev, FiSnap, Intent, MSnap, Offer, Priv, Snap } from './snap';
import { benchPush, chestPush, clampArena, normMove, sprintStep, walkStep } from './move';
import { chasmLayout, chasmPush, chasmSteer, inChasm, PLAYER_R } from './chasms';
import { edgeKey, sackSpot, segDist, type Edge } from './sacks';
import { applyResearchCfg, isRepeat, fertAfford, fertCost, fertLv, fertMax, fertMode, fertOpen, fertRecipe, fertTarget, fieldUpOf, isPlaceNode, newRState, nodeAvailable, nodeCost, nodeCount, nodeDone, researchCost, rIndex, rNode, rNodes, RState, seedCost, seedMode, seedTarget, segmentOpen, soilMode, startTree, treeOpen } from './research';
export { nodeAvailable, nodeDone, researchCost, segmentOpen } from './research';

const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** 29.11.2026 (Basti) building windows: Pilzkomposter, Saftpresse, Myzellenmanufaktur, seeds at an empty bed (snapshot index + 1 in Priv pn) */
export type PanelKind = 'comp' | 'press' | 'myco' | 'seed';
/** 29.11.2026 weapons a juice can go on (their projectiles call juiceHit) */
export const JUICE_WEAPONS: SkillId[] = ['pea', 'wshot'];
export const PANELS: PanelKind[] = ['comp', 'press', 'myco', 'seed'];
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); // standard normal (Box-Muller)
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => hypot(a.x - b.x, a.z - b.z);
const SQ3 = Math.sqrt(3);
/** asparagus pierce level "every target" */
const PIERCE_ALL = 999;
const FRUIT_BURST: Partial<Record<FruitType, number>> = { pea: 0x7ac943, blue: 0x4a6cff, asp: 0x9cff60, cran: 0xd0203a, cab: 0x6fbf3a, lemon: 0xffe040, chili: 0xff3a10, nut: 0xb07a3a, wheat: 0xe8c060 };
/** tile types you can build: crops (except the forest nut tree) and buildings */
export const TILE_TYPES: FruitType[] = ['blue', 'black', 'asp', 'cran', 'cab', 'lemon', 'chili', 'nut', 'wheat', ...BUILDINGS, 'pea'];
/** 25.11.2026: crops that get the co-op yield bonus (start crops: the berries, the pea) */
const coopCrop = (t: FruitType) => isBerry(t) || t === 'pea';
/** 25.11.2026 Steinkohle: one wall post */
export interface WallPiece { id: number; x: number; z: number; hp: number; maxHp: number }
/** 26.11.2026 Mehlsäcke: one stack of three sacks on the edge between built slot a and free slot b (-1 outside), key = edgeKey of its midpoint */
export interface SackStack { id: number; a: number; b: number; key: string; x1: number; z1: number; x2: number; z2: number; mx: number; mz: number; ang: number; hp: number; maxHp: number }
/** neighbour bonus one tile gives to itself and every adjacent tile of the same type: bonusBase + upgrade bonus of its level
 *  (level 1: +5 %, 2: +8 %, 3: +12 %, 4: +17 %, 5: +23 % ... the step grows by 1 point per level) */
export function tileContrib(cfg: Balancing, level: number) {
  const T = cfg.tiles; let u = 0;
  for (let l = 1; l <= level; l++) u += l === 1 ? T.upgradeFirst : T.upgradeStep + T.upgradeStepGrowth * (l - 2);
  return T.bonusBase + u;
}
/** tiles needed on top for the next level: level 0 -> 1: 1, 1 -> 2: 2, 2 -> 3: 3 ... (total 2, 4, 7, 11 ...) */
export const tileCost = (cfg: Balancing, level: number) => cfg.tiles.costFirst + cfg.tiles.costGrowth * level;
/** does building b take this item as input? */
export function accepts(cfg: Balancing, b: FruitType, item: FruitType) {
  if (!isBuilding(b)) return false; const B = cfg.buildings[b];
  return !!(B.needs && B.needs[item]) || !!(B.needsAny && B.needsAny.includes(item));
}
/** egg pyramid (23.11.2026): square layers L x L, (L-1) x (L-1) ... 1, each layer in the hollows of the one below */
export const pyramidCount = (L: number) => { let n = 0; for (let k = 1; k <= L; k++) n += k * k; return n; };
/** Saftpresse (23.11.2026): where the bottle is filled (under the spout) and the row the full bottles stand in (relative to the tile) */
export const BOTTLE_SPOUT: [number, number] = [0, .62], BOTTLE_Y = .09;
export const BOTTLE_ROW: [number, number][] = [-.63, -.45, -.27, -.09, .09, .27, .45, .63].map(x => [x, .92 - Math.abs(x) * .1] as [number, number]);
export const EGG_SP = .1, EGG_LAYER = .085, EGG_POS: [number, number] = [.52, .42];
/** local position (x, height of the egg's centre, z) of stack slot i in a pyramid of L layers, next to the coop */
export function eggSlot(i: number, L: number): [number, number, number] {
  let layer = 0, n = L;
  while (i >= n * n && n > 1) { i -= n * n; n--; layer++; }
  const gx = i % n, gz = Math.floor(i / n), off = (n - 1) / 2;
  return [EGG_POS[0] + (gx - off) * EGG_SP, .11 + layer * EGG_LAYER, EGG_POS[1] + (gz - off) * EGG_SP];
}
/** Händler (24.11.2026): the merchant walks in front, the cart follows. Solid circles along his back axis [offset behind him (m), radius] */
export const MERCH_BODY: [number, number][] = [[0, .5], [-1.55, .55], [-2.25, .85], [-3.05, .85]];
export interface Merchant { st: 0 | 1 | 2 | 3; x: number; z: number; face: number; t: number; sx: number; sz: number; tx: number; tz: number; from: number; to: number }
/** item a tile puts out: crops their fruit, buildings their product */
export const outType = (cfg: Balancing, t: FruitType): FruitType => isBuilding(t) ? cfg.buildings[t].makes : t;
// ---------- hex field grid (pointy-top axial, fields touch each other) ----------
/** forest: slot outside the garden (in the forest), only for forest field types (nut tree) */
export interface Slot { q: number; r: number; x: number; z: number; forest?: boolean; /** Lager-Truhe (centre, 23.11.2026): nothing can be built here */ chest?: boolean; /** 25.11.2026 Werkbank: fixed tile, nothing can be built here */ bench?: boolean }
export const hexR = (cfg: Balancing) => cfg.arena.fieldSize / 2; // corner radius
export function slotPositions(cfg: Balancing): Slot[] {
  const H = hexR(cfg), out: Slot[] = [];
  const RN = cfg.tiles?.rings ?? 5; // the centre field + RN rings around it
  for (let q = -RN; q <= RN; q++) for (let r = -RN; r <= RN; r++) {
    if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > RN) continue;
    out.push({ q, r, x: H * SQ3 * (q + r / 2), z: H * 1.5 * r });
  }
  // innermost slots first (ties broken by angle so it is deterministic)
  out.sort((a, b) => (hypot(a.x, a.z) - hypot(b.x, b.z)) || (Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x)));
  const all: Slot[] = cfg.tiles?.rings ? out : out.slice(0, cfg.arena.fieldSlots);
  // forest slots: evenly around the garden in the forest belt (not on the hex grid)
  const F = cfg.forest;
  if (F) for (let i = 0; i < F.slots; i++) {
    const a = (F.angleOffset * Math.PI / 180) + i / F.slots * Math.PI * 2;
    all.push({ q: 1000 + i, r: 0, x: Math.cos(a) * F.radius, z: Math.sin(a) * F.radius, forest: true });
  }
  if (cfg.chest) { const c = all.find(sl => sl.q === 0 && sl.r === 0); if (c) c.chest = true; }
  const B = cfg.progression === 'research' ? cfg.research?.bench : null; // 25.11.2026 Werkbank on a fixed neighbour slot of the chest
  if (B) { const b = all.find(sl => !sl.forest && sl.q === B.slot[0] && sl.r === B.slot[1]); if (b && !b.chest) b.bench = true; }
  return all;
}
/** forest slots take only forest types (nut tree), garden slots everything else */
export const forestType = (cfg: Balancing, t: FruitType) => !!cfg.forest?.types.includes(t);
export const slotFits = (cfg: Balancing, s: Slot | undefined, t: FruitType) => !!s && !s.chest && !s.bench && !!s.forest === forestType(cfg, t);
/** index of the slot whose hexagon contains the point, or -1 */
export function slotAt(cfg: Balancing, slots: Slot[], x: number, z: number) {
  const H = hexR(cfg);
  for (let i = 0; i < slots.length; i++) if (slots[i].forest && hypot(slots[i].x - x, slots[i].z - z) < H * .9) return i;
  const fq = (SQ3 / 3 * x - z / 3) / H, fr = (2 / 3 * z) / H, fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr); const s = Math.round(fs);
  const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
  return slots.findIndex(sl => sl.q === q && sl.r === r);
}
/** corner k of a pointy-top hex; increasing k = clockwise as seen from the camera (top = -z) */
export const cornerAngle = (k: number) => -Math.PI / 2 + k * Math.PI / 3;
/** plant position in triangle k of a hex (centre, corner k, corner k+1): its centroid */
/** 24.11.2026 harvest order of the 6 plants of a field (same in sim and view): one plant per rake stroke */
export const plantOrder = (slot: number): number[] => { let a = (slot * 2654435761 + 7) >>> 0; const o = [0, 1, 2, 3, 4, 5]; for (let i = 5; i > 0; i--) { a = (Math.imul(a ^ a >>> 15, 2246822519) + 12345) >>> 0; const j = a % (i + 1); [o[i], o[j]] = [o[j], o[i]]; } return o; };
export const triPlant = (x: number, z: number, H: number, k: number): [number, number] => { const a = cornerAngle(k) + Math.PI / 6, r = H * .577; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; };
export const hexDist =(a: Slot, b: Slot) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;

interface SkillState { combo: ComboId | ''; merged: boolean; partner?: SkillState; learned: boolean; lvDmg: number; lvRange: number; lvCd: number; pierce: number; pierceBonus: number; extraPel: number; cranPierceLv: number; mineLv: number; minis: number; gasLv: number; poisLv: number; effLv: number; sizeLv: number; salvoLv: number; tgtLv: number; xferLv: number; sweepLv: number; tickLv: number; cdT: number; firing: boolean; burst: number; burstT: number; /** Körner-MP: heat 0..1, overheated (locked until cooled), fire-duration level, s since the last shot */ heat?: number; hot?: boolean; durLv?: number; idle?: number }
interface Poison { t: number; ticks: number }
export interface Player {
  id: number; color: number; x: number; z: number; face: number; hp: number; alive: boolean; deaths: number; respawnT: number;
  stun: number; stunMax: number; kb: { dx: number; dz: number; left: number } | null; poison: Poison[]; swing: number; swingDir: number; rakeHit: boolean; walk: number; flash: number; tillT: number;
  ammo: Record<SkillId, number>; collected: Record<SkillId, number>; skills: Record<SkillId, SkillState>;
  rakeCd: number; aimX: number; aimZ: number; active: Weapon; intent: Intent; lastTap: number; lastCycle: number;
  /** PC 10-slot bar (24.11.2026): selected primary (left click) / secondary (right click), 'rake' = none; last seen intent counters */
  prim: Weapon; sec: Weapon; lastPick: number; lastCycP: number; lastCycS: number;
  offers: Offer[] | null; picked: boolean; fresh: boolean; placing: FruitType | null; placeMode: 'new' | 'stack' | 'any';
  /** Werkstatt (23.11.2026): ideas (1 per level-up), the merchant's bench of this visit, open, must walk away from the merchant before it opens again */
  ideas: number; shop: Offer[] | null; shopOpen: boolean; shopLock: boolean; /** rerolls this visit (cost = rerollCost + rerolls * rerollStep) */ rerolls: number;
  /** bag: picked-up goods (wheat and products) to feed into buildings */
  inv: Partial<Record<FruitType, number>>;
  slots: SkillId[]; // learned weapons in the order they were learned (HUD positions)
  fieldLock: number; taken: Record<string, number>; rakeLv: { dmg: number; rng: number; dia: number; cd: number };
  /** flamethrower: sweep phase 0..1 (back and forth), spin angle (circle mode, rad), s the flame stays visible, last flame angle (rad) */
  /** 24.11.2026 weapon on the back: dk 0 = on the back .. 1 = in the hand, dDir +1 drawing / -1 putting away; pend = a press
   *  that came while the weapon was moving (done once the animation ends) */
  dk: number; dDir: number; pend: { w: Weapon; tap: boolean } | null;
  xbT: number; handT: number; /** s left of the Mehlsack / Bratpfannen spin, its length, which weapon spins */ spinT: number; spinD: number; spinK: string; flPh: number; flSpin: number; flOn: number; flAng: number; flPrevSpin: number; flHit: number; flBase: number;
  /** collected nuts (nut trees in the forest) */
  nuts: number;
  /** combo weapon shown in the hand for cwT s after it fired */
  cwT: number; cwId: ComboId | '';
  /** charge throw (cabbage and thrown combos): weapon being charged, s held, charge 0..1 of the throw being fired */
  chW: SkillId | ''; chT: number; thrK: number; chAim: boolean;
  /** shotgun: berry it fires (23.11.2026), last berry-switch counter */
  berry: Berry; lastBerry: number;
  /** 24.11.2026 sprint: stamina 0..1, s until it regenerates, drained empty (locked until cfg exhausted), sprinting now;
   *  energy shield HP, s since the last hit */
  sta: number; staT: number; staX: boolean; sprint: boolean; sh: number; shT: number;
  /** 25.11.2026 Werkbank: UI open (0 none, 1 techtree panel, 2 pickup popup), reopen locks (bit 1 panel, bit 2 popup: walk away first),
   *  placing a researched field right now, hammering at the bench this tick */
  rsUi: 0 | 1 | 2; rsLock: number; rsPlace: boolean; benchWork: boolean;
  /** 26.11.2026 working at the chest this tick (heal / Samen-Suche), placing a Myzelle right now */
  chestWork?: boolean; mycPlace?: boolean;
  /** 27.11.2026 composting this tick (Kompostierer), the panel was opened at the composter (fertilizer tab) */
  compWork?: boolean; rsFert?: boolean;
  /** 28.11.2026 id of the wild mushroom this player is picking (holding the harvest action next to it), 0 = none */ shWork?: number;
  /** 29.11.2026 slot of the building this player works at (compWork: Pilzkomposter, Saftpresse, Manufaktur); building window open (with rsUi 1) and its slot;
   *  time of the last juice debuff per weapon */
  wkS?: number; pn?: PanelKind; pnS?: number; jT?: Partial<Record<SkillId, number>>;
  /** 29.11.2026 frost boss: s left frozen solid (no moving, no acting), its length; velocity (ice: the figure slides) */
  frz?: number; frzMax?: number; vx?: number; vz?: number;
  /** 29.11.2026 earth boss: s left caught in thorns (slowed) */ thorn?: number;
}
interface Field { slot: number; type: FruitType; x: number; z: number; hp: number; maxHp: number; alive: boolean; t: number; shake: number; poison: Poison[]; rarity: number; prog: number; edge: number; tilledT: number; tilledBy: number; starter: boolean;
  /** buildings: input stock per item, s of work left on the running batch (0 = idle), broken (0 HP: stands still until repaired to full) */
  inb: Partial<Record<FruitType, number>>; work: number; broken: boolean; boost: number;
  /** Saftpresse: berry of the batch being pressed */ jb?: Berry;
  /** crop cycle (23.11.2026): cyc 0 = being harvested (harvest s), 1 = resting / growing back (rest s); ct = s into the phase */
  cyc: number; ct: number;
  /** 26.11.2026 Myzellen in this field, s into the auto harvest of the next plant, its lightning already shown */
  myc?: number; at?: number; az?: boolean }
/** 26.11.2026 Myzel-XP orb: flies out of a killed animal, lies glowing, flies to a player within magnet m (st 0 fly, 1 ground, 2 homing to player p) */
interface XOrb { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; v: number; t: number; st: 0 | 1 | 2; p: number }
interface BossState { /** 29.11.2026 frost boss states: walk, wind (windup), spin, hail, icec (ice charge), ram, thaw */ st: 'collect' | 'charge' | 'attack' | 'walk' | 'wind' | 'spin' | 'hail' | 'icec' | 'ram' | 'thaw' | 'rift' | 'summon' | 'tip' | 'roll' | 'rest'; /** 29.11.2026 attack pattern (boss.kinds) */ kind?: 'frost' | 'berry' | 'earth'; /** earth boss: rolls left */ rolls?: number; /** spin: rad turned so far, angle at the start; ram: players already hit */ turn?: number; a0?: number; hit?: number[]; t: number; berries: number; atk: number; spawned: number; next: number; hx: number; hz: number; hdx: number; hdz: number; ph: number; /** dodge (25.11.2026): s left, cooldown, direction */ dT?: number; dCd?: number; ddx?: number; ddz?: number }
interface BerryBomb { id: number; fx: number; fz: number; x: number; z: number; flight: number; t: number; fuse: number; rain: boolean; dmg: number; r: number; /** 29.11.2026 frost boss: ice clump (shadow, then freeze + damage) */ frost?: boolean }
/** 29.11.2026 frost boss: pointed ice arrow flying straight out */
/** 29.11.2026 earth boss: the ground tears open from (x0, z0) along (dx, dz); head = m torn so far, len = full length; t = s since it was done (tentacles at tent) */
interface EarthRift { id: number; x0: number; z0: number; dx: number; dz: number; head: number; len: number; t: number; hit: number[]; struck: boolean }
interface FrostArrow { id: number; x: number; z: number; dx: number; dz: number; left: number; r: number; dmg: number; frz: number }
interface Pool { id: number; x: number; z: number; r: number; t: number; tickT: number; ticks: number; dmg: number; dur: number; iv: number; fire?: { tick: number; dmgPct: number } }
interface Fruit {
  id: number; type: FruitType; tier: number; val: number; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  state: 'fly' | 'ground' | 'collect' | 'merge' | 'carried'; src: number; born: number; bounce: number; r: number;
  ct: number; fx: number; fz: number; fy: number; collector: Player | null; tx: number; tz: number; mt: number;
  /** egg pyramid at the hens (23.11.2026): slot index in the stack, height it rests at */ sk?: number; gy?: number;
  /** loot a raccoon stole from the chest: gives no XP when picked up again */ nx?: boolean;
  /** 23.11.2026: XP multiplier of a berry dropped by an animal (enemy XP grows with the wave) */ xm?: number;
  /** juice bottle of the Saftpresse: berry (BERRIES index), XP it gives when picked up, resting spot relative to the press */ jb?: number; xv?: number; lx?: number; lz?: number;
}
type Target = { kind: 'player'; p: Player } | { kind: 'fruit'; fr: Fruit } | { kind: 'field'; f: Field } | { kind: 'flee' } | { kind: 'wander'; x: number; z: number } | { kind: 'chest' } | null;
interface Enemy {
  id: number; type: EnemyType; x: number; z: number; hp: number; maxHp: number; shield: number; shieldMax: number; shieldT: number; r: number; speed: number;
  /** frz: s left frozen solid (Blaubeer-Schrotflinte) */
  frz: number;
  stun: number; stunMax: number; bleed: number; bleedT: number; flash: number; atkT: number; think: number; target: Target; carry: Fruit[]; fleeing: boolean; face: number; /** s left until it is gone after the wave countdown ran out (0 = not leaving) */ leave: number;
  walk: number; hop: number; state: 'approach' | 'windup' | 'charge' | 'rest' | 'climb'; st: number; cdx: number; cdz: number; hitThisCharge: boolean;
  tongueT: number; tongueCd: number; tongueLen: number; lunge: number; dead: boolean; hurtOnce: boolean; kbx: number; kbz: number; kbLeft: number; laughT: number; elite: boolean; dmgMul: number; boss?: BossState; wv: number; /** 29.11.2026 Stelzstumpf: surge phase (whole numbers = surges) */ sg?: number;
  /** 29.11.2026 summoned by the earth boss */ minion?: boolean;
  /** 29.11.2026 tutorial training animal: wanders near where it was put, never attacks or steals; (tx, tz) = current wander point */ tame?: { hx: number; hz: number; tx: number; tz: number };
  /** 29.11.2026 s left climbing up out of the ground (stands still), path from (x, z) start to end */ rise?: number; rs?: [number, number, number, number];
  burn: number; burnT: number; burnTick: number; burnDmg: number; burnLeft: number; burnSum: number; burnNum: number; // flamethrower fire: stacks, s to next tick, tick interval, damage multiplier
  shock: number; shockT: number; shockDmg: number; shockR: number; shockTk: number; // combo "unter Strom": s left, s to next tick, damage per tick, neighbour radius, tick interval
  pois: number; poisT: number; poisDmg: number; // cabbage poison: ticks left, s to next tick, damage per tick
  /** poison came from an egg (Eierschleuder): same debuff, sulphur yellow */ poisY?: boolean;
  gasT: number; gasCh: number; gasDmg: number; // "Kohlgas" debuff: s left, chance to burst on death, blast damage for the poison it spreads
  puff: number; // hedgehog: s into the current puff cycle
  /** squirrel: home tree, where it started climbing, height above the ground (hops, climbing) */
  hx: number; hz: number; cx: number; cz: number; y: number;
  /** Spiegelei it is lured to (id, 0 = none), s spent eating so far */
  bait?: number; eat?: number;
  /** Dornenfessel (Brombeere): s left, s to next tick; bleeding: position at the last tick (only moving animals bleed) */
  thorn: number; thornT: number; bx: number; bz: number;
  /** raccoon at the chest: thief slot on the circle (-1 none), s to the next stolen item, items it can carry */
  cs: number; stealT: number; cmax: number;
  /** raccoon (24.11.2026): has had its one go at a player (then off to the chest), s spent chasing for it */
  pHit?: boolean; pChase?: number;
  /** 25.11.2026 pack: id, lateral offset in the formation (m), snake phase */ pk?: number; fx?: number; sp?: number;
  /** Körner-MP: grain damage not shown yet, time of the last number */ gs?: number; gt?: number;
  /** 25.11.2026 Steinkohle: post it attacks (id, 0 none), post touched this tick, s stuck at the wall, best distance to its target while stuck, side it goes round (+-1) */
  wAtk?: number; wTouch?: number; wT?: number; wD?: number; wSide?: number;
  /** 26.11.2026 Mehlsäcke: stack it gnaws at, s stuck at one, best distance to its target meanwhile, side it walks along */
  sAtk?: number; sT?: number; sD?: number; sSide?: number;
}
/** projectile kinds (snapshot index = position): combo kinds after asp/cran */
export const PK = ['asp', 'cran', 'jam', 'spike', 'sour', 'lance', 'hot', 'rocket', 'shock', 'ball', 'blue', 'black', 'wheat', 'pea', 'wshot'] as const; // 25.11.2026 pea = Erbse (Erbsenpistole), wshot = grain pellet (Weizen-Schrotflinte)
type ProjKind = typeof PK[number];
interface Proj { id: number; kind: ProjKind; x: number; y: number; z: number; dx: number; dz: number; speed: number; left: number; total: number; dmg: number; pierceLeft: number; pf: number; mine: number; w: number; hit: Set<Enemy>;
  /** combo extras: blast radius / share (jam, rocket), burn stacks + tick (lance, hot), shock share (sour), stats of the shot */
  r?: number; b?: number; burn?: number; tick?: number; dmgPct?: number; shk?: number; cs?: ComboStats;
  /** lemon ball lightning: s to the next zap tick, chain targets, chance per chain target to jump back to the main target */
  zt?: number; ch?: number; rc?: number; cd?: number; tr?: number; /** 29.11.2026 player who fired it (Saftpresse debuff timer) */ po?: number }
export const BK = ['cab', 'cole', 'cabboom', 'kimchi', 'egg'] as const; // egg = Eierschleuder (24.11.2026)
/** Mehlsack flour cloud (23.11.2026): hangs life s (fades the last fade s); fire ignites it at (ix, iz) -> burn front grows at frontSpeed */
/** Spiegelei bait (23.11.2026): waits delay s in the pan (spin), flies fl s from (sx, sz) to (x, z), then lures every animal within r m.
 *  left = s of eating left (all eaters together eat it up: 3 animals on 3 eggs 3 s, 9 animals 1 s); out = angle pointing away from the centre of the 3 */
interface Bait { id: number; x: number; z: number; sx: number; sz: number; y: number; delay: number; fl: number; t: number; left: number; total: number; r: number; age: number; out: number; eaters: number; /** animals heading for it */ n: number }
interface Cloud { id: number; x: number; z: number; r: number; age: number; life: number; ign: number; ix: number; iz: number; front: number; dmg: number; hit: Set<number> }
interface Bomb { /** cabbage contact mine lying on the ground */ mine?: boolean; id: number; fx: number; fy: number; fz: number; tx: number; tz: number; x: number; y: number; z: number; t: number; flight: number; fuse: number; radius: number; dmg: number; minis: number; mini: boolean; gas?: number; pm?: number;
  kind: typeof BK[number]; gen: number; cs?: ComboStats; tickT?: number }
interface Mine { id: number; x: number; z: number; dmg: number; t: number; r?: number; bleed?: boolean; fire?: { tick: number; dmgPct: number; n: number }; sx?: number; sz?: number; fl?: number; ft?: number } // missed cranberry lying on the ground until it pops (fl: flight time left of a scattered berry)
/** Shockgun berry on the ground: every tickInterval lightning jumps to the nearest berries */
interface SNode { id: number; x: number; z: number; t: number; ticks: number; dmg: number; links: number; lr: number; lw: number; tot: number }
/** Chillightning wave rushing forward along the ground */
interface LWave { ox: number; oz: number; dx: number; dz: number; d: number; len: number; w: number; sp: number; dmg: number; kb: number; cs: ComboStats; hit: Set<Enemy> }
/** stats of a combo weapon (all upgrades of both weapons folded in) */
export interface ComboStats { cid: ComboId; dmg: number; dmgPct: number; range: number; cd: number; cost: number; shots: number; gap: number; need: number; throwDist: number;
  count: number; pierce: number; pf: number; width: number; radius: number; blast: number; burn: number; tick: number; shock: number; shockR: number; shockTick: number;
  links: number; linkRange: number; minis: number; berryDmg: number; spikeDmg: number; splash: number }
interface PendingSpawn { at: number; type: EnemyType; angle: number; /** 29.11.2026 comes up out of a Schlucht / a fresh rift */ src?: Emerge; /** pack (25.11.2026): id, lateral / backward offset m, hop phase, snake phase */ pk?: number; fx?: number; fb?: number; hop?: number; sp?: number }
/** 29.11.2026 (Basti) where a group comes up: a stretch of a Schlucht (chasm index, spine index) or a rift that opens in the ground */
interface Emerge { x: number; z: number; ch?: number; i?: number; rift?: Rift }
interface Rift { id: number; x: number; z: number; a: number; size: number; t: number; until: number }
interface PlannedWave { /** 29.11.2026 per direction: where the group comes up (null = walks in from the edge as before) */ srcs?: (Emerge | null)[]; dirs: number[]; groups: EnemyType[][]; /** packs per direction (25.11.2026) */ packs: { type: EnemyType; n: number }[][] }

export interface SkillStats { dmg: number; dmgPct: number; range: number; cd: number; cost: number; need: number; shots: number; gap: number; pierce: number; pf: number; pellets: number; cranPierce: number; gas: number; poisonMul: number; chains: number; chainReturn: number; chainDmg: number; ballR: number; tickR: number; splash: number; minis: number; throwDist: number; width: number; size: number; /** Spiegelei: s of eating per egg */ eat: number; /** Körner-MP: s of fire until it overheats */ dur: number; /** Eierschleuder: burst radius m */ blast: number;
  cone: number; sweep: number; circle: boolean; spin: number; tick: number; sweepMax: boolean } // flamethrower: cone/sweep deg, spin deg/s, fire tick s

export interface Sandbox { rate: number; type: EnemyType | 'random'; acc: number; hour: number; W: number; D: number; weapon: string; freeze: boolean }
/** enemies the weapon test room can send (the squirrel needs its nut tree) */
export const SB_ENEMIES: EnemyType[] = ENEMIES.filter(t => t !== 'squirrel');

export interface SbUp { key: string; w: SkillId | 'rake'; label: string; lv: number; max: number; cap: number }

const ALL6 = [1, 1, 1, 1, 1, 1];
export class Sim {
  cfg: Balancing;
  time = 0; lvRound = 0; level = 1; xp = 0; pendingLv = 0; kills = 0; collectedXP = 0;
  phase: 'play' | 'lvl' | 'over' = 'play';
  paused = false;
  /** 0..1 progress of the slow-motion ramp into / out of a pause (1 = full speed) */
  ramp = 1;
  players: Player[] = [];
  fields: Field[] = []; fruits: Fruit[] = []; enemies: Enemy[] = []; projs: Proj[] = []; bombs: Bomb[] = []; clouds: Cloud[] = []; baits: Bait[] = []; mines: Mine[] = []; pools: Pool[] = []; berryBombs: BerryBomb[] = []; snodes: SNode[] = []; lwaves: LWave[] = [];
  yieldLv: Record<FruitType, number> = Object.fromEntries(FRUITS.map(t => [t, 0])) as Record<FruitType, number>;
  tillHealLv = 0;
  events: Ev[] = [];
  private nid = 1;
  private mergeT = 0;
  private waveT: number; private planned: PlannedWave | null = null; private spawnQueue: PendingSpawn[] = [];
  private slots: Slot[];
  /** weapon test room (no garden, no waves): enemies per minute from the right edge, free daytime, endless ammo, player can't die */
  sb: Sandbox | null = null;
  /** start-field choice running (23.11.2026) / done */
  startPick = false; started = false;
  /** Werkstatt: the well was unlocked (golden idea) -> it joins the field pool; start fields chosen by the players */
  wellOpen = false; startTypes = new Set<FruitType>();
  /** Saftpresse (23.11.2026): per berry s of active pressing towards the next fill (w) and fills so far (lv): each fill = +juice.step debuff duration */
  juice: Record<Berry, { w: number; lv: number }> = { blue: { w: 0, lv: 0 }, black: { w: 0, lv: 0 }, cran: { w: 0, lv: 0 } };
  /** debuff duration factor of a berry (Freeze / Dornen / Bleeding) */
  juiceF(b: Berry) { return 1 + (this.cfg.juice?.step ?? 0) * this.juice[b].lv; }
  /** XP sources of the current wave (harvest, animals, juice) and of every wave so far (balancing) */
  xpNow = { h: 0, e: 0, j: 0 }; xpHist: { w: number; h: number; e: number; j: number; lv: number }[] = [];
  /** XP factor of berries dropped by animals in wave w: base * growth^(w-1) + linear*(w-1) */
  enemyXpMul(w = this.wave) { const S = this.cfg.enemies.xpScale; const k = Math.max(0, w - 1); return S ? (S.base ?? 1) * Math.pow(S.growth, k) + S.linear * k : 1; }
  // ---------- 25.11.2026 Werkbank-Techtree ----------
  /** research progression on (balancing progression: research), never in the weapon test room */
  get rsMode() { return this.cfg.progression === 'research' && !!this.cfg.research && !this.sb; }
  /** the team's research (one shared state) */
  rs: RState = newRState();
  /** the 'lvl' phase is a research field being placed (not a level-up) */
  rsLvl = false;
  /** 26.11.2026 researched fields whose placing was interrupted (player dropped out, game loaded): placed at the next bench touch */
  rsPend: FruitType[] = [];
  /** Werkbank slot index (-1 none) */
  benchSlot = -1;
  // ---------- 26.11.2026 Truhe als Ziel, Feld-Upgrades, Myzel-XP, Myzellen ----------
  /** chest HP (research mode with chest.hp: 0 = lost) */
  chestHp = 0;
  /** Feld-Upgrade level per fruit (Techtree, team-wide) */
  fieldLv: Partial<Record<FruitType, number>> = {};
  /** Myzel-XP orbs lying / flying */
  xorbs: XOrb[] = [];
  /** Myzellen won (level-ups) still to be put into a field, player who earned the last one */
  mycPend = 0; mycBy = -1;
  /** 29.11.2026 Myzel as a team resource (Myzel orbs of beaten animals), fields with Myzellen drain it like energy; false = empty, no auto harvest */
  mycStock = 0; mycOn = true;
  // ---------- 27.11.2026 Wildpilze, Dünger, Truhen-Ausbau ----------
  /** wild mushrooms standing at the edge of the area: kind = MUSHROOMS index, t0 = time it popped up */
  shrooms: { id: number; k: number; x: number; z: number; t0: number; /** 28.11.2026 s picked so far */ pk?: number }[] = [];
  /** the team's mushrooms per MUSHROOMS index, s until the next one pops up */
  shStock: number[] = MUSHROOMS.map(() => 0); shT = 0;
  /** chest level (every Ausbau: + chest.upgrade.step x chest.hp max HP), s of work on the next one */
  chestLv = 0; chestUp = 0;
  /** 29.11.2026 (Basti) a Myzellenbatterie lies in the chest: it repairs itself slowly (chest.battery.regen), without one it cannot be repaired */
  chestBat = false;
  /** Steinkohle posts, oldest first */
  walls: WallPiece[] = [];
  /** 26.11.2026 Mehlsäcke stacks, oldest first */
  sacks: SackStack[] = [];
  /** spatial hash of the posts (1 m cells) and links between posts (rebuilt when posts come or go) */
  private wallGrid = new Map<number, WallPiece[]>(); private wallLinks = new Map<number, WallPiece[]>(); private wallDirty = true;

  constructor(cfg: Balancing, opts: { sandbox?: boolean } = {}) {
    this.cfg = cfg; applyResearchCfg(cfg); // 26.11.2026 research recipes (Bäckerei without the well)
    this.slots = slotPositions(cfg);
    this.waveT = cfg.waves.firstWave; // countdown to wave 1 (we start "in a pause" before wave 1)
    if (opts.sandbox) { this.sb = { rate: 20, type: 'random', acc: .8, hour: 5, W: 13, D: 8.5, weapon: 'rake', freeze: false }; return; }
    // start fields: the centre first, then every second slot of the first ring around it, then outwards
    const ring1 = [[0, 0], [1, 0], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, -1]];
    const order = [...ring1.map(([q, r]) => this.slots.findIndex(s => s.q === q && s.r === r)), ...this.slots.map((_, i) => i)].filter(i => i >= 0);
    if (this.rsMode) { // 25.11.2026: chest, bench and one pea field (no start choice)
      this.benchSlot = this.slots.findIndex(s => s.bench);
      const SF = cfg.arena.startField, i = SF ? this.slots.findIndex(s => s.q === SF.slot[0] && s.r === SF.slot[1]) : -1;
      if (SF && i >= 0 && slotFits(cfg, this.slots[i], SF.type)) { const sf = this.placeField(i, SF.type); if (sf) sf.starter = true; }
      this.startBuildings();
      this.chestHp = this.chestMax;
      const MS = cfg.mushrooms; if (MS) { for (let i = 0; i < MS.start; i++) this.spawnShroom(); this.shT = MS.interval; } // 27.11.2026 a few mushrooms from the start
      return;
    }
    if (!cfg.arena.startChoice?.length) for (const i of order) { if (this.fields.length >= cfg.arena.startFields) break; if (!this.fieldAt(i) && !this.slots[i].chest) { const sf = this.placeField(i, 'blue'); if (sf) sf.starter = true; } }
  }

  /** 29.11.2026 buildings standing from the start (research.startBuildings, e.g. the Kompostierer); also for older saves that lack them.
   *  Taken slot: the nearest free one next to it */
  startBuildings() {
    for (const B of this.cfg.research?.startBuildings ?? []) {
      if (this.fields.some(f => f.type === B.type && f.alive)) continue;
      const want = this.slots.findIndex(s => s.q === B.slot[0] && s.r === B.slot[1]);
      let i = want >= 0 && slotFits(this.cfg, this.slots[want], B.type) && !this.fieldAt(want) ? want : -1;
      if (i < 0) { const o = this.slots[Math.max(0, want)]; i = this.slots.map((_, k) => k).filter(k => slotFits(this.cfg, this.slots[k], B.type) && !this.fieldAt(k)).sort((a, b) => hypot(this.slots[a].x - o.x, this.slots[a].z - o.z) - hypot(this.slots[b].x - o.x, this.slots[b].z - o.z))[0] ?? -1; }
      if (i >= 0) { const f = this.placeField(i, B.type); if (f) f.starter = true; }
    }
  }

  // ---------- coop scaling ----------
  get n() { return Math.max(1, this.players.length); }
  f(exp: number) { return coopF(this.n, exp); }
  /** 26.11.2026 max HP of a player: player.hp + xp.hpPerLevel per team level above 1 (research mode) */
  get maxHp() { return this.cfg.player.hp + (this.rsMode ? (this.cfg.xp.hpPerLevel ?? 0) * Math.max(0, this.level - 1) : 0); }
  need(L: number) { const X = this.cfg.xp; return Math.round((X.base * Math.pow(X.growth, L - 1) + X.linear * (L - 1)) * this.f(this.cfg.coop.xpNeedExponent)); }

  emit(e: Ev) { this.events.push(e); }
  snd(n: string, extra: Record<string, any> = {}) { this.emit({ k: 'snd', n, ...extra }); }
  /** sample sound from sounds.yaml, positioned in the world */
  sfx(s: string, x: number, z: number) { this.emit({ k: 'sfx', s, x: r2(x), z: r2(z) }); }
  burst(x: number, y: number, z: number, c: number, n: number, sp = 2, sz = .15, lf = .5, o: Record<string, number> = {}) { this.emit({ k: 'burst', x: r2(x), y: r2(y), z: r2(z), c, n, sp, sz, lf, ...o }); }
  num(x: number, z: number, v: number, c: string, big = false) { this.emit({ k: 'num', x: r2(x), z: r2(z), v: Math.round(v * 10) / 10, c, b: big ? 1 : 0 }); }

  // ---------- players ----------
  addPlayer(id: number, color: number) {
    const P = this.cfg.player, a = this.players.length * Math.PI / 2;
    const mk = (): SkillState => ({ combo: '', merged: false, learned: false, lvDmg: 0, lvRange: 0, lvCd: 0, pierce: this.cfg.skills.asp.pierce, pierceBonus: 0, extraPel: 0, cranPierceLv: 0, mineLv: 0, minis: 0, gasLv: 0, poisLv: 0, effLv: 0, sizeLv: 0, salvoLv: 0, tgtLv: 0, xferLv: 0, sweepLv: 0, tickLv: 0, cdT: 0, firing: false, burst: 0, burstT: 0 });
    const p: Player = {
      id, color, x: this.players.length ? Math.cos(a) * .6 : 0, z: this.players.length ? Math.sin(a) * .6 : 0, face: 0, hp: this.maxHp, alive: true, deaths: 0, respawnT: 0,
      stun: 0, stunMax: 0, kb: null, poison: [], swing: 0, swingDir: 0, rakeHit: false, walk: 0, flash: 0, tillT: 0,
      cwT: 0, cwId: '', chW: '', chT: 0, thrK: 0, chAim: false,
      ammo: Object.fromEntries(SKILLS.map(k => [k, 0])) as Record<SkillId, number>, collected: Object.fromEntries(SKILLS.map(k => [k, 0])) as Record<SkillId, number>, skills: Object.fromEntries(SKILLS.map(k => [k, mk()])) as Record<SkillId, SkillState>, berry: 'blue', lastBerry: 0,
      rakeCd: 0, aimX: 0, aimZ: 1, active: 'rake', intent: emptyIntent(), lastTap: 0, lastCycle: 0, prim: 'rake', sec: 'rake', lastPick: 0, lastCycP: 0, lastCycS: 0, offers: null, picked: false, fresh: true, placing: null, placeMode: 'new', inv: {}, slots: [], fieldLock: 0, taken: {}, rakeLv: { dmg: 0, rng: 0, dia: 0, cd: 0 }, ideas: 0, shop: null, shopOpen: false, shopLock: false, rerolls: 0, dk: 0, dDir: 0, pend: null, xbT: 0, handT: 0, spinT: 0, spinD: 1, spinK: '', flPh: 0, flSpin: 0, flOn: 0, flAng: 0, flPrevSpin: 0, flHit: 0, flBase: 0, nuts: 0,
      sta: 1, staT: 0, staX: false, sprint: false, sh: P.shield?.hp ?? 0, shT: 99, rsUi: 0, rsLock: 0, rsPlace: false, benchWork: false,
    };
    if (this.sb) { p.x = -this.sb.W * .62; p.z = 0; p.face = Math.PI / 2; p.aimX = 1; p.aimZ = 0; }
    if (this.rsMode) { // 25.11.2026: every researched weapon (start: Erbsenpistole) with some ammo
      const R = this.cfg.research!;
      for (const n of rNodes(this.cfg)) if (n.kind === 'weapon' && n.ref && nodeDone(this.cfg, this.rs, n.id)) this.giveWeapon(p, n.ref as SkillId, n.start ? R.startShots ?? 10 : R.weaponShots ?? 10);
      for (const n of rNodes(this.cfg)) if (n.kind === 'upgrade' && n.ref && !fieldUpOf(n) && nodeDone(this.cfg, this.rs, n.id)) this.applyOffer(p, n.ref); // 26.11.2026 the team's upgrades (field upgrades are team-wide in fieldLv)
    } else this.learn(p, 'blue'); // the shotgun from the start (22.11.2026); fires the selected berry (23.11.2026)
    this.players.push(p);
    if (!this.sb && this.merchant && this.merchant.st <= 1) this.genShop(p); // joined while the merchant is here
    // 23.11.2026: before the first wave every player picks one of three berry start fields
    if (this.rsLvl) { p.offers = null; p.picked = true; } // a researched field is being placed: the newcomer waits
    else if (!this.sb && !this.rsMode && !this.started && this.wave === 0 && this.cfg.arena.startChoice?.length && (this.phase === 'play' || this.startPick)) {
      this.startPick = true; this.phase = 'lvl'; p.offers = this.startOffers(); p.picked = false;
    } else if (this.phase === 'lvl') { p.offers = this.startPick ? this.startOffers() : this.offers(p); p.picked = false; }
    return p;
  }
  removePlayer(id: number) {
    const i = this.players.findIndex(p => p.id === id); if (i < 0) return;
    this.rsDrop(id); // 26.11.2026 a field being placed is kept (rsPend)
    this.players.splice(i, 1);
    for (const e of this.enemies) if (e.target && e.target.kind === 'player' && e.target.p.id === id) e.target = null;
    if (this.phase === 'lvl') this.checkAllPicked();
  }
  player(id: number) { return this.players.find(p => p.id === id); }
  /** co-op (25.11.2026): a guest comes back and takes over its figure (weapons, bag, cards) */
  restorePlayer(p: Player) {
    if (this.player(p.id)) return;
    p.fresh = true; p.intent = emptyIntent(); this.players.push(p);
    p.rsUi = 0; p.rsLock = 0; p.benchWork = false; if (!this.rsLvl && p.rsPlace) { p.rsPlace = false; p.placing = null; }
    p.mycPlace = false;
    if (this.rsLvl && !p.rsPlace) { p.offers = null; p.picked = true; }
    else if (this.phase === 'lvl' && !p.picked && !this.rsLvl) { p.offers = this.startPick ? this.startOffers() : this.offers(p); }
  }
  setIntent(id: number, it: Intent) {
    const p = this.player(id); if (!p) return;
    if (p.fresh) { p.fresh = false; p.lastTap = it.tapSeq; p.lastCycle = it.cycle; p.lastBerry = it.berry ?? 0; p.lastPick = it.pick ?? 0; p.lastCycP = it.cycP ?? 0; p.lastCycS = it.cycS ?? 0; } // counters from a previous round are not presses
    p.intent = it;
  }

  // ---------- fields & fruit ----------
  fieldAt(slot: number) { return this.fields.find(f => f.slot === slot); }
  /** nut trees stand in the forest outside the garden: enemies leave them alone, they do not count for game over */
  isForest(f: Field) { return !!this.slots[f.slot]?.forest; }
  /** build on a slot: empty -> new tile, same type -> progress to the next level (level L needs L+1 more tiles), other type -> replace */
  placeField(slot: number, type: FruitType) {
    const s = this.slots[slot]; if (!s) return null;
    const F = this.cfg.fields, T = this.cfg.tiles; let f = this.fieldAt(slot);
    const hp0 = isBuilding(type) ? (this.cfg.buildings[type].hp ?? T.buildingHp) : F.hp;
    if (f && f.type === type && f.alive) {
      if (f.rarity >= this.maxR) return f; // 23.11.2026: level 3 is the top
      f.prog++;
      if (f.prog >= tileCost(this.cfg, f.rarity)) { f.rarity++; f.prog = 0; f.maxHp = hp0 * (1 + T.hpPerLevel * f.rarity); this.emit({ k: 'rarity', s: slot, r: f.rarity }); this.emit({ k: 'sfx', s: 'ui.rarity' }); }
      f.hp = f.maxHp; f.broken = false;
      this.burst(s.x, .4, s.z, 0xffe08a, 30, 2.5, .2, .8);
      return f;
    }
    if (f) this.fields.splice(this.fields.indexOf(f), 1);
    for (let i = this.bombs.length - 1; i >= 0; i--) { const b = this.bombs[i]; if (b.mine && slotAt(this.cfg, this.slots, b.x, b.z) === slot) { this.bombs.splice(i, 1); this.burst(b.x, .2, b.z, 0x6fbf3a, 8, 1, .1, .4); } } // a tile built on top removes the mine
    for (const w of [...this.walls]) if (slotAt(this.cfg, this.slots, w.x, w.z) === slot) this.removeWall(w, false); // 25.11.2026 ... and the Steinkohle posts on it
    for (const k of [...this.sacks]) if (k.b === slot) this.removeSack(k, false); // 26.11.2026 Mehlsäcke on that side: the edge is inside the garden now
    const iv = isBuilding(type) ? (this.cfg.buildings[type].interval ?? 0) : this.cfg.plants[type]?.interval ?? 1;
    f = { slot, type, x: s.x, z: s.z, hp: hp0, maxHp: hp0, alive: true, t: rand(0, iv), shake: 0, poison: [], rarity: 0, prog: 0, edge: Math.floor(rand(0, 6)), tilledT: 0, tilledBy: -1, starter: false, inb: {}, work: 0, broken: false, boost: 0, cyc: 0, ct: rand(0, 1.5) };
    this.fields.push(f);
    this.burst(s.x, .4, s.z, 0x8fe36a, 30, 2.5, .2, .8);
    return f;
  }
  /** adjacent living tiles */
  neighbours(f: Field) { const me = this.slots[f.slot]; return this.fields.filter(o => o !== f && o.alive && hexDist(me, this.slots[o.slot]) === 1); }
  /** neighbour bonus: the tile itself and every adjacent tile of the same type each add bonusBase + their upgrade bonus */
  tileBonus(f: Field) {
    let b = tileContrib(this.cfg, f.rarity);
    for (const o of this.neighbours(f)) if (o.type === f.type) b += tileContrib(this.cfg, o.rarity);
    return b;
  }
  /** production multiplier = 1 + neighbour bonus */
  prodMult(f: Field) { return 1 + this.tileBonus(f) + (isBuilding(f.type) || this.isForest(f) ? 0 : this.wellBonus()); }
  // ---------- 23.11.2026 tile rules: level 1..3, processing chains, well ----------
  /** highest rarity index (tiles.maxLevel 3 -> rarity 0..2) */
  get maxR() { return Math.max(0, (this.cfg.tiles.maxLevel ?? 99) - 1); }
  /** tiles that went into a field: 1 + all steps of reached levels + progress (level 3 = 4 tiles) */
  tilesOf(f: Field) { let n = 1 + f.prog; for (let k = 0; k < f.rarity; k++) n += tileCost(this.cfg, k); return n; }
  /** processing chain: tiles of type t that may still be built (Infinity = no chain) */
  chainLeft(t: FruitType) {
    const C = this.cfg.chains?.[t]; if (!C) return Infinity;
    const from = Array.isArray(C.from) ? C.from : [C.from];
    const top = this.fields.filter(f => f.alive && from.includes(f.type) && f.rarity >= this.maxR).length;
    const used = this.fields.filter(f => f.alive && f.type === t).reduce((a, f) => a + this.tilesOf(f), 0);
    return top - used;
  }
  /** can a tile of type t go onto this slot: free slot = new level-1 tile, same type below the top = next tile of it; never over another type */
  slotOK(t: FruitType, slot: number) {
    const s = this.slots[slot]; if (!slotFits(this.cfg, s, t)) return false;
    if (!this.rsMode && this.chainLeft(t) <= 0) return false; // 26.11.2026 research: the techtree is the gate, no chain rules
    const f = this.fieldAt(slot);
    if (f) return this.cfg.fields.stacking !== false && f.alive && f.type === t && f.rarity < this.maxR; // 25.11.2026 stacking: false = no tile levels
    if (this.cfg.fields.unique && t !== 'soil' && this.fields.some(o => o.alive && o.type === t)) return false; // 29.11.2026 any number of empty beds // 25.11.2026: every field type only once
    const nx = this.rsMode ? undefined : this.cfg.chains?.[t]?.nextTo; // stage 2 (Bäckerei): new tile only next to its secondary building (Brunnen)
    return !nx || this.fields.some(o => o.alive && o.type === nx && hexDist(s, this.slots[o.slot]) === 1);
  }
  placeSlots(t: FruitType) { const out: number[] = []; for (let i = 0; i < this.slots.length; i++) if (this.slotOK(t, i)) out.push(i); return out; }
  /** Brunnen: production bonus for every crop field, by the level of the best working well */
  wellBonus() {
    const B = this.cfg.buildings.well?.cropBonus; if (!B?.length) return 0;
    let r = -1; for (const f of this.fields) if (f.alive && f.type === 'well' && !f.broken) r = Math.max(r, f.rarity);
    return r < 0 ? 0 : B[Math.min(r, B.length - 1)];
  }
  /** crops produce in proportion to their HP; buildings run fully until they are broken (0 HP), then stand still until repaired */
  hpF(f: Field) { if (isBuilding(f.type)) return f.broken ? 0 : 1; return f.maxHp > 0 ? clamp(f.hp / f.maxHp, 0, 1) : 0; }
  /** average items per second of a tile (bonus, double harvest, coop blueberries, HP; without tilling); buildings: at full input */
  rate(f: Field) { return f.alive ? this.baseRate(f.type) * this.prodMult(f) * this.hpF(f) : 0; }
  /** items per second of a level-0 tile of this type without neighbours */
  baseRate(t: FruitType) {
    if (isBuilding(t)) { const B = this.cfg.buildings[t]; return 1 / Math.max(.1, B.interval ?? B.time ?? 1); }
    const P = this.cfg.plants[t]; if (!P) return 0;
    const dbl = Math.min(1, this.cfg.upgrades.doubleHarvest.step * this.yieldLv[t]);
    let n = (P.amount || 1) * (1 + dbl + this.fertYield(t));
    if (coopCrop(t)) n += this.f(this.cfg.coop.xpYieldExponent) - 1; // 24.11.2026: all three start berries alike (25.11.2026 + pea)
    return n / this.cropPeriod(t);
  }
  /** s per harvested item of a level-0 field: crop cycle (grow + all strokes at the base rake speed) / plants, else plants.x.interval */
  cropPeriod(t: FruitType) {
    const P = this.cfg.plants[t]!; if (!this.cycle || forestType(this.cfg, t)) return P.interval;
    const c = this.cycOf({ type: t } as Field), n = this.plantsPer;
    return (c.grow + n * this.strokesOf(t) * this.cfg.rake.cooldown * this.fieldF(t)) / n;
  }
  fieldOf(type: FruitType) { return !!this.fields.find(f => f.type === type); }
  /** field / building a weapon needs on the farm (balancing weaponNeeds, fallback: building of SOURCE_OF, else its own fruit field) */
  weaponNeed(id: SkillId): FruitType { return (this.cfg.weaponNeeds?.[id] ?? SOURCE_OF[id] ?? id) as FruitType; }
  /** 24.11.2026: weapon may be offered only while its field / building stands */
  weaponReady(id: SkillId) { const t = this.weaponNeed(id); return this.fields.some(f => f.alive && f.type === t); }
  /** player level from which a tile type comes into the level-up pool (plants / buildings minLevel) */
  minLevelOf(t: FruitType) { return (isBuilding(t) ? this.cfg.buildings[t]?.minLevel : this.cfg.plants[t]?.minLevel) ?? 0; }
  /** can this player's current build card go on that slot? new tile: free slot or another type (overbuild); upgrade: a tile of that type */
  canPlace(p: Player, slot: number) {
    if (!p.placing || !slotFits(this.cfg, this.slots[slot], p.placing)) return false;
    if (p.placeMode === 'any') return this.slotOK(p.placing, slot);
    const f = this.fieldAt(slot), same = !!f && f.alive && f.type === p.placing;
    return p.placeMode === 'stack' ? same : !same;
  }
  place(id: number, slot: number) {
    const p = this.player(id); if (p && p.mycPlace && this.phase === 'lvl') { this.putMycel(p, slot); return; } // 26.11.2026 Myzelle
    if (!p || !p.placing || this.phase !== 'lvl' || !this.canPlace(p, slot)) return;
    this.placeField(slot, p.placing); p.placing = null; p.picked = true;
    if (p.rsPlace) { p.rsPlace = false; p.rsUi = 1; this.emit({ k: 'rsPlaced', p: p.id, s: slot }); } // 25.11.2026 researched field is down: on to the next idea (panel)
    this.checkAllPicked();
  }
  hurtField(f: Field, dmg: number) {
    if (!f.alive || f.hp <= 0 || this.phase === 'over') return;
    // the starting fields only become vulnerable once every other garden field is down to 0 HP
    if (f.starter && this.fields.some(o => !o.starter && o.hp > 0 && !this.isForest(o))) { f.shake = .12; this.emit({ k: 'imm', x: r2(f.x), z: r2(f.z) }); return; }
    f.hp -= dmg; f.shake = .25; this.sfx('plants.eaten.' + f.type, f.x, f.z);
    this.num(f.x, f.z, dmg, 'f');
    if (f.hp <= 0 && isBuilding(f.type)) { // building: knocked out, stands still until it is repaired to full with the rake
      f.hp = 0; if (!f.broken) { f.broken = true; f.work = 0; this.burst(f.x, .8, f.z, 0x6a5a4a, 40, 3, .3, 1.2, { g: 3 }); this.emit({ k: 'broken', s: f.slot }); this.sfx('build.break', f.x, f.z); }
      if (!this.chestAtk && this.fields.every(x => x.hp <= 0 || this.isForest(x))) this.gameOver();
    } else if (f.hp <= 0) { // fields do not break: they wilt at 0 HP, produce nothing and can be raked back to health (no XP)
      f.hp = 0;
      this.burst(f.x, .5, f.z, 0x8a6a3a, 40, 3, .25, 1, { g: 6 });
      this.emit({ k: 'fieldDead', s: f.slot }); this.sfx('plants.die.' + f.type, f.x, f.z);
      if (!this.chestAtk && this.fields.every(x => x.hp <= 0 || this.isForest(x))) this.gameOver();
    }
  }
  spawnFruit(type: FruitType, tier: number, fx: number, fy: number, fz: number, tx: number, tz: number, src: number, ty = 0) {
    const T = .55;
    const fr: Fruit = {
      id: this.nid++, type, tier, val: this.cfg.fruit.tierValue[tier], x: fx, y: fy, z: fz,
      vx: (tx - fx) / T, vy: (ty - fy + .5 * 9.8 * T * T) / T, vz: (tz - fz) / T,
      state: 'fly', src, born: this.time, bounce: 0, r: (type === 'cab' ? .14 : type === 'nut' ? .07 : .08) * this.cfg.fruit.tierScale[tier],
      ct: 0, fx: 0, fy: 0, fz: 0, collector: null, tx: 0, tz: 0, mt: 0,
    };
    this.fruits.push(fr); return fr;
  }
  /** harvest of a field; fromBush = area raked per triangle: the harvest is shaken loose and falls out of the plants
   *  of the raked triangles (weighted by area) instead of at the rim corner */
  produce(f: Field, fromBush: number[] | null = null) {
    const crop = !!this.cycle && !this.isForest(f), dbl = crop ? this.doubleChance(f) : Math.min(1, this.cfg.upgrades.doubleHarvest.step * this.yieldLv[f.type]);
    let n = (this.cfg.plants[f.type]!.amount || 1) * (1 + Math.floor(dbl) + (Math.random() < dbl % 1 ? 1 : 0)); // 24.11.2026: bonus = chance of a double yield
    if (f.type === 'lemon') this.emit({ k: 'lemonZap', s: f.slot }); // lightning jumps between the lemons
    if (f.type === 'chili') this.emit({ k: 'chiliGlow', s: f.slot }); // the bed glows up like lava (breathing)
    if (coopCrop(f.type)) { // coop: more berries (all three start berries alike, 24.11.2026; 25.11.2026 + pea)
      const extra = this.f(this.cfg.coop.xpYieldExponent) - 1;
      n += Math.floor(extra) + (Math.random() < extra % 1 ? 1 : 0);
    }
    n -= this.routeOut(f, f.type, n); // adjacent buildings that process this crop take it right away
    // the energy pulse on the rim reached the next corner: the harvest drops there
    f.edge = (f.edge + 1) % 6;
    const H = hexR(this.cfg);
    if (this.isForest(f)) { // tree: nuts drop out of the crown and roll a bit around the trunk (no magnet: walk there to pick them up)
      const [r0, r1] = this.cfg.plants[f.type]!.dropRadius || [.5, 1.6];
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2), d = rand(r0, r1);
        const [tx, tz] = this.clampArena(f.x + Math.cos(a) * d, f.z + Math.sin(a) * d); // never out of reach behind the forest edge
        const ch = this.cfg.enemies.squirrel?.crownHeight ?? 2.4;
        this.spawnFruit(f.type, 0, f.x + Math.cos(a) * Math.min(d * .5, 1.1), ch, f.z + Math.sin(a) * Math.min(d * .5, 1.1), tx, tz, f.slot);
      }
    } else if (fromBush) { // same plant layout as the view: one plant at the centroid of each triangle
      const tot = fromBush.reduce((s, x) => s + x, 0);
      for (let i = 0; i < n; i++) {
        let r = rand(0, tot), k = 0; while (k < 5 && r > fromBush[k]) { r -= fromBush[k]; k++; }
        const [bx, bz] = triPlant(f.x, f.z, H, k);
        const a = rand(0, Math.PI * 2), d = rand(.25, .7);
        this.spawnFruit(f.type, 0, bx + rand(-.2, .2), .75, bz + rand(-.2, .2), bx + Math.cos(a) * d, bz + Math.sin(a) * d, f.slot);
      }
    } else {
      const ca = cornerAngle(f.edge), cx = f.x + Math.cos(ca) * H, cz = f.z + Math.sin(ca) * H;
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2), d = rand(0, this.cfg.fruit.cornerScatter);
        this.spawnFruit(f.type, 0, cx, .5, cz, cx + Math.cos(a) * d, cz + Math.sin(a) * d, f.slot);
      }
    }
    f.shake = .18; this.sfx('plants.produce.' + f.type, f.x, f.z);
  }
  /** crop cycle (23.11.2026 Basti): the field grows for grow s, then it is ripe and only yields when raked: no passive harvest.
   *  The harvest time only runs while the field is being raked (pauses allowed), up to harvest s in total; then it grows again.
   *  Raking while it grows speeds the growth up (rakeGrow x, 8 s -> 4 s). Trees (forest) keep producing steadily. */
  get cycle() { return this.cfg.fields.cycle; }
  /** grow / harvest s of a crop: per plant (plants.x.grow / harvest), else the default of fields.cycle */
  cycOf(f: Field) { const C = this.cycle!, P = this.cfg.plants[f.type], k = this.fieldF(f.type); return { grow: (P?.grow ?? C.grow) * k, harvest: (P?.harvest ?? C.harvest) * k }; }
  /** 26.11.2026 Feld-Upgrades: grow and harvest time factor of a fruit (fields.upgrade.factor ^ level) */
  fieldF(t: FruitType) { const U = this.cfg.fields.upgrade; return U ? Math.pow(U.factor, Math.min(U.max, this.fieldLv[t] ?? 0)) : 1; }
  growField(f: Field, k: number, dt: number) {
    const C = this.cycle, iv = this.cfg.plants[f.type]!.interval;
    if (!C || this.isForest(f)) { f.t -= k; while (f.t <= 0) { f.t += iv; this.produce(f); } return; }
    if (f.cyc === 0) return; // ripe: waits for the rake (24.11.2026: one plant per stroke, see tillGrow)
    // 24.11.2026 (Basti): raking no longer speeds the growth up, production bonus = chance of a double yield instead of faster growth
    f.ct += dt * this.hpF(f); if (f.ct >= this.cycOf(f).grow) { f.cyc = 0; f.ct = 0; this.emit({ k: 'cropRipe', s: f.slot }); }
  }
  /** plants per field and rake strokes per plant (24.11.2026: every stroke harvests exactly one plant, plants with a longer harvest need strokes strokes) */
  get plantsPer() { return this.cycle?.plants ?? 6; }
  strokesOf(t: FruitType) { return this.cfg.plants[t]?.strokes ?? 1; }
  /** chance of a double yield per harvested plant: production bonus (neighbours, level, well) + Doppelernte, HP share no longer matters here */
  doubleChance(f: Field) { return this.prodMult(f) - 1 + Math.min(1, this.cfg.upgrades.doubleHarvest.step * this.yieldLv[f.type]) + this.fertYield(f.type); } // 27.11.2026 + Dünger
  /** rake stroke on a crop: the only way to harvest. Ripe field: every strokesOf strokes one plant is picked (in plantOrder), its fruit drops out of that plant;
   *  after the last plant the field grows again. While it grows, raking does nothing for the crop (24.11.2026). */
  tillGrow(f: Field, s: number, tri: number[]) {
    const C = this.cycle, iv = this.cfg.plants[f.type]!.interval;
    if (C && !this.isForest(f)) {
      if (f.cyc !== 0) return;
      // 26.11.2026 Feld-Upgrades: a stroke counts 1 / factor (level 5: ~3 strokes of work per stroke), so the harvest is shorter by the same factor
      const st = this.strokesOf(f.type), a = Math.floor(f.ct / st + 1e-6);
      f.ct += 1 / this.fieldF(f.type);
      this.pickPlants(f, a, Math.min(this.plantsPer, Math.floor(f.ct / st + 1e-6)));
      void s; return;
    }
    f.t -= s; while (f.t <= 0) { f.t += iv; this.produce(f, tri); }
  }
  /** 26.11.2026 plants a..b-1 (plantOrder) of a ripe field are picked; all picked -> it grows again */
  pickPlants(f: Field, a: number, b: number) {
    for (let j = a; j < b; j++) { const k = plantOrder(f.slot)[j] ?? 0; const one = [0, 0, 0, 0, 0, 0]; one[k] = 1; this.produce(f, one); }
    if (b >= this.plantsPer) { f.cyc = 1; f.ct = 0; f.at = 0; f.az = false; this.emit({ k: 'cropDone', s: f.slot }); }
  }
  /** 26.11.2026 Myzellen: s for one plant of the auto harvest (mycel.times by Myzellen, x Feld-Upgrade factor, spread over the plants), 0 = none */
  mycIv(f: Field) { const M = this.cfg.mycel, n = f.myc ?? 0; if (!M || n <= 0 || !this.cycle || isBuilding(f.type) || this.isForest(f)) return 0; return M.times[Math.min(n, M.times.length) - 1] * this.fieldF(f.type) / this.plantsPer; }
  /** a ripe field with Myzellen harvests itself: every mycIv s the next plant gets a yellow lightning (flash s), then its fruit pops out */
  autoHarvest(f: Field, dt: number) {
    const iv = this.mycIv(f); if (!iv || f.cyc !== 0 || f.hp <= 0 || !this.mycOn) return; // 29.11.2026 no Myzel left: the Myzellen rest
    const st = this.strokesOf(f.type), j = Math.floor(f.ct / st + 1e-6); if (j >= this.plantsPer) return;
    f.at = (f.at ?? 0) + dt;
    const fl = Math.min(this.cfg.mycel!.flash, iv * .8);
    if (!f.az && f.at >= iv - fl) { f.az = true; this.emit({ k: 'myz', s: f.slot, j: plantOrder(f.slot)[j] ?? 0, d: r2(fl) }); }
    if (f.at >= iv) { f.at -= iv; f.az = false; f.ct = (j + 1) * st; this.pickPlants(f, j, j + 1); }
  }
  /** short card line of a tile type: crop "2 {asp} / 10 s", source "{water} / 4 s", processor "3 {wheat} → {flour}" */
  tileLine(t: FruitType) {
    const nf = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
    if (!isBuilding(t)) { const P = this.cfg.plants[t]!; return `${P.amount || 1} {${t}} / ${nf(this.cropPeriod(t))} s`; }
    const B = this.cfg.buildings[t];
    if (B.interval) return `{${B.makes}} / ${nf(B.interval)} s`;
    const ins = B.needs ? Object.entries(B.needs).map(([k, v]) => `${v} {${k}}`).join(' + ') : `${B.count ?? 1} × ${(B.needsAny || []).map(k => `{${k}}`).join('')}`;
    return `${ins} → {${B.makes}}`;
  }
  /** room for one more of this item in building b's input stock */
  roomFor(b: Field, item: FruitType) {
    if (!isBuilding(b.type) || !b.alive || b.broken || !accepts(this.cfg, b.type, item)) return false;
    const B = this.cfg.buildings[b.type], buf = B.buffer ?? 3;
    if (B.needs && B.needs[item]) return (b.inb[item] || 0) < B.needs[item]! * buf;
    const tot = (B.needsAny || []).reduce((a, k) => a + (b.inb[k] || 0), 0);
    return tot < (B.count ?? 1) * buf;
  }
  /** hands up to n items of a tile's yield to adjacent buildings that process them (emptiest first); returns how many were taken */
  routeOut(f: Field, item: FruitType, n: number) {
    let k = 0;
    for (; k < n; k++) {
      let best: Field | null = null, bs = 1e9;
      for (const o of this.neighbours(f)) if (this.roomFor(o, item)) { const st = o.inb[item] || 0; if (st < bs) { bs = st; best = o; } }
      if (!best) break;
      best.inb[item] = (best.inb[item] || 0) + 1;
      this.emit({ k: 'feed', s: f.slot, b: best.slot, t: FRUITS.indexOf(item) });
    }
    return k;
  }
  /** inputs complete for one batch? then take them out of the stock */
  takeBatch(f: Field) {
    const B = this.cfg.buildings[f.type as BuildingType];
    if (B.needs) {
      for (const [k, v] of Object.entries(B.needs)) if ((f.inb[k as FruitType] || 0) < v!) return false;
      for (const [k, v] of Object.entries(B.needs)) f.inb[k as FruitType]! -= v!;
      return true;
    }
    const list = B.needsAny || [], need = B.count ?? 1;
    if (f.type === 'press') { // Saftpresse (23.11.2026): one berry per batch, the one with the largest stock, until it runs out
      const k = list.filter(x => (f.inb[x] || 0) >= need).sort((a, b) => (f.inb[b] || 0) - (f.inb[a] || 0))[0];
      if (!k) return false;
      f.inb[k]! -= need; f.jb = k as Berry; return true;
    }
    if (list.reduce((a, k) => a + (f.inb[k] || 0), 0) < need) return false;
    for (let i = 0; i < need; i++) { const k = list.reduce((m, x) => (f.inb[x] || 0) > (f.inb[m] || 0) ? x : m, list[0]); f.inb[k]!--; } // a bit of everything: largest stock first
    return true;
  }
  /** building finished one item: to an adjacent building that wants it, else it is put down in front of the building (pick up there) */
  buildingOut(f: Field) {
    const B = this.cfg.buildings[f.type as BuildingType], item = B.makes;
    this.emit({ k: 'bdone', s: f.slot, b: BUILDINGS.indexOf(f.type as BuildingType) });
    if (f.type === 'press' && this.cfg.juice) { // juice is drunk right away: XP, twice the XP rate of a crop field while pressing (faster with the press level)
      const J = this.cfg.juice, xv = J.xpFactor * (this.cfg.xp.fieldPerSecond ?? .5) * (B.time ?? 1) * (this.cfg.xp.gain ?? 1) * this.f(this.cfg.coop.xpValueExponent);
      // 23.11.2026 (Basti): the juice runs into a little bottle that hops onto the tile, the bottles stand in a row to be picked up
      const jb = BERRIES.indexOf(f.jb ?? 'blue'), used = new Set(this.fruits.filter(x => x.src === f.slot && x.sk !== undefined && x.state !== 'collect').map(x => x.sk!));
      for (let i = 0; i < BOTTLE_ROW.length; i++) if (!used.has(i)) {
        const [lx, lz] = BOTTLE_ROW[i], fr = this.spawnFruit('juice', 0, f.x + BOTTLE_SPOUT[0], .12, f.z + BOTTLE_SPOUT[1], f.x + lx, f.z + lz, f.slot, BOTTLE_Y);
        fr.sk = i; fr.gy = BOTTLE_Y; fr.lx = lx; fr.lz = lz; fr.r = .06; fr.jb = jb; fr.xv = xv; return;
      }
      this.xpNow.j += xv; this.addXP(xv); // the row is full: drunk right there
      this.emit({ k: 'juice', s: f.slot, b: jb, v: Math.round(xv * 10) / 10 });
      return;
    }
    for (let n = Math.max(1, B.amount ?? 1); n > 0; n--) this.putOut(f, item, B);
  }
  /** one finished item: to an adjacent building that wants it, onto the egg pyramid (hens), else down in front of the building */
  putOut(f: Field, item: FruitType, B: Balancing['buildings'][BuildingType]) {
    if (this.routeOut(f, item, 1)) return;
    if (B.stack) { // hens: the eggs are stacked neatly into a square pyramid next to the coop
      const used = new Set(this.fruits.filter(x => x.src === f.slot && x.sk !== undefined && x.state !== 'collect').map(x => x.sk!));
      const n = pyramidCount(B.stack);
      for (let i = 0; i < n; i++) if (!used.has(i)) {
        const [lx, ly, lz] = eggSlot(i, B.stack), fr = this.spawnFruit(item, 0, f.x + rand(-.3, .3), .5, f.z - .3, f.x + lx, f.z + lz, f.slot, ly);
        fr.sk = i; fr.gy = ly; fr.r = .06; return;
      }
    }
    if (item === 'flour') { // 24.11.2026 (Basti): the big flour sack flies out of the mill (audibly) and lands next to the player working there, then it is picked up
      const wk = this.players.filter(q => q.alive).sort((a, b) => (a.id === f.tilledBy ? -1 : 0) - (b.id === f.tilledBy ? -1 : 0) || dist(a, f) - dist(b, f))[0];
      if (wk) {
        const a = Math.atan2(wk.z - f.z, wk.x - f.x) + (Math.random() < .5 ? 1 : -1) * rand(1.1, 1.6), [tx, tz] = this.clampArena(wk.x + Math.cos(a) * 1.25, wk.z + Math.sin(a) * 1.25);
        const fr = this.spawnFruit(item, 0, f.x, 1.5, f.z, tx, tz, f.slot); fr.r = .17;
        this.emit({ k: 'sackFly', x: r2(f.x), z: r2(f.z) }); return;
      }
    }
    f.edge = (f.edge + 1) % 6;
    const H = hexR(this.cfg), ca = cornerAngle(f.edge), cx = f.x + Math.cos(ca) * H * .8, cz = f.z + Math.sin(ca) * H * .8;
    const a = rand(0, Math.PI * 2), d = rand(0, this.cfg.fruit.cornerScatter);
    this.spawnFruit(item, 0, f.x, .9, f.z, cx + Math.cos(a) * d, cz + Math.sin(a) * d, f.slot);
  }
  /** advance a building by s seconds of work: sources make one item every interval, processors work off one batch after another */
  workBuilding(f: Field, s: number) {
    const B = this.cfg.buildings[f.type as BuildingType];
    if (B.interval) { f.t -= s; let n = 0; while (f.t <= 0 && n++ < 8) { f.t += B.interval; this.buildingOut(f); } return; }
    let n = 0;
    while (s > 0 && n++ < 8) {
      if (f.work <= 0) { if (!this.takeBatch(f)) { f.work = 0; return; } f.work = B.time ?? 1; this.emit({ k: 'bwork', s: f.slot, b: BUILDINGS.indexOf(f.type as BuildingType), j: f.jb ? BERRIES.indexOf(f.jb) : -1 }); }
      const d = Math.min(s, f.work); f.work -= d; s -= d;
      if (f.work <= 1e-6) { f.work = 0; this.buildingOut(f); }
    }
  }
  /** 23.11.2026 (Basti): processing buildings only work while someone works at them (raking keeps them going for tillDuration s)
   *  and has the ingredients; sources (well, cow) keep running by themselves */
  tickBuilding(f: Field, dt: number) {
    if (!f.alive || f.broken || f.type === 'compost' || f.type === 'myco' || f.type === 'soil' || (f.type === 'press' && this.bMode)) return; // 27.11.2026 the Kompostierer only works by hand (tickCompost); 29.11.2026 Manufaktur, leeres Beet, neue Saftpresse: tickBld
    const B = this.cfg.buildings[f.type as BuildingType];
    if (!B.interval && f.tilledT <= 0) return;
    const pressing = f.type === 'press' && (f.work > 0 || this.batchReady(f));
    this.workBuilding(f, dt * this.prodMult(f));
    if (pressing && f.jb && this.cfg.juice) { // bar of this berry fills with active pressing time; each fill: +1 % debuff duration
      const J = this.juice[f.jb]; J.w += dt;
      if (J.w >= this.cfg.juice.fill) { J.w -= this.cfg.juice.fill; J.lv++; this.emit({ k: 'juiceUp', s: f.slot, b: BERRIES.indexOf(f.jb), lv: J.lv }); }
    }
  }
  /** a processor has the inputs for its next batch */
  batchReady(f: Field) {
    const B = this.cfg.buildings[f.type as BuildingType];
    if (B.needs) return Object.entries(B.needs).every(([k, v]) => (f.inb[k as FruitType] || 0) >= v!);
    const need = B.count ?? 1; return f.type === 'press' ? (B.needsAny || []).some(x => (f.inb[x] || 0) >= need) : (B.needsAny || []).reduce((a, k) => a + (f.inb[k] || 0), 0) >= need;
  }
  /** items in a player's bag (weapon fruit = their ammo) */
  bagCount(p: Player, t: FruitType) { const k = this.ammoKey(p, t); return k ? p.ammo[k] : p.inv[t] || 0; }
  /** ammo pool holding this item: weapon fruit, or goods that are a learned weapon's ammo (flour, eggs, fried eggs) */
  ammoKey(p: Player, t: FruitType): SkillId | null { return isWeaponFruit(t) ? t : SKILLS.find(k => AMMO_OF[k] === t && p.skills[k].learned) ?? null; }
  /** a rake stroke on a building: repair it if damaged, otherwise put matching goods from the bag in and speed up the work */
  tillBuilding(p: Player, f: Field, k: number) {
    const T = this.cfg.tiles;
    if (f.broken || f.hp < f.maxHp) {
      f.hp = Math.min(f.maxHp, f.hp + T.repairPerStroke * f.maxHp * k);
      if (f.hp >= f.maxHp && f.broken) { f.broken = false; this.emit({ k: 'repaired', s: f.slot }); this.sfx('build.repaired', f.x, f.z); }
      else this.emit({ k: 'repair', s: f.slot });
      return;
    }
    if (f.type === 'compost' || f.type === 'myco' || f.type === 'soil' || (f.type === 'press' && this.bMode)) return; // 27.11.2026 nothing to put in: the mushrooms are the team's stock (29.11.2026 same for the new buildings)
    const B = this.cfg.buildings[f.type as BuildingType];
    let fed = 0;
    let feedList = [...Object.keys(B.needs || {}), ...(B.needsAny || [])] as FruitType[];
    if (f.type === 'press') feedList = [...feedList].sort((a, b) => this.bagCount(p, b) - this.bagCount(p, a)); // the berry there is most of first
    for (const it of feedList) {
      if (f.type === 'press' && fed > 0) break; // one berry at a time
      while (fed < T.feedPerStroke && this.bagCount(p, it) >= 1 && this.roomFor(f, it)) {
        const ak = this.ammoKey(p, it); if (ak) p.ammo[ak]--; else p.inv[it]!--;
        f.inb[it] = (f.inb[it] || 0) + 1; fed++;
        this.emit({ k: 'feed', s: -1, p: p.id, b: f.slot, t: FRUITS.indexOf(it) });
      }
    }
    void k; // 23.11.2026: no extra work per stroke any more - the building runs in real time while it is being worked (tickBuilding)
  }
  /** XP of one item: crops are balanced so every field gives the same XP per minute (xp.fieldPerSecond / items per second
   *  of a common field of that type); goods from buildings have their own value (items.<type>.xp) */
  itemXP(t: FruitType) {
    const P = this.cfg.plants[t], I = this.cfg.items[t];
    if (P && !isBuilding(t)) {
      // 24.11.2026: every harvested plant gives xp.perPlant XP per rake stroke it took, split over its fruit -> every stroke on a ripe field is worth the same
      if (this.cycle && !forestType(this.cfg, t) && this.cfg.xp.perPlant) return this.cfg.xp.perPlant * this.strokesOf(t) / (P.amount || 1);
      const ref = this.cfg.xp.fieldPerSecond ?? .5; return ref / ((P.amount || 1) / P.interval);
    }
    return I?.xp ?? 0;
  }
  collectFruit(fr: Fruit, p: Player) {
    if (fr.xv !== undefined) { // juice bottle: drunk right away = XP (not into the bag)
      const xv = fr.nx ? 0 : fr.xv; this.xpNow.j += xv; this.addXP(xv);
      this.emit({ k: 'collect', p: p.id, t: FRUITS.indexOf(fr.type), tier: 0, x: r2(p.x), z: r2(p.z) });
      this.emit({ k: 'juice', s: -1, p: p.id, b: fr.jb ?? 2, v: Math.round(xv * 10) / 10, x: r2(p.x), z: r2(p.z) });
      return;
    }
    const v = fr.val, xp = fr.nx || this.rsMode ? 0 : this.itemXP(fr.type) * (fr.xm ?? 1); // 26.11.2026 research: XP only from Myzel-XP orbs
    if (xp > 0) { const xv = v * xp * (this.cfg.xp.gain ?? 1) * this.f(this.cfg.coop.xpValueExponent); this.collectedXP += v * xp; if (fr.src === -1) this.xpNow.e += xv; else this.xpNow.h += xv; this.addXP(xv); }
    this.markKnown(fr.type); // 29.11.2026 a "new fruit" from the chest is one the team never had
    if (fr.type === 'nut') p.nuts += v;
    else if (SKILLS.some(k => AMMO_OF[k] === fr.type && p.skills[k].learned)) { const k = SKILLS.find(k => AMMO_OF[k] === fr.type && p.skills[k].learned)!; p.ammo[k] += v; p.collected[k] += v; } // Mehl / Spiegeleier: ammo once their weapon is learned
    else if (isWeaponFruit(fr.type)) { const o = this.comboOwner(p, fr.type); if (o) p.ammo[o.id] += v * o.f; else p.ammo[fr.type] += v; p.collected[fr.type] += v; } // merged sub weapon: its fruit feeds the combo
    else { // wheat and goods: into the bag (to feed buildings), healing right away
      const I = this.cfg.items[fr.type] ?? {}; p.inv[fr.type] = (p.inv[fr.type] || 0) + v;
      if (I.heal) p.hp = Math.min(this.maxHp, p.hp + I.heal * v);
    }
    this.emit({ k: 'collect', p: p.id, t: FRUITS.indexOf(fr.type), tier: fr.tier, x: r2(p.x), z: r2(p.z) });
  }
  /** 25.11.2026 (Basti): fruits merge from 3 on, more often and from a bigger radius (fruit.mergeRadius): the same kind
   *  and tier lying within that distance of the oldest one join, whatever field they came from -> far fewer objects. */
  mergeFruit() {
    const F = this.cfg.fruit, M = F.mergeCount, R2 = (F.mergeRadius ?? 1.2) ** 2;
    for (let tier = 0; tier < F.tierValue.length - 1; tier++) {
      const list = this.fruits.filter(x => x.state === 'ground' && x.tier === tier && x.sk === undefined && x.xv === undefined && !x.nx && x.xm === undefined).sort((a, b) => a.born - b.born);
      const used = new Set<Fruit>();
      for (const a of list) {
        if (used.has(a)) continue;
        const grp = [a];
        for (const b of list) { if (grp.length >= M) break; if (b !== a && !used.has(b) && b.type === a.type && (b.x - a.x) ** 2 + (b.z - a.z) ** 2 <= R2) grp.push(b); }
        if (grp.length < M) continue;
        const ax = a.x, az = a.z;
        for (const x of grp) { used.add(x); x.state = 'merge'; x.mt = 0; x.tx = ax; x.tz = az; }
        this.merges.push({ t: .2, type: a.type, src: a.src, tier: tier + 1, x: ax, z: az });
      }
    }
  }
  private merges: { t: number; type: FruitType; src: number; tier: number; x: number; z: number }[] = [];

  // ---------- 26.11.2026 Myzel-XP + character level (research mode) ----------
  /** a killed animal drops its XP as a few glowing yellow-purple orbs */
  dropOrbs(e: Enemy) {
    const O = this.cfg.xp.orbs; if (!O || this.sb) return;
    const E = this.cfg.enemies, S = E.xpScale, w = this.enemyXpMul() / Math.max(.01, S?.base ?? 1);
    const v = (e.boss ? O.boss : O.perKill * w * (e.elite ? E.elite.xpMultiplier : 1) * (E[e.type].xpMul ?? 1)) * this.f(this.cfg.coop.xpValueExponent);
    if (!(v > 0)) return;
    const k = Math.max(1, Math.min(O.maxPer, e.boss ? O.maxPer * 3 : e.elite ? O.maxPer : Math.ceil(v / 1.5)));
    for (let i = 0; i < k; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(1, 2.2);
      this.xorbs.push({ id: this.nid++, x: e.x, y: .5, z: e.z, vx: Math.cos(a) * sp, vy: rand(2.5, 3.6), vz: Math.sin(a) * sp, v: v / k, t: 0, st: 0, p: -1 });
    }
  }
  /** orbs: hop out, lie glowing; a living player within magnet m pulls them in (after life s: the nearest player wherever he is) */
  private tickOrbs(dt: number) {
    const O = this.cfg.xp.orbs; if (!O || !this.xorbs.length) return;
    for (let i = this.xorbs.length - 1; i >= 0; i--) {
      const o = this.xorbs[i]; o.t += dt;
      if (o.st === 0) { o.x += o.vx * dt; o.z += o.vz * dt; o.vy -= 9.8 * dt; o.y += o.vy * dt; if (o.y <= .25 && o.vy < 0) { o.y = .25; o.st = 1; } [o.x, o.z] = this.clampArena(o.x, o.z); continue; }
      let pl = o.st === 2 ? this.player(o.p) : undefined;
      if (!pl || !pl.alive) {
        pl = undefined; let bd = o.t > O.life ? 1e9 : O.magnet;
        for (const p of this.players) if (p.alive) { const d = hypot(p.x - o.x, p.z - o.z); if (d < bd) { bd = d; pl = p; } }
        o.st = pl ? 2 : 1; o.p = pl ? pl.id : -1;
      }
      if (!pl) continue;
      const dx = pl.x - o.x, dz = pl.z - o.z, d = hypot(dx, dz), sp = O.speed * Math.min(1, .35 + o.t * .5);
      if (d < .35) { this.xorbs.splice(i, 1); this.addXP(o.v, pl.id); if (this.cfg.mycel?.perXp && !this.sb) this.mycStock += o.v * this.mycPerXp(); this.emit({ k: 'xo', p: pl.id }); continue; } // 29.11.2026 + Myzel
      const m = Math.min(d, sp * dt); o.x += dx / d * m; o.z += dz / d * m; o.y += (.9 - o.y) * Math.min(1, dt * 6);
    }
  }
  /** one level up: +HP for everyone (healed by that much), research a bit faster, every mycelEvery levels a Myzelle */
  private levelUp(by: number) {
    this.level++; this.rs.lv = this.level;
    const X = this.cfg.xp, hp = X.hpPerLevel ?? 0;
    for (const p of this.players) if (p.alive) p.hp = Math.min(this.maxHp, p.hp + hp);
    this.emit({ k: 'lvUp', lv: this.level, p: by }); this.sfx('player.levelUp', 0, 0);
    if (this.cfg.mycel && X.mycelEvery && this.level % X.mycelEvery === 0) { this.mycPend++; if (by >= 0) this.mycBy = by; }
  }
  /** 29.11.2026 Myzel per XP of an orb: mycel.perXp x (1 + one step every mycel.levelStep team levels) */
  mycPerXp() { const M = this.cfg.mycel; if (!M?.perXp) return 0; return M.perXp * (1 + (M.levelStep ? Math.floor((this.level - 1) / M.levelStep) : 0)); }
  /** 29.11.2026 every Myzelle in a field drains mycel.drain Myzel/s from the team stock; empty stock = no auto harvest */
  mycDrain() { const d = this.cfg.mycel?.drain ?? 0; if (!d) return 0; let n = 0; for (const f of this.fields) if (f.alive && !f.broken && f.myc && !isBuilding(f.type)) n += f.myc; return n * d; }
  private tickMycDrain(dt: number) {
    const D = this.mycDrain(); if (!D) { this.mycOn = true; return; }
    this.mycOn = this.mycStock > 0; this.mycStock = Math.max(0, this.mycStock - D * dt);
  }
  /** Myzellen to place: the earning player (else the first one alive) goes into the top-down view as soon as nothing else is open */
  private tickMycel() {
    if (this.mycPend <= 0 || this.phase !== 'play' || this.players.some(p => p.rsUi === 2 || p.mycPlace)) return;
    if (!this.mycSlots().length) return;
    const p = [this.player(this.mycBy), ...this.players].find(q => q && q.alive && !q.rsUi && !q.rsPlace); if (!p) return;
    p.mycPlace = true; p.placing = null; p.rsUi = 0;
    this.rsLvl = true; this.phase = 'lvl';
    for (const q of this.players) { q.offers = null; q.picked = q !== p; q.intent = { ...emptyIntent(), tapSeq: q.lastTap, cycle: q.lastCycle, berry: q.lastBerry }; for (const k of SKILLS) q.skills[k].firing = false; q.benchWork = false; q.chestWork = false; q.compWork = false; q.shWork = 0; }
    this.emit({ k: 'mycel', p: p.id }); this.sfx('mycel.gain', p.x, p.z);
  }
  /** crop fields that can take one more Myzelle (not the chest, the bench, buildings or trees) */
  mycSlots() {
    const M = this.cfg.mycel; if (!M) return [];
    const out = this.fields.filter(f => f.alive && !isBuilding(f.type) && !this.isForest(f) && (f.myc ?? 0) < M.max).map(f => f.slot);
    if (this.chestAtk && !this.chestBat && this.cfg.mycel?.battery) { const c = this.chestSlot(); if (c >= 0) out.push(c); } // 29.11.2026 a Myzellenbatterie can go into the chest
    return out;
  }
  /** hex slot index of the chest (centre), -1 none */
  chestSlot() { return this.slots.findIndex(s => s.chest); }
  private putMycel(p: Player, slot: number) {
    if (slot >= 0 && slot === this.chestSlot() && this.mycSlots().includes(slot)) { // 29.11.2026 into the chest
      this.chestBat = true; this.mycPend = Math.max(0, this.mycPend - 1); p.mycPlace = false; p.picked = true;
      this.emit({ k: 'mycIn', s: slot, n: 1 }); this.sfx('mycel.place', 0, 0);
      this.checkAllPicked(); return true;
    }
    const f = this.fieldAt(slot); if (!f || !this.mycSlots().includes(slot)) return false;
    f.myc = (f.myc ?? 0) + 1; f.at = 0; f.az = false; this.mycPend = Math.max(0, this.mycPend - 1);
    p.mycPlace = false; p.picked = true;
    this.emit({ k: 'mycIn', s: slot, n: f.myc }); this.sfx('mycel.place', f.x, f.z);
    this.checkAllPicked(); return true;
  }

  // ---------- xp & level ----------
  addXP(v: number, by = -1) {
    if (this.sb) return;
    this.xp += v;
    if (this.rsMode) { while (this.xp >= this.need(this.level)) { this.xp -= this.need(this.level); this.levelUp(by); } return; } // 26.11.2026: level = HP, research speed, Myzellen (no cards)
    while (this.xp >= this.need(this.level)) { this.xp -= this.need(this.level); this.level++; this.pendingLv++; for (const p of this.players) p.ideas++; this.emit({ k: 'idea' }); } // 23.11.2026: every level-up = 1 idea (light bulb) per player
    if (this.pendingLv > 0 && this.phase === 'play') this.openLevelUp();
  }
  openLevelUp() {
    this.phase = 'lvl'; this.lvRound++; this.emit({ k: 'sfx', s: 'ui.levelup' });
    for (const p of this.players) { p.offers = this.offers(p); p.picked = false; p.intent = { ...emptyIntent(), tapSeq: p.lastTap, cycle: p.lastCycle, berry: p.lastBerry }; for (const id of SKILLS) p.skills[id].firing = false; }
    this.emit({ k: 'lvl' });
  }
  pick(id: number, key: string) {
    const p = this.player(id); if (!p || this.phase !== 'lvl' || p.picked || !p.offers) return;
    const o = p.offers.find(x => x.key === key); if (!o) return;
    if (key.startsWith('start_')) { this.startField(p, key.slice(6) as Berry); p.picked = true; this.checkAllPicked(); return; }
    p.taken[key] = (p.taken[key] || 0) + 1;
    this.applyOffer(p, key);
    if (p.placing) return; // field card: player now chooses where to build (see place())
    p.picked = true;
    this.checkAllPicked();
  }
  private checkAllPicked() {
    if (this.rsLvl) { // 25.11.2026 research field placement: over once nobody places any more
      if (this.players.some(p => (p.rsPlace && p.placing) || p.mycPlace)) return;
      this.rsLvl = false; this.phase = 'play';
      for (const p of this.players) { if (p.rsPlace) { p.rsPlace = false; p.rsUi = 1; } p.placing = null; p.offers = null; p.picked = false; p.mycPlace = false; }
      return;
    }
    if (this.players.some(p => !p.picked)) return;
    if (this.startPick) { this.startPick = false; this.started = true; this.phase = 'play'; for (const p of this.players) { p.offers = null; p.picked = false; } return; }
    this.pendingLv--;
    if (this.pendingLv > 0) { this.lvRound++; for (const p of this.players) { p.offers = this.offers(p); p.picked = false; } this.emit({ k: 'lvl' }); }
    else { this.phase = 'play'; for (const p of this.players) { p.offers = null; p.picked = false; } }
  }

  /** start cards: one berry field each (field picture, its shotgun effect) */
  startOffers(): Offer[] {
    const N = this.cfg.names;
    return (this.cfg.arena.startChoice || []).map(t => ({ key: 'start_' + t, cat: 'field' as const, pic: 'field_' + t, title: N.fields[t] ?? t, lines: [`{${t}} ${N.effects?.[t] ?? ''}`] }));
  }
  /** the chosen start field goes onto the first free slot of the ring around the chest; the shotgun fires that berry */
  startField(p: Player, t: Berry) {
    const ring = this.slots.map((sl, i) => i).filter(i => !this.slots[i].forest && !this.slots[i].chest && !this.fieldAt(i)).sort((a, b) => hypot(this.slots[a].x, this.slots[a].z) - hypot(this.slots[b].x, this.slots[b].z));
    const i = ring[0]; if (i === undefined) return;
    const f = this.placeField(i, t); if (f) f.starter = true;
    p.berry = t; this.startTypes.add(t);
  }
  get chestOn() { return !!this.cfg.chest && !this.sb; }
  /** 26.11.2026 (Basti) research mode: the animals attack the chest instead of stealing; chest at 0 HP = lost */
  get chestAtk() { return this.rsMode && this.chestOn && !!this.cfg.chest?.hp; }
  get chestMax() { const C = this.cfg.chest; return (C?.hp ?? 0) * (1 + (C?.upgrade?.step ?? 0) * this.chestLv); } // 27.11.2026 + 25 % of the base HP per Ausbau (additive)
  /** s of work the next Ausbau of the chest costs (chest.upgrade.times, the last value repeats) */
  chestUpCost() { const T = this.cfg.chest?.upgrade?.times ?? [20]; return Math.max(.1, T[Math.min(this.chestLv, T.length - 1)] ?? 20); }
  /** an animal hits the chest */
  hurtChest(e: Enemy, dmg: number) {
    if (this.phase === 'over' || this.chestHp <= 0) return;
    this.chestHp = Math.max(0, this.chestHp - dmg); e.lunge = .2;
    this.emit({ k: 'chestHit', e: e.id }); this.sfx('chest.hit', 0, 0); this.num(0, 0, dmg, 'f');
    if (this.chestHp <= 0) { this.burst(0, .6, 0, 0x6a4a2a, 60, 4, .3, 1.2, { g: 4 }); this.emit({ k: 'chestBreak' }); this.sfx('chest.break', 0, 0); this.gameOver(); }
  }
  /** may this player work at the chest now (hold the harvest action within chest.work m): heal it, or search seeds when it is whole */
  canWorkChest(p: Player) {
    if (!this.chestAtk || !p.alive || p.rsUi || this.phase !== 'play') return false;
    if (!this.cfg.chest!.work) return false; // 29.11.2026 (Basti) no interaction with the chest any more (chest.work: 0)
    if (hypot(p.x, p.z) > this.cfg.chest!.work) return false;
    return this.chestHp < this.chestMax - 1e-6 || !!this.cfg.chest!.upgrade || (seedMode(this.cfg) && !fertMode(this.cfg) && !!seedTarget(this.cfg, this.rs));
  }
  /** chest heals itself (regen), workers heal it (heal each) or, whole, search seeds for the next tree (research.seeds) */
  private tickChest(dt: number) {
    if (!this.chestAtk || this.phase === 'over') return;
    const C = this.cfg.chest!, n = this.players.filter(p => p.alive && p.chestWork).length, M = this.chestMax;
    if (this.chestHp > M) this.chestHp = M; // old saves: Ausbau levels without chest.upgrade no longer count
    const bat = this.chestBat ? C.battery?.regen ?? 0 : 0; // 29.11.2026 (Basti) only with a Myzellenbatterie inside: slow repair by itself
    if (this.chestHp < M) { this.chestHp = Math.min(M, this.chestHp + ((C.regen ?? 0) + bat + n * (C.heal ?? 0)) * dt); return; }
    if (C.upgrade) { // 27.11.2026 (Basti) the whole chest is built up: a small bar, every fill + step x hp max HP
      if (!n) return;
      this.chestUp += dt * n;
      if (this.chestUp >= this.chestUpCost()) { this.chestUp = 0; this.chestLv++; this.chestHp = this.chestMax; this.emit({ k: 'chestUp', lv: this.chestLv }); this.sfx('chest.upgrade', 0, 0); }
      return;
    }
    const tg = n && seedMode(this.cfg) && !fertMode(this.cfg) ? seedTarget(this.cfg, this.rs) : null; if (!tg) return;
    this.rs.sw += dt * n;
    if (this.rs.sw >= seedCost(this.cfg, this.rs)) {
      this.rs.sw = 0; this.rs.trees.push(tg); if (this.rs.seed === tg) this.rs.seed = null;
      const T = this.cfg.research!.trees ?? [];
      this.emit({ k: 'seed', t: T.findIndex(t => t.id === tg) }); this.sfx('research.seed', 0, 0); this.burst(0, 1, 0, 0x9fe060, 40, 3, .15, 1);
    }
  }
  /** techtree: choose the tree the next seed search opens (index in research.trees, only locked ones) */
  chooseSeed(id: number, tree: number) {
    const p = this.player(id), T = this.cfg.research?.trees?.[tree]; if (!p || !T) return false;
    if (fertMode(this.cfg)) { // 27.11.2026 the fertilizer the Kompostierer makes next (any tree below the top level); closes the panel
      if (!fertOpen(this.cfg, this.rs).includes(T.id)) return false;
      if (this.rs.seed !== T.id) { if (fertTarget(this.cfg, this.rs) !== T.id) this.rs.sw = 0; this.rs.seed = T.id; } // 29.11.2026 confirming the default one keeps its progress
      if (p.rsUi === 1) { p.rsUi = 0; p.rsLock |= 5; p.rsFert = false; }
      this.emit({ k: 'rsSeed', p: p.id, t: tree }); return true;
    }
    if (!seedMode(this.cfg) || treeOpen(this.cfg, this.rs, T.id)) return false;
    if (this.rs.seed !== T.id) { this.rs.seed = T.id; this.rs.sw = 0; }
    this.emit({ k: 'rsSeed', p: p.id, t: tree }); return true;
  }
  // ---------- 27.11.2026 Wildpilze + Kompostierer (Dünger) ----------
  /** one wild mushroom pops up somewhere in the outer ring (kind by rarity weight), not on top of another one or a forest tile */
  spawnShroom() {
    const M = this.cfg.mushrooms; if (!M || this.shrooms.length >= M.max) return false;
    const ws = MUSHROOMS.map(k => M.weights[M.kinds[k]?.rarity ?? 'common'] ?? 0), tot = ws.reduce((a, b) => a + b, 0); if (!(tot > 0)) return false;
    let r = Math.random() * tot, k = 0; for (; k < ws.length - 1; k++) { r -= ws[k]; if (r < 0) break; }
    for (let i = 0; i < 12; i++) {
      const a = rand(0, Math.PI * 2), d = Math.sqrt(rand(M.ring[0] ** 2, M.ring[1] ** 2)), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (this.shrooms.some(o => hypot(o.x - x, o.z - z) < 1.5)) continue;
      if (this.fields.some(f => hypot(f.x - x, f.z - z) < hexR(this.cfg) * 1.1)) continue;
      if (inChasm(chasmLayout(this.cfg), x, z, .8)) continue; // 29.11.2026 not in or right at a Schlucht
      this.shrooms.push({ id: this.nid++, k, x, z, t0: this.time }); return true;
    }
    return false;
  }
  private tickShrooms(dt: number) {
    const M = this.cfg.mushrooms; if (!M) return;
    for (let i = this.shrooms.length - 1; i >= 0; i--) if (this.time - this.shrooms[i].t0 > M.life) this.shrooms.splice(i, 1);
    this.shT -= dt; if (this.shT <= 0) {
      this.shT = M.interval;
      // full: the oldest one wilts (its last 2.5 s) and makes room, so rare kinds keep coming even if nobody picks the common ones
      if (this.shrooms.length >= M.max) { const o = this.shrooms.reduce((a, b) => a.t0 <= b.t0 ? a : b); o.t0 = Math.min(o.t0, this.time - M.life + 2.5); }
      else this.spawnShroom();
    }
  }
  /** 28.11.2026 the nearest mushroom within mushrooms.reach m of the player, null with an animal within the rake's reach (fight first) */
  shroomInReach(p: Player) {
    const M = this.cfg.mushrooms; if (!M || !this.shrooms.length || !p.alive || p.rsUi || p.rsPlace || this.phase !== 'play') return null;
    let best: (typeof this.shrooms)[number] | null = null, bd = M.reach ?? 1.8;
    for (const m of this.shrooms) { const d = hypot(m.x - p.x, m.z - p.z); if (d <= bd) { bd = d; best = m; } }
    if (!best) return null;
    const near = this.cfg.rake.range + .6; if (this.enemies.some(e => !e.dead && hypot(e.x - p.x, e.z - p.z) < near)) return null;
    return best;
  }
  /** 28.11.2026 picking takes mushrooms.time s per mushroom (several pickers add up); let go and the progress sinks back.
   *  Done: straight into the team's stock */
  private pickShrooms(dt: number) {
    const M = this.cfg.mushrooms; if (!M || !this.shrooms.length) return;
    const T = Math.max(.05, M.time ?? 1);
    for (let i = this.shrooms.length - 1; i >= 0; i--) {
      const m = this.shrooms[i], pk = this.players.filter(p => p.alive && p.shWork === m.id);
      if (!pk.length) { if (m.pk) m.pk = Math.max(0, m.pk - dt) || undefined; continue; }
      m.pk = (m.pk ?? 0) + dt * pk.length;
      if (m.pk < T) continue;
      this.shrooms.splice(i, 1); this.shStock[m.k] = (this.shStock[m.k] ?? 0) + 1;
      for (const p of pk) p.shWork = 0;
      this.emit({ k: 'shPick', i: m.id, m: m.k, p: pk[0].id, x: r2(m.x), z: r2(m.z) }); this.sfx('mushroom.pick', m.x, m.z);
    }
  }
  /** fertilizer level of a crop (its tree's Dünger): every level + compost.yield harvest */
  fertOf(t: FruitType) { const T = this.cfg.research?.trees?.find(x => x.id === t || x.icon === t); return T ? fertLv(this.rs, T.id) : 0; }
  fertYield(t: FruitType) { return this.rsMode && this.cfg.compost ? (this.cfg.compost.yield ?? 0) * this.fertOf(t) : 0; }
  /** the working Kompostierer (null: none built, wilted or broken) */
  compostField() { return this.rsMode && this.cfg.compost ? this.fields.find(f => f.type === 'compost' && f.alive && !f.broken) ?? null : null; }
  /** may this player compost now (hold the harvest action within compost.work m): a fertilizer is in work and the team has its mushrooms */
  canWorkCompost(p: Player) {
    const f = this.compostField(); if (!f || f.hp < f.maxHp || !p.alive || p.rsUi || this.phase !== 'play') return false;
    if (hypot(p.x - f.x, p.z - f.z) > this.cfg.compost!.work) return false;
    const tg = fertTarget(this.cfg, this.rs); return !!tg && fertAfford(this.cfg, this.shStock, tg);
  }
  /** workers turn the mushrooms into the chosen fertilizer; walking onto the composter with nothing chosen opens the panel (fertilizer tab) */
  private tickCompost(dt: number) {
    const C = this.cfg.compost, f = this.compostField(), st = this.rs; if (!C || !f || !fertMode(this.cfg)) return; // 29.11.2026 Soil: tickBld
    const tg = fertTarget(this.cfg, st), n = this.players.filter(p => p.alive && p.compWork).length;
    if (n && tg && fertAfford(this.cfg, this.shStock, tg)) {
      st.sw += dt * n; f.shake = Math.max(f.shake, .12);
      if (st.sw >= fertCost(this.cfg, st, tg)) {
        st.sw = 0; for (const [i, k] of fertRecipe(this.cfg, tg)) this.shStock[i] -= k;
        const was = treeOpen(this.cfg, st, tg); st.fert[tg] = fertLv(st, tg) + 1; st.seed = null;
        const T = this.cfg.research!.trees ?? [], ti = T.findIndex(t => t.id === tg);
        this.emit({ k: 'fert', t: ti, lv: st.fert[tg], s: f.slot }); this.sfx('compost.done', f.x, f.z); this.burst(f.x, 1, f.z, 0x9fe060, 40, 3, .15, 1);
        if (!was) this.emit({ k: 'seed', t: ti });
        for (const p of this.players) p.compWork = false;
      }
    }
    // 29.11.2026 (Basti) walking onto the composter opens nothing any more: the fertilizer is chosen in the techtree panel only
  }
  // ---------- 29.11.2026 (Basti) Gebäude-Techtree: Thinktank, Truhe durchwühlen, Samen, Pilzkomposter (Soil), Saftpresse, Myzellenmanufaktur ----------
  /** buildings techtree on (research.show): weapons + upgrades off, the buildings with their new rules */
  get bMode() { return this.rsMode && !!this.cfg.research?.show; }
  /** team seed stock per crop; crops ever found as seed (a "new seed" from the chest is one not in this list) */
  seeds: Partial<Record<FruitType, number>> = {}; seedSeen: FruitType[] = [];
  /** fruits the team has had (a "new fruit" from the chest is one not in this list) */
  known: FruitType[] = ['pea'];
  /** s of rummaging in the chest towards the next find */
  rumW = 0;
  /** Pilzkomposter: Soil made so far (price step), the one in work is paid, s of work on it */
  soilN = 0; soilPaid = false; soilW = 0;
  /** Saftpresse: juice in work (fruit, weapon, ordered by), s of pressing; the juice on each weapon (fruit, times pressed) */
  jOrd: { f: FruitType; w: SkillId; by: number } | null = null; jW = 0; wJuice: Partial<Record<SkillId, { f: FruitType; n: number }>> = {};
  /** Myzellenmanufaktur: the battery in work is paid, s of work on it */
  batPaid = false; batW = 0;
  /** the building of this type that works (alive, not broken), null none */
  bldField(t: BuildingType) { return this.fields.find(f => f.type === t && f.alive && !f.broken) ?? null; }
  markKnown(t: FruitType) { if (this.bMode && !this.known.includes(t)) { this.known.push(t); this.emit({ k: 'known', t: FRUITS.indexOf(t) }); } }
  /** a fruit into the player's stock (weapon fruit = ammo, else the bag) */
  giveFruit(p: Player, t: FruitType, n: number) {
    if (isWeaponFruit(t)) { p.ammo[t] += n; p.collected[t] += n; } else p.inv[t] = (p.inv[t] || 0) + n;
    this.markKnown(t);
  }
  /** may this player rummage in the chest (hold the action within chest.rummage.work m) */
  canRummage(p: Player) {
    const R = this.cfg.chest?.rummage; if (!this.bMode || !R || !this.chestOn || !p.alive || p.rsUi || this.phase !== 'play') return false;
    return hypot(p.x, p.z) <= R.work;
  }
  private tickRummage(dt: number) {
    const R = this.cfg.chest?.rummage; if (!R || !this.bMode) return;
    const ws = this.players.filter(p => p.alive && p.chestWork); if (!ws.length) return;
    this.rumW += dt * ws.length;
    if (this.rumW >= R.time) { this.rumW -= R.time; this.rummageFind(ws[Math.floor(Math.random() * ws.length)]); }
  }
  /** one find (chest.rummage.weights): a known fruit, a new fruit, 3 known fruits or a new seed */
  rummageFind(p: Player) {
    const R = this.cfg.chest!.rummage!, W = R.weights, tot = W.known + W.fresh + W.three + W.seed, pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    const kn = R.fruits.filter(t => this.known.includes(t)), fresh = R.fruits.filter(t => !this.known.includes(t)), K = kn.length ? kn : [R.fruits[0]];
    let r = Math.random() * tot; const got: FruitType[] = []; let seed: FruitType | null = null, nw = false;
    if ((r -= W.known) < 0) got.push(pick(K));
    else if ((r -= W.fresh) < 0) { if (fresh.length) { got.push(pick(fresh)); nw = true; } else got.push(pick(K)); }
    else if ((r -= W.three) < 0) for (let i = 0; i < 3; i++) got.push(pick(K));
    else { const ns = R.seeds.filter(t => !this.seedSeen.includes(t)); seed = pick(ns.length ? ns : R.seeds); nw = ns.length > 0; }
    for (const t of got) this.giveFruit(p, t, 1);
    if (seed) { this.seeds[seed] = (this.seeds[seed] ?? 0) + 1; if (!this.seedSeen.includes(seed)) this.seedSeen.push(seed); }
    const t = seed ?? got[0];
    this.emit({ k: 'loot', p: p.id, t: FRUITS.indexOf(t), n: seed ? 1 : got.length, sd: seed ? 1 : 0, nw: nw ? 1 : 0, x: 0, z: 0 });
    this.sfx(seed ? 'research.seed' : 'mushroom.pick', 0, 0); this.burst(0, .9, 0, seed ? 0x9fe060 : 0xffd27a, seed ? 24 : 10, 2, .1, .5);
  }
  // --- Pilzkomposter: mushrooms -> Soil (empty bed, built with the Bauen button) ---
  /** mushroom points one Soil costs now */
  soilCost() { const S = this.cfg.compost?.soil; return S ? S.cost + (S.step ?? 0) * this.soilN : 0; }
  /** points of one mushroom of kind i (by its rarity) */
  shPts(i: number) { const S = this.cfg.compost?.soil, M = this.cfg.mushrooms; return S?.points[M?.kinds[MUSHROOMS[i]]?.rarity ?? 'common'] ?? 1; }
  soilHave() { let n = 0; this.shStock.forEach((k, i) => { n += k * this.shPts(i); }); return n; }
  /** pays a Soil with the commonest mushrooms first; false = not enough / one in work / no composter */
  orderSoil(id: number) {
    const p = this.player(id); if (!p || !this.bMode || !soilMode(this.cfg) || this.soilPaid || !this.compostField()) return false;
    let need = this.soilCost(); if (this.soilHave() < need) return false;
    const order = this.shStock.map((_, i) => i).sort((a, b) => this.shPts(a) - this.shPts(b) || a - b);
    for (const i of order) while (need > 0 && this.shStock[i] > 0) { this.shStock[i]--; need -= this.shPts(i); }
    this.soilPaid = true; this.soilW = 0; this.closeResearch(id); this.emit({ k: 'soilOrder', p: id });
    return true;
  }
  // --- Saftpresse: a juice gives one weapon a debuff ---
  /** fruit for the juice (stock of this player) */
  juiceStock(p: Player, t: FruitType) { return isWeaponFruit(t) ? p.ammo[t] : p.inv[t] ?? 0; }
  orderJuice(id: number, fi: number, wi: number) {
    const p = this.player(id), J = this.cfg.juice, f = FRUITS[fi], w = SKILLS[wi];
    if (!p || !this.bMode || !J?.effects?.[f] || this.jOrd || !this.bldField('press') || !w || !JUICE_WEAPONS.includes(w) || !p.skills[w]?.learned || !this.known.includes(f)) return false;
    const c = J.cost ?? 1; if (this.juiceStock(p, f) + 1e-6 < c) return false;
    if (isWeaponFruit(f)) p.ammo[f] -= c; else p.inv[f] = (p.inv[f] ?? 0) - c;
    this.jOrd = { f, w, by: id }; this.jW = 0; this.closeResearch(id); this.emit({ k: 'juiceOrder', p: id, t: fi, w: wi });
    return true;
  }
  /** s between two debuffs of this weapon (juice.interval / times pressed), 0 = no juice on it */
  juiceIv(w: SkillId) { const j = this.wJuice[w]; return j ? (this.cfg.juice?.interval ?? 8) / Math.max(1, j.n) : 0; }
  /** a hit of weapon w (by player pid): its juice debuff, at most every juiceIv s per player */
  juiceHit(pid: number | undefined, w: SkillId, e: Enemy, dmg: number) {
    const J = this.cfg.juice, jj = this.wJuice[w]; if (!jj || !J?.effects || e.dead) return;
    const p = pid !== undefined ? this.player(pid) : undefined, T = p ? (p.jT ??= {}) : this.jTeam;
    if (this.time - (T[w] ?? -1e9) < this.juiceIv(w) - 1e-6) return;
    const E = J.effects[jj.f]; if (!E) return;
    T[w] = this.time; const pw = E.power ?? 1;
    switch (E.fx) {
      case 'thorns': this.thornBind(e); break;
      case 'frost': if (!e.boss) e.frz = Math.max(e.frz, this.cfg.skills.blue.freeze); break;
      case 'bleed': e.bleed = Math.max(e.bleed, this.cfg.skills.cran.bleedDuration); break;
      case 'shock': if (this.cfg.combos) this.applyShock(e, dmg * pw, { shockTick: this.CB.shock.tick, shockR: this.CB.shock.radius } as ComboStats); break;
      case 'burn': this.ignite(e, { tick: this.cfg.skills.chili.burnTick, dmgPct: pw }); break;
      case 'poison': this.poisonEnemy(e, dmg * pw); break;
    }
    this.emit({ k: 'juiceFx', e: e.id, f: JUICE_FX.indexOf(E.fx), x: r2(e.x), z: r2(e.z) });
    if (E.fx === 'frost') this.emit({ k: 'freeze', x: r2(e.x), z: r2(e.z) });
  }
  /** juice timers of hits without a player (none so far) */
  private jTeam: Partial<Record<SkillId, number>> = {};
  // --- Myzellenmanufaktur: Myzellenbatterien ---
  orderBattery(id: number) {
    const p = this.player(id), B = this.cfg.mycel?.battery; if (!p || !this.bMode || !B || this.batPaid || !this.bldField('myco')) return false;
    if (this.mycStock + 1e-6 < B.cost) return false;
    this.mycStock = Math.max(0, this.mycStock - B.cost); this.batPaid = true; this.batW = 0; this.closeResearch(id); this.emit({ k: 'batOrder', p: id });
    return true;
  }
  // --- leeres Beet: a found seed goes in ---
  plantSeed(id: number, slot: number, fi: number) {
    const p = this.player(id), t = FRUITS[fi], f = this.fieldAt(slot);
    if (!p || !this.bMode || !f || f.type !== 'soil' || !f.alive || !t || !((this.seeds[t] ?? 0) > 0) || !this.cfg.plants[t] || isBuilding(t)) return false;
    this.seeds[t] = (this.seeds[t] ?? 0) - 1;
    this.placeField(slot, t); this.closeResearch(id);
    this.emit({ k: 'planted', p: id, s: slot, t: fi }); this.sfx('research.place', f.x, f.z);
    return true;
  }
  /** a building window (Pilzkomposter, Saftpresse, Manufaktur, seeds at an empty bed); the world pauses like with the techtree */
  openPanel(id: number, kind: PanelKind, slot = -1) {
    const p = this.player(id); if (!p || !this.bMode || p.rsUi || p.rsPlace || this.phase !== 'play') return false;
    if (kind === 'comp' && !this.compostField()) return false;
    if (kind === 'press' && !this.bldField('press')) return false;
    if (kind === 'myco' && !this.bldField('myco')) return false;
    if (kind === 'seed') { const f = this.fieldAt(slot); if (!f || f.type !== 'soil' || !f.alive) return false; }
    p.rsUi = 1; p.pn = kind; p.pnS = slot; this.emit({ k: 'bPanel', p: id, w: PANELS.indexOf(kind) });
    return true;
  }
  /** the building a player works at when holding the action next to it: Pilzkomposter (Soil paid), Saftpresse (juice paid),
   *  Manufaktur (battery paid); old flow: the composter while a fertilizer is affordable */
  workBld(p: Player): Field | null {
    if (!this.bMode) return this.canWorkCompost(p) ? this.compostField() : null;
    if (!p.alive || p.rsUi || this.phase !== 'play') return null;
    const W = this.cfg.compost?.work ?? 1.6; let best: Field | null = null, bd = 1e9;
    for (const [t, on] of [['compost', this.soilPaid], ['press', !!this.jOrd], ['myco', this.batPaid]] as [BuildingType, boolean][]) {
      if (!on) continue; const f = this.bldField(t); if (!f) continue;
      const d = hypot(p.x - f.x, p.z - f.z); if (d <= W && d < bd) { bd = d; best = f; }
    }
    return best;
  }
  /** the three buildings work off what was paid while players hold the action at them */
  private tickBld(dt: number) {
    if (!this.bMode) return;
    const at = (f: Field) => this.players.filter(p => p.alive && p.compWork && p.wkS === f.slot);
    const kf = this.compostField(), S = this.cfg.compost?.soil;
    if (kf && S && this.soilPaid) {
      const ws = at(kf); if (ws.length) { this.soilW += dt * ws.length; kf.shake = Math.max(kf.shake, .12);
        if (this.soilW >= S.time) { this.soilPaid = false; this.soilW = 0; this.soilN++; this.rsPend.push('soil'); for (const p of ws) p.compWork = false;
          this.emit({ k: 'soilDone', s: kf.slot }); this.sfx('compost.done', kf.x, kf.z); this.burst(kf.x, 1, kf.z, 0x9a6a3a, 40, 3, .15, 1); } }
    }
    const pf = this.bldField('press'), J = this.cfg.juice;
    if (pf && J && this.jOrd) {
      const ws = at(pf); if (ws.length) { this.jW += dt * ws.length; pf.shake = Math.max(pf.shake, .12);
        if (this.jW >= (J.time ?? 8)) { const o = this.jOrd, cur = this.wJuice[o.w]; this.jOrd = null; this.jW = 0; for (const p of ws) p.compWork = false;
          this.wJuice[o.w] = cur && cur.f === o.f ? { f: o.f, n: cur.n + 1 } : { f: o.f, n: 1 };
          for (const p of this.players) if (p.jT) p.jT[o.w] = -1e9;
          this.emit({ k: 'juiceDone', s: pf.slot, w: SKILLS.indexOf(o.w), t: FRUITS.indexOf(o.f), n: this.wJuice[o.w]!.n }); this.sfx('compost.done', pf.x, pf.z); this.burst(pf.x, 1, pf.z, FRUIT_BURST[o.f] ?? 0xd0203a, 40, 3, .15, 1); } }
    }
    const mf = this.bldField('myco'), B = this.cfg.mycel?.battery;
    if (mf && B && this.batPaid) {
      const ws = at(mf); if (ws.length) { this.batW += dt * ws.length; mf.shake = Math.max(mf.shake, .12);
        if (this.batW >= B.time) { this.batPaid = false; this.batW = 0; this.mycPend++; this.mycBy = ws[0].id; for (const p of ws) p.compWork = false;
          this.emit({ k: 'batDone', s: mf.slot }); this.sfx('mycel.gain', mf.x, mf.z); this.burst(mf.x, 1, mf.z, 0xc080ff, 40, 3, .15, 1); } }
    }
  }
  /** 29.11.2026 snapshot part of the buildings techtree */
  private bSnap(): Pick<Snap, 'sd' | 'kn' | 'ru' | 'so' | 'jo' | 'wj' | 'bt'> {
    const R = this.cfg.chest?.rummage, S = this.cfg.compost?.soil, J = this.cfg.juice, B = this.cfg.mycel?.battery, q = (v: number) => Math.round(clamp(v, 0, 1) * 1000) / 1000;
    return {
      sd: FRUITS.map(t => this.seeds[t] ?? 0), kn: this.known.map(t => FRUITS.indexOf(t)), ru: R ? q(this.rumW / R.time) : 0,
      so: S ? [this.soilPaid ? 1 : 0, q(this.soilW / S.time), this.soilCost(), this.soilHave()] : undefined,
      jo: J && this.jOrd ? [FRUITS.indexOf(this.jOrd.f), SKILLS.indexOf(this.jOrd.w), q(this.jW / (J.time ?? 8))] : undefined,
      wj: Object.entries(this.wJuice).flatMap(([w, j]) => [SKILLS.indexOf(w as SkillId), FRUITS.indexOf(j!.f), j!.n]),
      bt: B ? [this.batPaid ? 1 : 0, q(this.batW / B.time)] : undefined,
    };
  }
  // ---------- skill stats ----------
  stats(id: SkillId, s: SkillState): SkillStats {
    const base = this.baseStats(id, s);
    if (!s.combo) return base;
    const c = this.comboStats(s); // combo weapon: the main weapon's slot shows/uses the combo numbers
    return { ...base, dmg: c.dmg, dmgPct: c.dmgPct, range: c.range, cd: c.cd, cost: c.cost, need: c.need, shots: c.shots, gap: c.gap, throwDist: c.throwDist };
  }
  baseStats(id: SkillId, s: SkillState): SkillStats {
    const S = this.cfg.skills, U = this.cfg.upgrades;
    const B = S[id] as any;
    const dm = 1 + U.damagePerLevel * s.lvDmg, rm = 1 + U.rangePerLevel * s.lvRange, cd = (id === 'wall' ? this.wallCd() : B.cooldown) * Math.pow(1 - (id === 'pan' ? S.pan.cdStep : U.cooldownPerLevel), s.lvCd);
    const range = id === 'pan' ? B.range + S.pan.rangeStep * s.lvRange : id === 'lemon' || id === 'sling' ? B.range : (id === 'cab' ? S.cab.radius : B.range) * rm; // pan: lure radius +1 m per level // lemon: the range upgrade grows the ball instead (ballR)
    // crossbow: cd = one whole salvo; the salvo upgrade adds bolts that fit into the time the base salvo takes
    const shots0 = id === 'asp' ? Math.max(1, S.asp.burstShots || 1) : 1, shots = id === 'asp' && s.salvoLv > 0 ? U.aspSalvo.shots[Math.min(s.salvoLv, U.aspSalvo.shots.length) - 1] : shots0;
    const size = 1 + U.aspSize.step * s.sizeLv;
    const fl = this.chiliGeom(s.sweepLv), C = S.chili, tick = Math.max(U.chiliTick.min, C.burnTick * Math.pow(U.chiliTick.factor, s.tickLv));
    return {
      ...fl, tick,
      dmg: B.damage * dm, dmgPct: dm, range, cd: id === 'sack' ? B.cooldown : cd, cost: id === 'sack' ? Math.max(S.sack.minCost ?? 1, B.ammoPerShot - S.sack.costStep * s.lvCd) : B.ammoPerShot, dur: id === 'wheat' ? S.wheat.heatTime * (1 + (U.wheatDuration?.step ?? .25) * (s.durLv ?? 0)) : 0,
      need: id === 'wall' ? B.ammoPerShot /* Steinkohle: one post */ : id === 'sack' ? Math.max(S.sack.minCost ?? 1, B.ammoPerShot - S.sack.costStep * s.lvCd) /* Mehlsäcke: one stack */ : this.minAmmo(id, B.ammoPerShot) /* 27.11.2026: no readySeconds minimum any more */, shots, gap: S.asp.burstGap * cd / S.asp.cooldown * (shots0 - 1) / Math.max(1, shots - 1),
      pierce: s.pierce, pf: Math.min(1, S.asp.pierceFactor + U.aspPierceBonus.step * s.pierceBonus),
      // shotgun: random spread (normal distribution, cut at the max cone), +1 pellet per upgrade; missed berries pop for splash x damage
      pellets: (id === 'blue' ? S.blue.pellets : id === 'wshot' ? S.wshot.pellets : S.cran.pellets) + U.cranPellets.step * s.extraPel, cranPierce: Math.min(1, U.cranPierce.step * s.cranPierceLv), splash: Math.min(1, S.cran.splashDamage + U.cranSplash.step * s.mineLv),
      minis: s.minis, gas: Math.min(1, U.cabGas.step * s.gasLv), chains: (S.lemon.chains ?? 0) + U.lemonTargets.step * s.tgtLv, chainReturn: Math.min(1, U.lemonTransfer.step * s.xferLv),
      eat: id === 'pan' ? S.pan.eat + S.pan.eatStep * s.lvDmg : 0,
      blast: id === 'sling' ? S.sling.radius + S.sling.radiusStep * s.lvRange : 0,
      chainDmg: Math.min(1, S.lemon.chainDamage + U.lemonEfficiency.step * s.effLv), ballR: S.lemon.ballRadius * rm, tickR: S.lemon.tickRadius * rm, poisonMul: 1 + U.cabPoison.step * s.poisLv, throwDist: S.cab.throwMax, width: S.asp.width * size, size,
    };
  }
  /** flamethrower geometry for a sweep level: oscillating sweep (+30 deg / +5 deg cone per level, one sweep always takes sweepPeriod),
   *  from 360 deg on it spins in a circle (+50 % speed), then +10 deg cone / +10 % speed per level until the cone is 360 deg */
  chiliGeom(lv: number) {
    const C = this.cfg.skills.chili, U = this.cfg.upgrades.chiliSweep;
    const k0 = Math.max(0, Math.ceil((360 - C.sweep) / U.sweepStep - 1e-9)); // level at which the sweep reaches 360 deg
    if (lv < k0) { const sweep = C.sweep + U.sweepStep * lv; return { cone: C.cone + U.coneStep * lv, sweep, circle: false, spin: 2 * sweep / C.sweepPeriod, sweepMax: false }; }
    const n = lv - k0, cone = Math.min(U.maxCone, C.cone + U.coneStep * k0 + U.circleConeStep * n);
    return { cone, sweep: 360, circle: true, spin: 2 * 360 / C.sweepPeriod * (1 + U.circleSpeedBonus + U.circleSpeedStep * n), sweepMax: cone >= U.maxCone };
  }
  /** rake stats per player (rake upgrades) */
  rakeStats(p: Player) {
    const R = this.cfg.rake, U = this.cfg.upgrades;
    const range = R.range + U.rakeRange.step * p.rakeLv.rng, dia = R.diameter + U.rakeDiameter.step * (p.rakeLv.dia || 0);
    // hit circle: its far edge is the full reach, its near edge where the pull ends -> centre (range - dia/2) ahead
    return { dmg: R.damage * (1 + U.rakeDamage.step * p.rakeLv.dmg), range, dia, centre: range - dia / 2, kb: R.knockback, cd: R.cooldown * Math.pow(1 - (U.rakeSpeed?.step ?? 0), p.rakeLv.cd || 0) };
  }
  /** can fire whenever there is ammo for one shot ("ready" is only the HUD/weapon-cycle threshold) */
  /** at most weaponSlots.max weapons besides the rake; once reached, no other weapons, their fields or upgrades are offered */
  get maxWeapons() { return this.cfg.weaponSlots?.max ?? 3; }
  equipped(p: Player, id: SkillId) { return p.skills[id].learned; }
  /** 25.11.2026 research: learn a weapon and add shots x ammoPerShot to its ammo pool */
  giveWeapon(p: Player, id: SkillId, shots: number) {
    const fresh = !p.skills[id].learned; this.learn(p, id);
    if (fresh) p.ammo[ammoPool(id)] += Math.max(0, shots) * (this.cfg.skills[id] as any).ammoPerShot;
    if (id === 'blue') p.berry = this.berries[0] ?? 'blue';
  }
  /** 30.11.2026 (Basti) vorerst: a weapon comes for free with its field (balancing fieldWeapons). Every player gets it with
   *  research.weaponShots shots as soon as a living field of that type stands (also guests, loaded games); the techtree shows it researched. */
  private fwT = 0;
  private tickFieldWeapons(dt: number) {
    const FW = this.cfg.fieldWeapons; if (!FW || (this.fwT -= dt) > 0) return; this.fwT = .25;
    const shots = this.cfg.research?.weaponShots ?? 10;
    for (const f of this.fields) {
      const ws = f.alive ? FW[f.type] : undefined; if (!ws) continue;
      for (const sid of ws) {
        if (!(SKILLS as string[]).includes(sid)) continue;
        let fresh = false;
        for (const p of this.players) if (!p.skills[sid].learned) { this.giveWeapon(p, sid, shots); fresh = true; }
        const n = rNodes(this.cfg).find(x => x.kind === 'weapon' && x.ref === sid);
        if (n && !nodeDone(this.cfg, this.rs, n.id)) { this.rs.done.push(n.id); this.rs.n += nodeCount(this.cfg, n); if (this.rs.cur === n.id) { this.rs.cur = null; this.rs.ready = false; this.rs.work[n.id] = 0; } }
        if (fresh) { this.emit({ k: 'sfx', s: 'ui.weaponReady' }); this.burst(f.x, .6, f.z, 0xffe08a, 24, 2.5, .2, .8); }
      }
    }
  }
  private learn(p: Player, id: SkillId) { p.skills[id].learned = true; if (!p.slots.includes(id)) p.slots.push(id); const t = AMMO_OF[id]; if (t && p.inv[t]) { p.ammo[id] += p.inv[t]!; p.inv[t] = 0; } } // goods already in the bag become its ammo
  /** fruit type whose weapon this player can no longer take (weapon limit reached) */
  private closedType(p: Player, t: FruitType) { return isWeaponFruit(t) && !isBerry(t) && !p.skills[t].learned && !p.skills[t].merged && SKILLS.filter(id => p.skills[id].learned).length >= this.maxWeapons; }
  /** ammo pool a weapon draws from: the shotgun uses the selected berry */
  ak(p: Player, id: SkillId): SkillId { return id === 'blue' ? p.berry : ammoPool(id); } // 25.11.2026 Weizen-Schrotflinte / Steinkohle share the wheat / cabbage pool
  /** berries the shotgun may fire (25.11.2026 Beerengewehr: skills.blue.ammo, only blueberries) */
  get berries(): Berry[] { return this.cfg.skills.blue.ammo ?? BERRIES; }
  canFire(p: Player, id: SkillId) {
    const s = p.skills[id]; if (!this.equipped(p, id)) return false;
    return p.ammo[this.ak(p, id)] >= this.stats(id, s).need;
  }
  /** 27.11.2026 (Basti): no minimum ammo any more, one round is enough to shoot (a shot then uses what is left).
   *  Mehlsäcke and Steinkohle are placed, they still need a full stack / post. */
  minAmmo(id: SkillId | string, cost: number) { return id === 'sack' || id === 'wall' ? cost : Math.min(1, cost); }
  /** takes the ammo of one shot, never below 0 */
  useAmmo(p: Player, k: string, cost: number) { const a = p.ammo as Record<string, number>; a[k] = Math.max(0, a[k] - cost); }
  isReady(p: Player, id: SkillId) { const s = p.skills[id]; return this.equipped(p, id) && p.ammo[this.ak(p, id)] >= this.stats(id, s).need; }
  isEmpty(p: Player, id: SkillId) { const s = p.skills[id]; return !this.equipped(p, id) || p.ammo[this.ak(p, id)] < this.stats(id, s).need; }
  /** next berry for the shotgun: manual = the next one that has ammo for a shot; auto (selected one empty) the same */
  nextBerry(p: Player) {
    const need = this.stats('blue', p.skills.blue).need, L = this.berries, i0 = L.indexOf(p.berry);
    if (i0 < 0 && L.length) { p.berry = L[0]; return; }
    for (let k = 1; k < L.length; k++) { const b = L[(i0 + k) % L.length]; if (p.ammo[b] >= need) { p.berry = b; this.emit({ k: 'berry', p: p.id }); return; } }
  }

  // ---------- combat ----------
  /** stunned: speed (movement and attacks) rises linearly from 0 back to normal over the stun duration */
  /** 29.11.2026 movement factor of a player: the stun ramp, 0 while frozen solid (frost boss) */
  moveF(p: Player) { return (p.frz ?? 0) > 0 ? 0 : this.stunF(p) * ((p.thorn ?? 0) > 0 ? this.cfg.enemies.boss.earth?.rift.thornSlow ?? .5 : 1); }
  /** 29.11.2026 grip of the frozen ground (enemies.boss.frost.ice.grip, 1/s), 0 = no ice */
  iceGrip() { return this.iceOn ? this.cfg.enemies.boss.frost?.ice.grip ?? 1.5 : 0; }
  stunF(o: { stun: number; stunMax: number }) { return o.stun > 0 && o.stunMax > 0 ? clamp(1 - o.stun / o.stunMax, 0, 1) : 1; }
  /** a new stun restarts the ramp at 0 unless the current one lasts longer */
  applyStun(o: { stun: number; stunMax: number }, d: number) { if (d > 0 && d >= o.stun) { o.stun = d; o.stunMax = d; } }
  stunPlayer(p: Player, d: number) {
    this.applyStun(p, d);
    // attacks restart slowly: every cooldown has to run (at stunned speed) before the next attack
    p.rakeCd = Math.max(p.rakeCd, this.rakeStats(p).cd);
    for (const id of SKILLS) if (p.skills[id].learned) p.skills[id].cdT = Math.max(p.skills[id].cdT, this.stats(id, p.skills[id]).cd);
  }
  /** resistance: enemies take less damage from some weapon fruits */
  resistF(e: Enemy, src?: FruitType, pois = false) {
    const D = this.cfg.enemies[e.type], R = D.resist, T = D.dmgTaken;
    const f = src && R && R.includes(src) ? 1 - (this.cfg.enemies.resistance ?? .3) : 1;
    // 25.11.2026 damage factors per source (toad: cabbage + poison half, sheep: fire +30 %)
    return f * (T ? (pois ? T.poison ?? 1 : src ? T[src] ?? 1 : 1) : 1);
  }
  airborne(e: Enemy) { return e.type === 'toad' && e.state !== 'windup' && e.stun <= 0 && (e.hop % 1) < this.toadAir; }
  get toadAir() { return this.cfg.enemies.toad.airShare ?? .5; }
  /** squirrel climbing into its tree (gone soon) */
  inTree(e: Enemy) { return e.state === 'climb'; }
  /** squirrel spawn: a random spot on the far side of the garden (~90 deg opposite its nut tree); it hops in zigzag towards the tree */
  private squirrelStart(e: Enemy) {
    const trees = this.fields.filter(f => f.alive && f.type === 'nut' && this.isForest(f)); if (!trees.length) return false;
    const nutsAt = (f: Field) => this.fruits.filter(fr => fr.type === 'nut' && fr.state === 'ground' && dist(fr, f) < 4).length;
    const withNuts = trees.filter(f => nutsAt(f) > 0), pool = withNuts.length ? withNuts : trees, t = pool[Math.floor(Math.random() * pool.length)];
    const D = this.cfg.enemies.squirrel, half = (D.spawnArc ?? 90) * Math.PI / 360, a = Math.atan2(t.z, t.x) + Math.PI + rand(-half, half), R = this.cfg.waves.spawnRadius;
    e.hx = t.x; e.hz = t.z; e.x = Math.cos(a) * R; e.z = Math.sin(a) * R; e.y = 0;
    e.st = D.patience ?? 10; e.face = a + Math.PI;
    return true;
  }
  /** squirrel: hops in zigzag to its nut tree, grabs nuts lying around (up to carryMax) and vanishes into the crown with them.
   *  Players coming too close get attacked. Hurt badly (fleeBelow) it also escapes into the tree. */
  private squirrelAI(e: Enemy, dt: number) {
    const D = this.cfg.enemies.squirrel, E = this.cfg.enemies;
    if (e.state === 'climb') { // up the trunk into the crown, then gone (with the nuts)
      e.st -= dt; const T = D.climbTime ?? .8, k = clamp(1 - e.st / T, 0, 1);
      e.x = e.cx + (e.hx - e.cx) * k; e.z = e.cz + (e.hz - e.cz) * k; e.y = (D.crownHeight ?? 2.4) * k * k;
      if (e.st <= 0) {
        for (const fr of e.carry) { const i = this.fruits.indexOf(fr); if (i >= 0) this.fruits.splice(i, 1); }
        e.carry = []; this.emit({ k: 'rustleTree', x: r2(e.hx), z: r2(e.hz) }); this.removeEnemy(e);
      }
      return;
    }
    // home tree gone: take the nearest other nut tree, or run off into the forest
    if (!this.fields.some(f => f.alive && f.type === 'nut' && Math.abs(f.x - e.hx) + Math.abs(f.z - e.hz) < .1)) {
      let best: Field | null = null, bd = 1e9; for (const f of this.fields) if (f.alive && f.type === 'nut') { const d = dist(e, f); if (d < bd) { bd = d; best = f; } }
      if (best) { e.hx = best.x; e.hz = best.z; }
      else {
        const a = Math.atan2(e.z, e.x); this.steer(e, Math.cos(a) * 40, Math.sin(a) * 40, D.fleeSpeed!, dt);
        if (hypot(e.x, e.z) > this.cfg.arena.radius + 3) { for (const fr of e.carry) { const i = this.fruits.indexOf(fr); if (i >= 0) this.fruits.splice(i, 1); } e.carry = []; this.removeEnemy(e); }
        return;
      }
    }
    const home = { x: e.hx, z: e.hz }, full = e.carry.length >= (D.carryMax || 3);
    e.think -= dt;
    if (e.think <= 0 || !e.target || (e.target.kind === 'fruit' && e.target.fr.state !== 'ground') || (e.target.kind === 'player' && !e.target.p.alive)) {
      e.think = .3; let t: Target = null;
      if (e.fleeing || full) t = { kind: 'wander', x: home.x, z: home.z };
      if (!t) { let bp: Player | null = null, bd = D.aggroRadius ?? 2.5; for (const p of this.players) if (p.alive) { const d = dist(e, p); if (d < bd) { bd = d; bp = p; } } if (bp) t = { kind: 'player', p: bp }; }
      if (!t) { let best: Fruit | null = null, bd = 1e9; for (const fr of this.fruits) if (fr.state === 'ground' && fr.type === 'nut') { const d = dist(e, fr); if (d < bd) { bd = d; best = fr; } } if (best) t = { kind: 'fruit', fr: best }; }
      if (!t) { // nothing lying around: back into the tree with the loot, or wait under it (scurrying around) until patience runs out
        const near = dist(e, home) < 2.6;
        if (e.carry.length || (near && e.st <= 0)) t = { kind: 'wander', x: home.x, z: home.z };
        else if (near) { const w = e.target; t = w && w.kind === 'wander' && hypot(w.x - e.x, w.z - e.z) > .4 && hypot(w.x - home.x, w.z - home.z) > .3 ? w : (() => { const a = rand(0, 7), r = rand(.8, 2.2); return { kind: 'wander' as const, x: home.x + Math.cos(a) * r, z: home.z + Math.sin(a) * r }; })(); }
        else t = { kind: 'wander', x: home.x, z: home.z };
      }
      e.target = t;
    }
    const t = e.target!, tp = this.targetPos(t)!, goHome = t.kind === 'wander' && Math.abs(t.x - home.x) + Math.abs(t.z - home.z) < .01;
    if (goHome || (t.kind === 'wander' && dist(e, home) < 2.6)) e.st -= dt; // patience only runs out at the tree
    // hopping in zigzag: every hop swings to the other side of the straight line
    e.hop += dt / (D.hopPeriod ?? .32);
    const ph = e.hop % 1; e.y = Math.sin(ph * Math.PI) * (D.hopHeight ?? .22);
    const dx = tp.x - e.x, dz = tp.z - e.z, d = hypot(dx, dz);
    const zig = d > 1.2 ? (Math.floor(e.hop) % 2 ? 1 : -1) * (D.zigzag ?? 40) * Math.PI / 180 : 0;
    const base = Math.atan2(dx, dz) + zig, sp = (e.fleeing || full ? D.fleeSpeed! : t.kind === 'wander' && !goHome ? D.wanderSpeed || e.speed : e.speed) * this.slowF(e);
    const stop = t.kind === 'player' ? e.r + .45 : goHome ? .35 : t.kind === 'fruit' ? 0 : .1;
    if (d > stop) { const st = Math.min(sp * dt, d - stop); e.x += Math.sin(base) * st; e.z += Math.cos(base) * st; e.walk += dt * sp * 4; }
    e.face = base;
    if (t.kind === 'fruit' && d < .35 + e.r) {
      const fr = t.fr; fr.state = 'carried'; e.carry.push(fr); e.target = null; e.think = 0; this.sfx('squirrel.steal', e.x, e.z);
      if (e.carry.length >= (D.carryMax || 3)) { e.laughT = rand(.3, .8); this.sfx('squirrel.flee', e.x, e.z); }
    } else if (t.kind === 'player' && d <= e.r + .55) {
      e.atkT -= dt;
      if (e.atkT <= 0) { e.atkT = E.meleeInterval; e.lunge = .2; this.sfx('squirrel.attack', e.x, e.z); this.hurtPlayer(t.p, E.meleeDamage * e.dmgMul); }
    } else e.atkT = Math.min(e.atkT, .5);
    if (goHome && dist(e, home) < .45 && (e.carry.length || e.fleeing || full || e.st <= 0)) { // at the trunk: up it goes
      e.state = 'climb'; e.st = D.climbTime ?? .8; e.cx = e.x; e.cz = e.z; this.sfx('squirrel.flee', e.x, e.z);
    }
    if (e.carry.length) { e.laughT -= dt; if (e.laughT <= 0) { e.laughT = rand(2.5, 4); this.sfx('squirrel.laugh', e.x, e.z); } }
  }
  hurtEnemy(e: Enemy, dmg: number, o: { color?: string; bleed?: boolean; stun?: number; punch?: boolean; silent?: boolean; dot?: boolean; src?: FruitType; phys?: boolean; pois?: boolean } = {}) {
    if (e.dead) return false;
    dmg *= this.resistF(e, o.src, o.pois);
    if (o.phys && e.frz > 0) dmg *= this.cfg.skills.blue.frozenBonus ?? 1; // frozen: physical hits do more (23.11.2026)
    if (!o.dot && this.airborne(e)) { this.emit({ k: 'imm', x: r2(e.x), z: r2(e.z) }); return false; }
    let left = dmg;
    if (e.shield > 0) { const a = Math.min(e.shield, left); e.shield -= a; left -= a; if (a > 0) this.burst(e.x, .45, e.z, 0x6fd0ff, 4, 1.5, .12, .3); }
    e.hp -= left; e.hurtOnce = true;
    if (!o.dot) { e.flash = .1; this.num(e.x, e.z, dmg, o.color || 'w', dmg >= 10); } // damage over time: no flash, numbers summed up by the caller
    if (o.punch) this.emit({ k: 'punch', x: r2(e.x), z: r2(e.z), e: e.id });
    else if (!o.silent) this.snd('hit');
    if (o.bleed) e.bleed = this.cfg.skills.cran.bleedDuration * this.juiceF('cran');
    if (o.stun) this.applyStun(e, o.stun);
    if (e.hp <= 0) this.killEnemy(e);
    else { const fb = this.cfg.enemies[e.type].fleeBelow; if (fb && !e.boss && !e.elite && !e.fleeing && e.hp < e.maxHp * fb) { e.fleeing = true; e.target = { kind: 'flee' }; e.laughT = rand(.3, .8); this.sfx(e.type + '.flee', e.x, e.z); } }
    return true;
  }
  killEnemy(e: Enemy) {
    if (e.burn > 0) { if (e.burnSum > 0) { this.num(e.x, e.z, e.burnSum, 'o'); e.burnSum = 0; } this.spreadFire(e); }
    e.dead = true; this.kills++; this.sfx(e.type + '.die', e.x, e.z); this.emit({ k: 'die', e: e.id }); // view plays the death animation
    if (e.gasT > 0 && Math.random() < e.gasCh) this.gasBurst(e);
    this.burst(e.x, .4, e.z, 0xffe0b0, 22, 2.6, .18, .6, { g: 4 });
    this.burst(e.x, .4, e.z, 0x404040, 10, 1.2, .5, .9, { a: .4 });
    for (const fr of e.carry) {
      fr.x = e.x; fr.y = .4; fr.z = e.z; const a = rand(0, 7);
      fr.vx = Math.cos(a) * 1.5; fr.vy = 3; fr.vz = Math.sin(a) * 1.5; fr.state = 'fly'; fr.bounce = 0; fr.src = -1; fr.sk = fr.gy = undefined; fr.r = .08;
    }
    e.carry = [];
    // every enemy drops XP (blueberries), elites more
    const E = this.cfg.enemies, n = this.sb ? 0 : e.boss ? E.boss.xpDrop : Math.round(E.xpDrop * (e.elite ? E.elite.xpMultiplier : 1));
    if (e.boss) { this.emit({ k: 'bossDead', x: r2(e.x), z: r2(e.z) }); if (e.boss.kind === 'frost' && this.iceOn) { this.iceOn = false; this.emit({ k: 'iceOff' }); } }
    if (n > 0) this.sfx('plants.produce.blue', e.x, e.z); // berries drop: same plop as from the bush
    // 23.11.2026: the drop is the berry the nearest player's shotgun is loaded with (was always blueberries), so all three start berries are equal
    let np: Player | null = null, nd = 1e9; for (const p of this.players) { const d = dist(p, e); if (d < nd) { nd = d; np = p; } }
    const drop: FruitType = this.rsMode ? this.cfg.research!.dropFruit ?? 'pea' : np?.berry ?? 'blue'; // 25.11.2026 research: ammo of the start weapon
    const xm = this.enemyXpMul();
    if (this.rsMode) this.dropOrbs(e);
    for (let i = 0; i < n; i++) { const a = rand(0, 7), d = rand(.2, .8); this.spawnFruit(drop, 0, e.x, .5, e.z, e.x + Math.cos(a) * d, e.z + Math.sin(a) * d, -1).xm = xm; }
    this.removeEnemy(e);
  }
  removeEnemy(e: Enemy) { e.dead = true; const i = this.enemies.indexOf(e); if (i >= 0) this.enemies.splice(i, 1); for (const fr of e.carry) { const j = this.fruits.indexOf(fr); if (j >= 0) this.fruits.splice(j, 1); } e.carry = []; }
  nearestEnemy(x: number, z: number, r: number) { let b: Enemy | null = null, bd = r; for (const e of this.enemies) { if (e.dead) continue; const d = hypot(e.x - x, e.z - z); if (d < bd) { bd = d; b = e; } } return b; }

  /** 27.11.2026 (Basti): no auto-aim any more. PC: the mouse direction (intent aim); touch: where the player looks (p.face) */
  aimDir(p: Player, _range: number, useIntent = true): [number, number] {
    const it = p.intent;
    if (useIntent && it.aim) { const l = hypot(it.ax, it.az); if (l > .01) return [it.ax / l, it.az / l]; }
    return [Math.sin(p.face), Math.cos(p.face)];
  }
  /** rake hit: a sphere overlap at the end of the push. The rake model is only the animation; the damage comes from a
   *  circle between the point where the pull ends and the full reach (diameter = that distance, upgradable) */
  private inRakeCircle(p: Player, e: Enemy, dx: number, dz: number) {
    const RS = this.rakeStats(p), cx = p.x + dx * RS.centre, cz = p.z + dz * RS.centre;
    return hypot(e.x - cx, e.z - cz) <= RS.dia / 2 + e.r;
  }
  /** area of the rake circle on each of the 6 triangles of a hex field (triangle k: centre, corner k, corner k+1;
   *  one plant stands in each). The circle is a 32-gon; each triangle is clipped by its edges (Sutherland-Hodgman + shoelace). */
  rakeOverlap(f: Field, p: Player, dx: number, dz: number): number[] {
    const RS = this.rakeStats(p), H = hexR(this.cfg), out = [0, 0, 0, 0, 0, 0], r = RS.dia / 2;
    const cx = p.x + dx * RS.centre, cz = p.z + dz * RS.centre;
    if (hypot(f.x - cx, f.z - cz) > r + H) return out;
    // points relative to the circle centre
    const c: [number, number] = [f.x - cx, f.z - cz], cs: [number, number][] = [];
    for (let k = 0; k < 6; k++) { const a = cornerAngle(k); cs.push([c[0] + Math.cos(a) * H, c[1] + Math.sin(a) * H]); }
    for (let k = 0; k < 6; k++) out[k] = this.clipCircle([c, cs[k], cs[(k + 1) % 6]], r);
    return out;
  }
  private clipCircle(tri: [number, number][], r: number) {
    const N = 32; // edges touch the circle from outside (area +0.3 %)
    let poly = tri;
    for (let i = 0; i < N && poly.length; i++) { // half plane: x*nx + z*nz <= r (tangent edge with outward normal n)
      const t = (i + .5) / N * Math.PI * 2, nx = Math.cos(t), nz = Math.sin(t), out: [number, number][] = [];
      const d = (q: [number, number]) => q[0] * nx + q[1] * nz - r;
      for (let j = 0; j < poly.length; j++) {
        const a = poly[j], b = poly[(j + 1) % poly.length], da = d(a), db = d(b);
        if (da <= 0) out.push(a);
        if ((da <= 0) !== (db <= 0)) { const k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
      }
      poly = out;
    }
    let A = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; A += a[0] * b[1] - b[0] * a[1]; }
    return Math.abs(A) / 2;
  }
  /** rake stroke duration: pull (front -> left back, one swing) + push (quickly forward, impact); with the speed
   *  upgrade the stroke gets faster so it always ends before the next one (at most 90 % of the cooldown) */
  rakeTime(p: Player) { const R = this.cfg.rake, T = R.pullTime + R.pushTime; return Math.min(T, this.rakeStats(p).cd * .9); }
  /** starts a stroke. The direction is not fixed: it follows aim / movement live (rakeDir) until the impact. */
  rakeAttack(p: Player, dx: number, dz: number) {
    p.rakeCd = this.rakeStats(p).cd; p.aimX = dx; p.aimZ = dz; p.face = p.swingDir = Math.atan2(dx, dz);
    p.swing = this.rakeTime(p); p.rakeHit = true;
    this.snd('rake');
  }
  /** live stroke direction: explicit aim (mouse) > movement > last direction (27.11.2026: no auto-aim at the nearest enemy) */
  rakeDir(p: Player): [number, number] {
    const it = p.intent;
    if (it.aim) { const l = hypot(it.ax, it.az); if (l > .01) return [it.ax / l, it.az / l]; }
    const ml = hypot(it.mx, it.mz); if (ml > .05) return [it.mx / ml, it.mz / ml];
    return [p.aimX, p.aimZ];
  }
  /** impact at the end of the push (rake fully extended): sphere overlap of the hit circle (see inRakeCircle):
   *  hits every enemy in it (damage, stun, knockback) and tills every field it covers (in proportion to the covered area) */
  rakeImpact(p: Player, dx: number, dz: number) {
    const R = this.cfg.rake, RS = this.rakeStats(p);
    const targets = this.enemies.filter(e => !e.dead && this.inRakeCircle(p, e, dx, dz));
    this.emit({ k: 'swipe', x: r2(p.x), z: r2(p.z), a: r2(Math.atan2(dx, dz)), p: p.id, r: r2(RS.range), w: r2(RS.dia) });
    this.till(p, dx, dz);
    let hits = 0;
    for (const e of targets) {
      const boss = !!e.boss; // bosses: damage only (a stun every stroke would lock them)
      if (!this.hurtEnemy(e, RS.dmg, { color: 'r', punch: true, stun: boss ? 0 : R.stun, phys: true })) continue;
      hits++;
      if (RS.kb > 0 && !e.dead && !boss && !this.cfg.enemies[e.type].heavy) { const ex = e.x - p.x, ez = e.z - p.z, l = hypot(ex, ez) || 1; e.kbx = ex / l; e.kbz = ez / l; e.kbLeft = RS.kb; }
    }
    if (hits) this.emit({ k: 'punches', n: hits, x: r2(p.x), z: r2(p.z) });
  }
  /** tilling: every field the rake circle touches advances its harvest by tillStroke s (hit or not, the covered area does not
   *  matter any more). A harvest completed by a stroke falls out of random bushes of the field. */
  till(p: Player, dx: number, dz: number) {
    const F = this.cfg.fields, R = this.cfg.rake, A0 = Math.PI * R.diameter * R.diameter / 4;
    let best: Field | null = null, bestA = 0, any = false;
    for (const f of this.fields) {
      if (!f.alive) continue;
      const tri = this.rakeOverlap(f, p, dx, dz), A = tri.reduce((s, x) => s + x, 0); if (A < .01) continue;
      any = true;
      if (A > bestA) { bestA = A; best = f; }
      f.tilledT = F.tillDuration; f.shake = Math.max(f.shake, .2);
      if (isBuilding(f.type)) { this.tillBuilding(p, f, Math.min(1, A / A0)); this.emit({ k: 'till', s: f.slot, a: r2(Math.min(1, A / A0)), m: 0, w: [] }); continue; }
      // 23.11.2026 (Basti): where the rake hits the field no longer matters, only hit or not; the harvest drops from random bushes
      this.tillGrow(f, F.tillStroke * this.prodMult(f) * this.hpF(f), ALL6); // crops: one plant per stroke (tillStroke only for trees)
      const m = 63, TA = 1;
      this.emit({ k: 'till', s: f.slot, a: r2(Math.min(1, A / A0)), m, w: ALL6.map(x => x / TA) });
    }
    if (!any) return;
    // healing (Feldpflege) goes through the field covered most: one field per player
    for (const o of this.fields) if (o !== best && o.tilledBy === p.id) o.tilledBy = -1;
    if (best) best.tilledBy = p.id;
    const RS = this.rakeStats(p);
    this.sfx('player.till', p.x + dx * RS.centre, p.z + dz * RS.centre);
    this.burst(p.x + dx * RS.centre, .1, p.z + dz * RS.centre, 0x8a6a3a, 10, 1.2, .14, .4, { g: 4 });
  }
  /** while a field is being tilled it heals (also back up from 0 HP), and so do the tilling player and team mates standing on it */
  tillHeal(f: Field, dt: number) {
    const F = this.cfg.fields, up = this.cfg.upgrades.tillHeal.step * this.tillHealLv;
    if (f.alive) f.hp = Math.min(f.maxHp, f.hp + (F.tillHealField + up) * dt);
    for (const p of this.players) {
      if (!p.alive) continue;
      if (p.id === f.tilledBy || this.fieldAt(slotAt(this.cfg, this.slots, p.x, p.z)) === f) p.hp = Math.min(this.maxHp, p.hp + (F.tillHealPlayer + up) * dt);
    }
  }
  /** an enemy drops everything it carries (fruit flies off and can be picked up again) */
  dropCarry(e: Enemy) {
    for (const fr of e.carry) {
      fr.x = e.x; fr.y = .4; fr.z = e.z; const a = rand(0, 7);
      fr.vx = Math.cos(a) * 1.5; fr.vy = 3; fr.vz = Math.sin(a) * 1.5; fr.state = 'fly'; fr.bounce = 0; fr.src = -1; fr.sk = fr.gy = undefined; fr.r = .08;
    }
    if (e.carry.length) { e.carry = []; e.fleeing = false; e.target = null; }
  }
  /** Citrateaser (17.11.2026): the lemon wand shoots a slow glowing ball lightning straight ahead */
  lemonBall(p: Player, dx: number, dz: number, st: SkillStats) {
    const L = this.cfg.skills.lemon;
    this.projs.push({ id: this.nid++, kind: 'ball', x: p.x + dx * .45, y: .6, z: p.z + dz * .45, dx, dz, speed: L.speed, left: st.range, total: st.range, dmg: st.dmg, pierceLeft: 0, pf: 1, mine: 0,
      w: st.ballR, hit: new Set(), zt: L.tickInterval, ch: st.chains, rc: st.chainReturn, cd: st.chainDmg, tr: st.tickR });
    this.sfx('weapons.lemon', p.x, p.z);
  }
  /** on its way the ball zaps the nearest enemy within tickRadius every tickInterval for tickDamage x damage */
  private ballTick(pr: Proj, dt: number) {
    const L = this.cfg.skills.lemon; pr.zt = (pr.zt ?? L.tickInterval) - dt;
    while (pr.zt <= 0) {
      pr.zt += L.tickInterval;
      let best: Enemy | null = null, bd = Infinity;
      for (const e of this.enemies) { if (e.dead || this.airborne(e)) continue; const d = hypot(e.x - pr.x, e.z - pr.z) - e.r; if (d <= (pr.tr ?? L.tickRadius) && d < bd) { bd = d; best = e; } }
      if (!best) continue;
      this.hurtEnemy(best, pr.dmg * L.tickDamage, { color: 'z', silent: true, src: 'lemon' });
      this.emit({ k: 'zap', s: [[r2(pr.x), r2(pr.z), r2(best.x), r2(best.z), 1]], t: 1 });
    }
  }
  /** direct hit: full damage on the main target, then the lightning jumps on to `ch` further enemies (chainDamage each,
   *  always to the nearest one not hit yet within chainRadius of the last one); per chain target it jumps back to the
   *  main target with chance `rc` (chainDamage there again) */
  private ballHit(pr: Proj, main: Enemy) {
    const L = this.cfg.skills.lemon, segs: number[][] = [], hit = new Set<Enemy>([main]);
    if (L.dropLoot) this.dropCarry(main);
    this.hurtEnemy(main, pr.dmg, { color: 'z', src: 'lemon' });
    let last = main; const mx = main.x, mz = main.z;
    for (let i = 0; i < (pr.ch || 0); i++) {
      let nx: Enemy | null = null, bd = Infinity;
      for (const e of this.enemies) { if (e.dead || hit.has(e) || this.airborne(e)) continue; const d = hypot(e.x - last.x, e.z - last.z); if (d <= L.chainRadius + e.r && d < bd) { bd = d; nx = e; } }
      if (!nx) break;
      hit.add(nx); segs.push([r2(last.x), r2(last.z), r2(nx.x), r2(nx.z), 1]);
      this.hurtEnemy(nx, pr.dmg * (pr.cd ?? L.chainDamage), { color: 'z', silent: true, src: 'lemon' });
      if (Math.random() < (pr.rc || 0)) { // back to the main target
        segs.push([r2(nx.x), r2(nx.z), r2(main.dead ? mx : main.x), r2(main.dead ? mz : main.z), 2]);
        if (!main.dead) this.hurtEnemy(main, pr.dmg * (pr.cd ?? L.chainDamage), { color: 'z', silent: true, src: 'lemon' });
      }
      last = nx;
    }
    this.emit({ k: 'zap', s: [[r2(pr.x), r2(pr.z), r2(main.x), r2(main.z), 1], ...segs], t: 1, h: 1 }); // h: direct hit (view: heavy strike + flash ring)
    this.burst(pr.x, pr.y, pr.z, 0xfff0a0, 24, 3.2, .12, .35);
  }
  /** flamethrower burst: everything the cone swept over since the last burst catches fire (+1 stack) */
  flame(p: Player, dx: number, dz: number, st: SkillStats) {
    const TAU = Math.PI * 2, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const base = Math.atan2(dx, dz), half = st.sweep * Math.PI / 360;
    // oscillation: triangle wave -1..1..-1 over one period (left -> right -> back); circle: free spin
    const tri = 1 - 4 * Math.abs(p.flPh - .5), a1 = st.circle ? p.flSpin : base + half * tri;
    const was = p.flOn > 0; let a0 = was ? p.flHit : a1, d = st.circle ? (was ? p.flSpin - p.flPrevSpin : 0) : wrap(a1 - a0);
    if (!st.circle && Math.abs(d) > Math.PI * .75) { a0 = a1; d = 0; } // aim jumped to another target: no sweep across the gap
    if (st.circle) a0 = a1 - d;
    p.flHit = p.flAng = a1; p.flBase = base; p.flPrevSpin = p.flSpin; p.flOn = st.cd * 1.6;
    const all = Math.abs(d) >= TAU - st.cone * Math.PI / 180, cone2 = st.cone * Math.PI / 360;
    const segDist = (x: number) => { // angular distance of x to the swept arc a0 -> a0 + d
      let r = ((d >= 0 ? x - a0 : a0 - x) % TAU + TAU) % TAU; const ad = Math.abs(d);
      return r <= ad ? 0 : Math.min(r - ad, TAU - r);
    };
    for (const e of this.enemies) {
      if (e.dead || this.airborne(e)) continue;
      const ex = e.x - p.x, ez = e.z - p.z, dd = hypot(ex, ez);
      if (dd > st.range + e.r * .5) continue;
      if (!all && dd > e.r + .2 && segDist(Math.atan2(ex, ez)) > cone2 + Math.atan2(e.r, Math.max(dd, .01)) * .5) continue;
      this.ignite(e, st);
      e.burnSum += st.dmg; this.hurtEnemy(e, st.dmg, { silent: true, dot: true, src: 'chili' }); // direct hit, shown together with the burn numbers
    }
    this.flameIgnite(p.x, p.z, Math.sin(a1), Math.cos(a1), st.range);
    // sound: start burst / roar loop / tail are played by the view from the player snapshot (fo)
  }
  ignite(e: Enemy, st: { tick: number; dmgPct: number }, stacks = 1) {
    const C = this.cfg.skills.chili;
    if (e.dead) return;
    if (e.burn <= 0) e.burnT = st.tick;
    e.burn = Math.min(C.burnStacks, e.burn + stacks); e.burnTick = st.tick; e.burnDmg = C.burnDamage * st.dmgPct; e.burnLeft = C.burnDuration;
  }
  /** wildfire: a burning enemy that dies passes part of its fire to enemies close by */
  private spreadFire(e: Enemy) {
    const C = this.cfg.skills.chili, n = Math.max(1, Math.round(e.burn * C.spreadShare));
    let any = false;
    for (const o of this.enemies) if (o !== e && !o.dead && hypot(o.x - e.x, o.z - e.z) < C.spreadRadius + o.r) { this.ignite(o, { tick: e.burnTick, dmgPct: e.burnDmg / C.burnDamage }, n); any = true; }
    this.emit({ k: 'wildfire', x: r2(e.x), z: r2(e.z), r: C.spreadRadius, a: any ? 1 : 0 });
  }
  /** fire ticks: stacks x burn damage of the weapon; goes out burnDuration s after the last hit */
  private tickBurn(e: Enemy, dt: number) {
    e.burnNum -= dt;
    // fire damage is shown as one summed number per second (and when the fire goes out / the enemy dies)
    const flush = () => { if (e.burnSum > 0) this.num(e.x, e.z, e.burnSum, 'o'); e.burnSum = 0; e.burnNum = 1; };
    if (e.burn <= 0) { if (e.burnSum > 0 && e.burnNum <= 0) flush(); return; }
    e.burnT -= dt; e.burnLeft -= dt;
    while (e.burnT <= 0 && e.burn > 0 && !e.dead) {
      e.burnT += e.burnTick;
      const dmg = e.burn * e.burnDmg * this.resistF(e, 'chili');
      e.burnSum += dmg;
      if (e.hp - dmg <= 0) flush();
      this.hurtEnemy(e, dmg, { color: 'o', silent: true, dot: true });
    }
    if (e.burnLeft <= 0) e.burn = 0;
    if (!e.dead && e.burnNum <= 0) flush();
  }
  // ---------- test mode: cheat menu ----------
  /** every tweakable value as [key, group, label, value]; +/- may exceed the normal limits */
  cheatRows(id: number): [string, string, string, number][] {
    const p = this.player(id); if (!p) return [];
    const N = this.cfg.names, rows: [string, string, string, number][] = [];
    rows.push(['level', 'Spieler', 'Stufe', this.level], ['hp', 'Spieler', 'Leben (− = 10 Schaden, + = voll)', Math.ceil(p.hp)]);
    rows.push(['rake.dmg', N.skills.rake, 'Schaden', p.rakeLv.dmg], ['rake.rng', N.skills.rake, 'Reichweite', p.rakeLv.rng], ['rake.dia', N.skills.rake, 'Durchmesser', p.rakeLv.dia], ['rake.cd', N.skills.rake, 'Tempo', p.rakeLv.cd]);
    for (const sid of SKILLS) {
      const s = p.skills[sid], g = N.skills[sid];
      rows.push([`${sid}.learned`, g, 'Freigeschaltet', s.learned ? 1 : 0], [`${sid}.ammo`, g, 'Munition (±25)', p.ammo[ammoPool(sid)]],
        [`${sid}.lvDmg`, g, 'Schaden', s.lvDmg], [`${sid}.lvRange`, g, sid === 'cab' || sid === 'sling' ? 'Radius' : 'Reichweite', s.lvRange], [`${sid}.lvCd`, g, 'Abklingzeit', s.lvCd]);
      if (sid === 'asp') rows.push(['asp.pierce', g, 'Durchbohren (Ziele)', s.pierce], ['asp.pierceBonus', g, 'Durchbohr-Schaden', s.pierceBonus], ['asp.sizeLv', g, 'Geschossgröße', s.sizeLv], ['asp.salvoLv', g, 'Salve', s.salvoLv]);
      if (sid === 'cran') rows.push(['cran.extraPel', g, '+Projektile', s.extraPel], ['cran.cranPierceLv', g, 'Durchbohr-Chance', s.cranPierceLv], ['cran.mineLv', g, 'Beeren-Platzschaden', s.mineLv]);
      if (sid === 'cab') rows.push(['cab.minis', g, 'Mini-Kohl', s.minis], ['cab.gasLv', g, 'Kohlgas', s.gasLv], ['cab.poisLv', g, 'Giftschaden', s.poisLv]);
      if (sid === 'lemon') rows.push(['lemon.tgtLv', g, 'Kettenziele', s.tgtLv], ['lemon.xferLv', g, 'Rückblitz', s.xferLv], ['lemon.effLv', g, 'Schadenseffizienz', s.effLv]);
      if (sid === 'chili') rows.push(['chili.sweepLv', g, 'Schwenk + Flamme', s.sweepLv], ['chili.tickLv', g, 'Brand-Tick', s.tickLv]);
    }
    for (const f of TILE_TYPES) {
      rows.push([`field.${f}`, isBuilding(f) ? 'Gebäude' : 'Felder', `${N.fields[f]} (+ bauen/hochleveln, − entfernen)`, this.fields.filter(x => x.type === f).length]);
      if (!isBuilding(f)) rows.push([`yield.${f}`, 'Felder', `Doppelernte ${N.plants[f]}`, this.yieldLv[f]]);
    }
    rows.push(['care', 'Felder', N.care, this.tillHealLv]);
    if (this.rsMode) rows.push(['research.next', 'Forschung', 'Idee sofort fertig (+)', this.rs.cur ? 1 : 0], ['research.all', 'Forschung', 'Alles erforschen (+)', this.rs.done.length], ['research.speed', 'Forschung', 'Forschungstempo', this.rs.speedLv]); // 25.11.2026
    if (this.chestAtk) rows.push(['mycel.add', 'Forschung', 'Myzelle (+)', this.mycPend], ['mycel.res', 'Forschung', 'Myzel +100 (+) / leeren (−)', Math.floor(this.mycStock)], ['chest.hp', 'Forschung', 'Truhe heilen (+) / −50 (−)', Math.round(this.chestHp)], ['chest.bat', 'Forschung', 'Myzellenbatterie in der Truhe (+ / −)', this.chestBat ? 1 : 0]); // 26.11.2026
    if (this.rsMode && this.cfg.mushrooms) rows.push(['shroom.all', 'Forschung', 'Pilze: +5 von jeder Art (+)', this.shStock.reduce((a, b) => a + b, 0)], ...(this.cfg.chest?.upgrade ? [['chest.lv', 'Forschung', 'Truhe ausbauen', this.chestLv] as [string, string, string, number]] : [])); // 27.11.2026
    if (this.cfg.combos) for (const cid of COMBOS) { const C = this.CB.list[cid]; rows.push([`combo.${cid}`, 'Kombiwaffen', `${N.combos?.[cid] ?? cid} (${N.skills[C.main]} + ${N.skills[C.sub]})`, p.skills[C.main].combo === cid ? 1 : 0]); }
    return rows;
  }
  cheat(id: number, key: string, d: number) {
    const p = this.player(id); if (!p) return;
    const [a, b] = key.split('.');
    const lim0 = (v: number) => Math.max(0, v);
    if (key === 'level' && this.rsMode && d > 0) { this.xp = 0; this.levelUp(p.id); return; } // 26.11.2026 a real level up (HP, research speed, Myzelle every 3)
    if (key === 'level' && this.rsMode) { this.cheatSetLevel(this.level + d); return; }
    if (key === 'level') { this.level = Math.max(1, this.level + d); this.xp = 0; return; }
    if (a === 'research') { this.cheatResearch(b, d); return; } // 25.11.2026
    if (key === 'mycel.add') { if (d > 0 && this.cfg.mycel) this.mycPend++; return; } // 26.11.2026
    if (key === 'mycel.res') { this.mycStock = d > 0 ? this.mycStock + 100 : 0; return; } // 29.11.2026
    if (key === 'chest.bat') { this.chestBat = d > 0; return; } // 29.11.2026 (the Werkbank makes batteries, this is the shortcut)
    if (key === 'chest.hp') { this.chestHp = d > 0 ? this.chestMax : Math.max(1, this.chestHp - 50); return; }
    if (key === 'shroom.all') { if (d > 0) this.shStock = MUSHROOMS.map((_, i) => (this.shStock[i] ?? 0) + 5); return; } // 27.11.2026
    if (key === 'chest.lv') { this.chestLv = Math.max(0, this.chestLv + d); this.chestHp = Math.min(this.chestMax, d > 0 ? this.chestMax : this.chestHp); return; }
    if (key === 'hp') { p.hp = d > 0 ? this.maxHp : Math.max(1, p.hp - 10); return; }
    if (a === 'rake') { (p.rakeLv as any)[b] = lim0((p.rakeLv as any)[b] + d); return; }
    if (a === 'care') { this.tillHealLv = lim0(this.tillHealLv + d); return; }
    if (a === 'yield') { this.yieldLv[b as FruitType] = lim0(this.yieldLv[b as FruitType] + d); return; }
    if (a === 'field') {
      const t = b as FruitType;
      if (d > 0) { // build: upgrade an existing field of this type or take a free slot
        const own = this.fields.find(f => f.type === t && f.alive), free = this.slots.findIndex((sl, i) => !this.fieldAt(i) && slotFits(this.cfg, sl, t));
        if (own && free < 0) this.placeField(own.slot, t); else if (free >= 0) this.placeField(free, t); else if (own) this.placeField(own.slot, t);
      } else { const list = this.fields.filter(f => f.type === t && !f.starter); const last = list[list.length - 1]; if (last) this.fields.splice(this.fields.indexOf(last), 1); }
      return;
    }
    if (a === 'combo' && this.cfg.combos) {
      const cid = b as ComboId, C = this.CB.list[cid], m = p.skills[C.main], u = p.skills[C.sub];
      if (d > 0 && m.combo !== cid) {
        for (const w of [C.main, C.sub]) { const s = p.skills[w]; if (s.combo) this.cheat(id, `combo.${s.combo}`, -1); for (const o of SKILLS) if (p.skills[o].combo && p.skills[o].partner === s) this.cheat(id, `combo.${p.skills[o].combo}`, -1); }
        this.learn(p, C.main); this.learn(p, C.sub); this.mergeCombo(p, cid); p.ammo[C.main] += 60; p.active = C.main;
      } else if (d < 0 && m.combo === cid) { m.combo = ''; m.partner = undefined; u.merged = false; this.learn(p, C.sub); }
      return;
    }
    if ((SKILLS as string[]).includes(a)) {
      const s = p.skills[a as SkillId] as any;
      if (b === 'learned') { if (d > 0) this.learn(p, a as SkillId); else { s.learned = false; p.slots = p.slots.filter(x => x !== a); if (p.active === a) p.active = 'rake'; } return; }
      if (b === 'ammo') { const k = ammoPool(a as SkillId); p.ammo[k] = lim0(p.ammo[k] + d * 25); return; }
      if (b in s) s[b] = lim0(s[b] + d);
    }
  }
  // ---------- Cheat-Optionen (24.11.2026, Basti): level, wave, weapons, free build mode ----------
  cheatSetLevel(v: number) { this.level = Math.max(1, Math.round(v)); this.xp = 0; this.rs.lv = this.level; for (const p of this.players) p.hp = Math.min(p.hp, this.maxHp); } // 26.11.2026 level = research speed / max HP (no Myzellen by cheat)
  /** unlock / lock a weapon for this player; unlocking brings a stock of ammo along */
  cheatWeapon(id: number, sid: SkillId, on: boolean) {
    const p = this.player(id); if (!p) return;
    if (on && !p.skills[sid].learned) {
      this.learn(p, sid); const k = ammoPool(sid); p.ammo[k] = Math.max(p.ammo[k], this.cfg.cheats?.ammo ?? 100);
      const n = this.rsMode ? rNodes(this.cfg).find(x => x.kind === 'weapon' && x.ref === sid) : undefined; // 26.11.2026 the techtree shows it researched
      if (n && !nodeDone(this.cfg, this.rs, n.id)) { this.rs.done.push(n.id); this.rs.n++; if (this.rs.cur === n.id) { this.rs.cur = null; this.rs.ready = false; } }
    }
    else if (!on && p.skills[sid].learned && sid !== (this.rsMode ? 'pea' : 'blue')) this.cheat(id, `${sid}.learned`, -1);
  }
  /** free build: empty slot or other type -> new level-1 tile, same type -> next level (up to the top) */
  cheatBuild(slot: number, type: FruitType) {
    const s = this.slots[slot]; if (!slotFits(this.cfg, s, type)) return;
    const f = this.fieldAt(slot);
    if (f && f.type === type && f.alive) {
      if (f.rarity >= this.maxR) return;
      f.rarity++; f.prog = 0; f.maxHp = this.tileHp(type) * (1 + this.cfg.tiles.hpPerLevel * f.rarity); f.hp = f.maxHp; f.broken = false;
      this.emit({ k: 'rarity', s: slot, r: f.rarity }); this.emit({ k: 'sfx', s: 'ui.rarity' });
      this.burst(s.x, .4, s.z, 0xffe08a, 30, 2.5, .2, .8);
      return;
    }
    this.placeField(slot, type);
  }
  cheatDemolish(slot: number) {
    const f = this.fieldAt(slot); if (!f) return;
    this.fields.splice(this.fields.indexOf(f), 1);
    this.burst(f.x, .4, f.z, 0x8a6a4a, 34, 2.8, .25, 1, { g: 3 });
  }
  cheatDowngrade(slot: number) {
    const f = this.fieldAt(slot); if (!f || f.rarity <= 0) return;
    f.rarity--; f.prog = 0; f.maxHp = this.tileHp(f.type) * (1 + this.cfg.tiles.hpPerLevel * f.rarity); f.hp = f.maxHp;
    this.emit({ k: 'rarity', s: f.slot, r: f.rarity });
    this.burst(f.x, .4, f.z, 0xb0a080, 20, 2, .2, .7);
  }
  private tileHp(t: FruitType) { return isBuilding(t) ? (this.cfg.buildings[t].hp ?? this.cfg.tiles.buildingHp) : this.cfg.fields.hp; }
  tryFire(p: Player, id: SkillId, dir?: [number, number]) {
    const s = p.skills[id];
    if (!p.alive || !this.canFire(p, id) || s.cdT > 0) return false;
    // 24.11.2026 (Basti): the Körner-MP no longer overheats, it only gets less precise the longer it fires
    if (id === 'cab' && !s.combo && !this.canLayMine(p)) return false; // mines: not on tiles, not on top of each other
    if (id === 'wall' && !this.wallSpot(p)) return false; // Steinkohle: not on tiles, not right next to the last post
    if (id === 'sack' && !this.sackEdge(p)) return false; // 26.11.2026 Mehlsäcke: only on a free tile edge within reach
    const st = this.stats(id, s);
    const d = id === 'sack' ? [Math.sin(p.face), Math.cos(p.face)] as [number, number] : dir || this.aimDir(p, this.thrown(s, id) ? st.throwDist : st.range);
    s.firing = true; p.aimX = d[0]; p.aimZ = d[1];
    this.fireSkill(p, id, d[0], d[1]);
    return true;
  }
  fireSkill(p: Player, id: SkillId, dx: number, dz: number) {
    if (p.skills[id].combo) return this.fireCombo(p, id, dx, dz);
    const s = p.skills[id], st = this.stats(id, s), S = this.cfg.skills;
    this.useAmmo(p, this.ak(p, id), st.cost); s.cdT = st.cd; p.face = Math.atan2(dx, dz); p.handT = .9; // another weapon in the hand: rake put away
    const fx = p.x + dx * .35, fy = .75, fz = p.z + dz * .35;
    if (id !== 'chili' && id !== 'wall' && id !== 'sack') this.emit({ k: 'shot', p: p.id, w: id, x: r2(fx), z: r2(fz), a: r2(Math.atan2(dx, dz)) }); // flame: drawn continuously from the player snapshot; wall: event wallPut
    if (id === 'asp') {
      this.aspBolt(p, dx, dz, st, false);
      s.burst = st.shots - 1; s.burstT = st.gap; // rest of the salvo follows in the player update
    } else if (isGun(id)) {
      this.snd('shot');
      const kind: ProjKind = id === 'blue' ? p.berry : id;
      this.burst(fx, fy, fz, kind === 'blue' ? 0x5a7aff : kind === 'black' ? 0x6a3a8a : kind === 'wshot' ? 0xe8c060 : 0xff4060, 8, 2.5, .15, .25);
      const G = S[id], half = G.cone / 2, sig = G.spreadSigma, base = Math.atan2(dx, dz);
      for (let i = 0; i < st.pellets; i++) {
        let g = 0; for (let k = 0; k < 8; k++) { g = gauss() * sig; if (Math.abs(g) <= half) break; g = clamp(g, -half, half); } // normal, cut at the cone edge
        const a = base + g * Math.PI / 180;
        this.projs.push({ id: this.nid++, kind, x: fx, y: fy, z: fz, dx: Math.sin(a), dz: Math.cos(a), speed: rand(10, 12), left: st.range * rand(.85, 1), total: st.range, dmg: st.dmg, pierceLeft: Math.random() < st.cranPierce ? 1 : 0, pf: 1, mine: kind === 'wshot' ? 0 : st.splash, w: .1, hit: new Set() }); // pierce chance: flies through one enemy
      }
    } else if (id === 'wheat') { // Körner-MP: one fast grain; the hotter the gun, the wider the spread
      const W = S.wheat, h = s.heat ?? 0, sig = W.spreadMin + (W.spreadMax - W.spreadMin) * h * h, a = Math.atan2(dx, dz) + clamp(gauss() * sig, -sig * 2, sig * 2) * Math.PI / 180;
      this.projs.push({ id: this.nid++, kind: 'wheat', x: fx, y: fy, z: fz, dx: Math.sin(a), dz: Math.cos(a), speed: W.speed, left: st.range, total: st.range, dmg: st.dmg, pierceLeft: 0, pf: 1, mine: 0, w: W.width ?? .07, hit: new Set() });
      this.sfx('weapons.grain', p.x, p.z);
      s.heat = Math.min(1, h + st.cd / st.dur); s.idle = 0;
    } else if (id === 'pea') { // 25.11.2026 Erbsenpistole: one big heavy pea; 26.11.2026 Basti: pierces pea.pierce enemies, damage x pierceFactor after each
      const E = S.pea;
      this.projs.push({ id: this.nid++, kind: 'pea', x: fx, y: fy, z: fz, dx, dz, speed: E.speed, left: st.range, total: st.range, dmg: st.dmg, pierceLeft: E.pierce ?? 0, pf: E.pierceFactor ?? 1, mine: 0, w: E.width, hit: new Set(), po: p.id });
      this.sfx('weapons.pea', p.x, p.z); this.burst(fx, fy, fz, 0x9ad860, 6, 2, .12, .25);
    } else if (id === 'wall') { // 25.11.2026 Steinkohle: one post where the player is (just behind him)
      this.layWall(p);
    } else if (id === 'sack') { // 26.11.2026 Mehlsäcke: three sacks on the free tile edge in front of the player
      this.laySack(p);
    } else if (id === 'lemon') {
      this.lemonBall(p, dx, dz, st);
    } else if (id === 'chili') {
      this.flame(p, dx, dz, st);
    } else if (id === 'flour') {
      this.flourThrow(p, st);
    } else if (id === 'pan') {
      this.panThrow(p, dx, dz, st);
    } else if (id === 'sling') {
      this.slingShot(p, dx, dz, st);
    } else { // cabbage: contact mine put down right where the player stands (see canLayMine)
      this.snd('throw');
      const b = this.spawnBomb(p.x, .5, p.z, p.x, p.z, st.range, st.dmg, st.minis, false, st.gas, st.poisonMul);
      b.flight = .2; b.fuse = b.flight + (S.cab.mineLife ?? 60); b.mine = true; // 24.11.2026: a mine rots away after mineLife s (snapshot b[7] = life used 0..1)
      const mines = this.bombs.filter(x => x.mine), max = S.cab.maxMines ?? 100;
      if (mines.length > max) { const old = mines[0]; this.bombs.splice(this.bombs.indexOf(old), 1); this.burst(old.x, .2, old.z, 0x6fbf3a, 8, 1, .1, .4); }
    }
  }
  /** Eierschleuder (24.11.2026): the egg flies in a flat arc onto the animal closest to the aim (within aimCone deg and range m),
   *  else range m straight ahead, and bursts where it lands (eggBurst) */
  slingShot(p: Player, dx: number, dz: number, st: SkillStats) {
    const L = this.cfg.skills.sling, cone = (L.aimCone ?? 30) * Math.PI / 180, a0 = Math.atan2(dx, dz);
    let best: Enemy | null = null, bd = st.range + .5;
    for (const e of this.enemies) {
      if (e.dead || this.inTree(e)) continue;
      const ex = e.x - p.x, ez = e.z - p.z, d = hypot(ex, ez); if (d >= bd) continue;
      let da = Math.abs(Math.atan2(ex, ez) - a0); if (da > Math.PI) da = Math.PI * 2 - da;
      if (da <= cone) { best = e; bd = d; }
    }
    const [tx, tz] = this.clampArena(best ? best.x : p.x + dx * st.range, best ? best.z : p.z + dz * st.range);
    const fx = p.x + dx * .4, fz = p.z + dz * .4, d = hypot(tx - fx, tz - fz), flight = clamp(.18 + d * .045, .2, .5);
    this.bombs.push({ id: this.nid++, fx, fy: 1, fz, tx, tz, x: fx, y: 1, z: fz, t: 0, flight, fuse: flight, radius: st.blast, dmg: st.dmg, minis: 0, mini: false, kind: 'egg', gen: 0 });
    this.snd('sling');
  }
  /** raw egg bursts: blast damage + the cabbage poison debuff (shown sulphur yellow) on everything within the radius */
  eggBurst(b: Bomb) {
    this.snd('eggBoom');
    this.emit({ k: 'eggBoom', x: r2(b.tx), z: r2(b.tz), r: r2(b.radius) });
    for (const e of [...this.enemies]) if (!e.dead && !this.inTree(e) && hypot(e.x - b.tx, e.z - b.tz) < b.radius + e.r * .5) { this.poisonEnemy(e, b.dmg, true); this.hurtEnemy(e, b.dmg, { color: 'y' }); }
  }
  /** Spiegeleischleuder: one fast turn with the pan, abrupt stop, then the fried eggs fly out sizzling to a point throw m ahead:
   *  each 0.2-0.3 m from that point, 120 deg (+-spreadJitter) apart, so their scent drifts outwards in three directions */
  panThrow(p: Player, dx: number, dz: number, st: SkillStats) {
    const P = this.cfg.skills.pan;
    p.spinT = p.spinD = P.spin; p.spinK = 'pan'; this.snd('pan');
    const cx = p.x + dx * P.throw, cz = p.z + dz * P.throw, [ax, az] = this.clampArena(cx, cz), a0 = rand(0, Math.PI * 2);
    let a = a0;
    for (let i = 0; i < P.eggs; i++) {
      const r = rand(P.ring[0], P.ring[1]), [x, z] = this.clampArena(ax + Math.cos(a) * r, az + Math.sin(a) * r);
      this.baits.push({ id: this.nid++, x, z, sx: p.x + dx * .4, sz: p.z + dz * .4, y: .9, delay: P.spin * .92 + i * .04, fl: P.flight * rand(.92, 1.08), t: 0, left: st.eat, total: st.eat, r: st.range, age: 0, out: a, eaters: 0, n: 0 });
      a += (P.spread + rand(-P.spreadJitter, P.spreadJitter)) * Math.PI / 180;
    }
  }
  /** fried eggs: in the pan during the spin, flying, then lying (eaten up by the animals around them, or gone after maxLife s) */
  updateBaits(dt: number) {
    const P = this.cfg.skills.pan;
    for (const b of this.baits) b.n = 0;
    for (const e of this.enemies) if (e.bait) { const b = this.baits.find(x => x.id === e.bait); if (b) b.n++; }
    for (const b of [...this.baits]) {
      b.left -= dt * b.eaters; b.eaters = 0;
      if (b.delay > 0) { b.delay -= dt; continue; }
      if (b.t < b.fl) {
        b.t += dt; const k = Math.min(1, b.t / b.fl);
        b.y = .9 * (1 - k) + .03 * k + Math.sin(k * Math.PI) * 1.5;
        if (k >= 1) { b.y = .03; this.emit({ k: 'eggLand', x: r2(b.x), z: r2(b.z) }); this.snd('eggLand'); }
        continue;
      }
      b.age += dt;
      if (b.left <= 0 || b.age > P.maxLife) { this.baits.splice(this.baits.indexOf(b), 1); this.emit({ k: 'eggGone', x: r2(b.x), z: r2(b.z), e: b.left <= 0 ? 1 : 0 }); }
    }
  }
  /** lured by a Spiegelei: runs to the nearest one whose scent reaches it (fewer eaters preferred) and eats instead of attacking */
  lure(e: Enemy, dt: number) {
    let b = e.bait ? this.baits.find(x => x.id === e.bait && x.left > 0 && x.t >= x.fl && x.delay <= 0) : undefined;
    if (!b || !e.eat) { // not eating yet: (re)pick the egg - nearest whose scent reaches it, spread over the eggs (eggs land a moment apart)
      let best: Bait | undefined, bd = 1e9;
      for (const x of this.baits) if (x.delay <= 0 && x.t >= x.fl && x.left > 0) { const d = hypot(e.x - x.x, e.z - x.z), sc = d + (x.n - (x === b ? 1 : 0)) * 1.2; if (d <= x.r && sc < bd) { bd = sc; best = x; } }
      if (!best) { if (b) b.n--; e.bait = 0; e.eat = 0; return false; }
      if (best !== b) { if (b) b.n--; best.n++; b = best; e.bait = b.id; e.target = null; e.eat = 0; }
    }
    const reach = .25 + e.r * .6;
    const d = this.steer(e, b.x, b.z, e.speed * (e.type === 'toad' ? 1.6 : 1), dt, reach);
    if (e.type === 'toad') e.hop += dt / (this.cfg.enemies.toad.hopPeriod || .5);
    if (d <= reach + .35) { // close enough (others crowding round the same egg) // eating: nibbles, the egg shrinks
      b.eaters++; e.eat = (e.eat || 0) + dt + 1e-6; e.face = Math.atan2(b.x - e.x, b.z - e.z);
      if ((e.eat % .55) < dt) { e.lunge = .16; if (Math.random() < .5) this.burst(b.x, .08, b.z, Math.random() < .5 ? 0xfff6e8 : 0xffb030, 3, .7, .05, .25); }
    }
    return true;
  }
  /** Mehlsack: the player spins once and flings flour in every direction -> a cloud around him (max maxClouds, the oldest unlit one goes) */
  flourThrow(p: Player, st: SkillStats) {
    const F = this.cfg.skills.flour;
    p.spinT = p.spinD = F.spin; p.spinK = 'flour'; this.snd('flour');
    const c: Cloud = { id: this.nid++, x: p.x, z: p.z, r: st.range, age: 0, life: F.life, ign: -1, ix: 0, iz: 0, front: 0, dmg: st.dmg, hit: new Set() };
    this.clouds.push(c);
    const unlit = this.clouds.filter(x => x.ign < 0);
    if (unlit.length > (F.maxClouds ?? 100)) this.clouds.splice(this.clouds.indexOf(unlit[0]), 1);
  }
  /** fire touches a cloud at (x, z): it catches there and the flame front eats through it from that point */
  igniteCloud(c: Cloud, x: number, z: number) {
    if (c.ign >= 0) return;
    const d = hypot(x - c.x, z - c.z), k = d > c.r * .95 ? c.r * .95 / d : 1; // start point inside the cloud
    c.ign = c.age; c.ix = c.x + (x - c.x) * k; c.iz = c.z + (z - c.z) * k; c.front = 0;
    this.emit({ k: 'flourFire', x: r2(c.ix), z: r2(c.iz), r: r2(c.r) }); this.snd('flourFire');
  }
  /** flamethrower ray from (x, z) in direction (dx, dz): lights every cloud it reaches */
  flameIgnite(x: number, z: number, dx: number, dz: number, range: number) {
    for (const c of this.clouds) if (c.ign < 0) for (let t = .3; t <= range; t += .25) { const px = x + dx * t, pz = z + dz * t; if (hypot(px - c.x, pz - c.z) < c.r) { this.igniteCloud(c, px, pz); break; } }
  }
  /** clouds: unlit ones drift away after life s and catch fire from burning animals inside; lit ones burn outwards once and die */
  updateClouds(dt: number) {
    const F = this.cfg.skills.flour;
    for (const c of [...this.clouds]) {
      c.age += dt;
      if (c.ign < 0) {
        if (c.age >= c.life) { this.clouds.splice(this.clouds.indexOf(c), 1); continue; }
        const b = this.enemies.find(e => !e.dead && e.burn > 0 && hypot(e.x - c.x, e.z - c.z) < c.r); // a burning animal walks in
        if (b) this.igniteCloud(c, b.x, b.z);
        continue;
      }
      c.front += F.frontSpeed * dt;
      for (const e of this.enemies) {
        if (e.dead || c.hit.has(e.id)) continue;
        if (hypot(e.x - c.x, e.z - c.z) > c.r + e.r * .5 || hypot(e.x - c.ix, e.z - c.iz) > c.front) continue;
        c.hit.add(e.id);
        this.flourBurn(e, F);
        e.burnSum += c.dmg; this.hurtEnemy(e, c.dmg, { silent: true, dot: true, src: 'chili' });
      }
      for (const o of this.clouds) { // the front jumps over to a cloud it touches
        if (o === c || o.ign >= 0) continue;
        const dd = hypot(o.x - c.x, o.z - c.z); if (dd > o.r + c.r) continue;
        const k = dd > 0 ? (c.r - (dd - o.r) / 2) / dd : 0, px = c.x + (o.x - c.x) * k, pz = c.z + (o.z - c.z) * k; // middle of the overlap
        if (hypot(px - c.ix, pz - c.iz) <= c.front) this.igniteCloud(o, px, pz);
      }
      const far = hypot(c.ix - c.x, c.iz - c.z) + c.r;
      if (c.front > far + F.frontSpeed * .6) this.clouds.splice(this.clouds.indexOf(c), 1); // the carpet burns down right behind the front
    }
  }
  /** burns burnTime s at burnDps (one fire stack; a stronger chili fire on the same animal stays) */
  flourBurn(e: Enemy, F: Balancing['skills']['flour']) {
    if (e.dead) return;
    const tick = .5, dmg = F.burnDps * tick;
    if (e.burn <= 0) e.burnT = tick;
    e.burn = Math.max(1, e.burn); e.burnTick = Math.min(e.burnTick || tick, tick); e.burnDmg = Math.max(e.burnDmg || 0, dmg / e.burn); e.burnLeft = Math.max(e.burnLeft, F.burnTime);
  }
  /** one asparagus bolt from the crossbow; follow = later bolt of a salvo (pays its own ammo, own muzzle event) */
  aspBolt(p: Player, dx: number, dz: number, st: SkillStats, follow: boolean) {
    if (follow) { this.useAmmo(p, 'asp', st.cost); p.face = Math.atan2(dx, dz); p.aimX = dx; p.aimZ = dz; }
    const fx = p.x + dx * .35, fy = .75, fz = p.z + dz * .35;
    if (follow) this.emit({ k: 'shot', p: p.id, w: 'asp', x: r2(fx), z: r2(fz), a: r2(Math.atan2(dx, dz)) });
    this.snd('asp'); p.xbT = .9;
    this.projs.push({ id: this.nid++, kind: 'asp', x: fx, y: fy, z: fz, dx, dz, speed: this.cfg.skills.asp.speed, left: st.range, total: st.range, dmg: st.dmg, pierceLeft: st.pierce, pf: st.pf, mine: 0, w: st.width, hit: new Set() });
  }
  /** charge of the throw being held, 0..1 (full after skills.cab.chargeTime) */
  chargeK(p: Player) { return clamp(p.chT / Math.max(.05, this.cfg.skills.cab.chargeTime), 0, 1); }
  /** flight time of a thrown cabbage: longer throws stay longer in the air */
  flightFor(d: number) { return clamp(.3 + d * .055, .35, .8); }
  /** charged throw distance: throwMin without charge, max at full charge (p.thrK) */
  throwAt(p: Player, max: number) { const mn = Math.min(this.cfg.skills.cab.throwMin, max); return mn + (max - mn) * clamp(p.thrK, 0, 1); }
  spawnBomb(fx: number, fy: number, fz: number, tx: number, tz: number, radius: number, dmg: number, minis: number, mini: boolean, gas = 0, pm = 1) {
    const flight = mini ? .35 : this.flightFor(hypot(tx - fx, tz - fz)); // explodes the moment it lands
    const b: Bomb = { id: this.nid++, fx, fy, fz, tx, tz, x: fx, y: fy, z: fz, t: 0, flight, fuse: flight, radius, dmg, minis, mini, kind: 'cab', gen: 0, gas, pm };
    this.bombs.push(b); return b;
  }
  /** a cabbage mine may go down here: not on a tile (field / building), and not right on top of another mine (slight overlap of the blasts is fine) */
  canLayMine(p: Player) {
    const C = this.cfg.skills.cab;
    if (!C.onFields) { const sl = slotAt(this.cfg, this.slots, p.x, p.z), f = sl >= 0 ? this.fieldAt(sl) : undefined; if (f && f.alive) return false; }
    // 25.11.2026 Basti: anywhere except right inside another cabbage; touching is fine (centres >= 2 x model radius apart)
    const gap = C.mineSize !== undefined ? 2 * C.mineSize : this.stats('cab', p.skills.cab).range * (C.mineSpacing ?? 1.6);
    return !this.bombs.some(b => b.mine && hypot(b.x - p.x, b.z - p.z) < gap);
  }
  explode(b: Bomb) {
    const C = this.cfg.skills.cab;
    this.snd(b.mini ? 'boomS' : 'boom');
    this.emit({ k: 'boom', x: r2(b.tx), z: r2(b.tz), r: r2(b.radius), m: b.mini ? 1 : 0 });
    // no pool any more: everything hit is poisoned (poisonDuration, a tick every poisonTick of poisonTickDamage x blast damage, poisonSlow slower)
    for (const e of [...this.enemies]) if (!e.dead && hypot(e.x - b.tx, e.z - b.tz) < b.radius + e.r * .5) { const pd = b.dmg * (b.pm ?? 1); this.poisonEnemy(e, pd); if (b.gas) this.gasEnemy(e, b.gas, pd); this.hurtEnemy(e, b.dmg, { color: 'c', src: 'cab' }); }
    for (let i = 0; i < b.minis; i++) {
      const a = rand(0, Math.PI * 2), t = this.clampArena(b.tx + Math.cos(a), b.tz + Math.sin(a));
      this.spawnBomb(b.tx, .3, b.tz, t[0], t[1], b.radius * C.miniRadiusFactor, b.dmg * C.miniDamageFactor, 0, true, b.gas, b.pm);
    }
  }
  /** cabbage poison debuff: a new hit restarts it (the stronger tick damage counts) */
  poisonEnemy(e: Enemy, blastDmg: number, egg = false) {
    const C = this.cfg.skills.cab; if (e.dead || !C.poisonDuration) return;
    e.poisY = egg; // the last hit decides the colour (egg: sulphur yellow, cabbage: green)
    const iv = Math.max(.05, C.poisonTick), d = blastDmg * C.poisonTickDamage;
    if (e.pois <= 0) { e.poisT = iv; e.poisDmg = d; } else e.poisDmg = Math.max(e.poisDmg, d);
    e.pois = Math.max(1, Math.round(C.poisonDuration / iv));
  }
  /** "Kohlgas" upgrade: a cabbage hit leaves gas on the enemy (as long as the poison); dying with it = chance to burst */
  gasEnemy(e: Enemy, chance: number, blastDmg: number) {
    if (e.dead) return; const on = e.gasT > 0;
    e.gasCh = on ? Math.max(e.gasCh, chance) : chance; e.gasDmg = on ? Math.max(e.gasDmg, blastDmg) : blastDmg; e.gasT = this.cfg.skills.cab.poisonDuration;
  }
  /** gas burst on death: every enemy within gasRadius gets the cabbage poison debuff (no chain: they get no gas) */
  private gasBurst(e: Enemy) {
    const r = this.cfg.skills.cab.gasRadius ?? 1;
    this.snd('boomS'); this.emit({ k: 'boom', x: r2(e.x), z: r2(e.z), r: r2(r), m: 1 });
    for (const o of this.enemies) if (o !== e && !o.dead && hypot(o.x - e.x, o.z - e.z) < r + o.r) this.poisonEnemy(o, e.gasDmg);
  }
  private tickEnemyPoison(e: Enemy, dt: number) {
    if (e.gasT > 0) { e.gasT -= dt; if (e.gasT <= 0) { e.gasCh = 0; e.gasDmg = 0; } }
    if (e.pois <= 0) return;
    e.poisT -= dt;
    while (e.poisT <= 1e-6 && e.pois > 0 && !e.dead) { e.poisT += Math.max(.05, this.cfg.skills.cab.poisonTick); e.pois--; this.hurtEnemy(e, e.poisDmg, { color: e.poisY ? 'y' : 'v', silent: true, dot: true, src: e.poisY ? undefined : 'cab', pois: true }); }
  }
  // ---------- combo weapons ----------
  get CB() { return this.cfg.combos!; }
  /** asparagus pierce upgrade: +step up to `max` targets, the last level pierces every target (PIERCE_ALL) */
  pierceLv(s: SkillState) { const U = this.cfg.upgrades.aspPierce, b = this.cfg.skills.asp.pierce, n = Math.round(((U.max ?? 4) - b) / U.step); return s.pierce >= PIERCE_ALL ? n + 1 : Math.round((s.pierce - b) / U.step); }
  pierceUp(s: SkillState) { const U = this.cfg.upgrades.aspPierce; s.pierce = s.pierce >= (U.max ?? 4) ? PIERCE_ALL : s.pierce + U.step; }
  /** upgrades taken for one weapon (all kinds) */
  upCount(id: SkillId, s: SkillState) {
    return s.lvDmg + s.lvRange + s.lvCd + (id === 'asp' ? this.pierceLv(s) : 0) + s.pierceBonus + s.sizeLv + s.salvoLv + s.extraPel + s.cranPierceLv + s.mineLv + s.minis + s.gasLv + s.poisLv + s.effLv + s.tgtLv + s.xferLv + s.sweepLv + s.tickLv;
  }
  /** special upgrade levels of a weapon by upgrade key (asp_pierce, cran_pel, ...) */
  private specials(id: SkillId, s: SkillState): Record<string, number> {
    const all: Record<string, number> = { asp_pierce: this.pierceLv(s), asp_pb: s.pierceBonus, asp_size: s.sizeLv, asp_salvo: s.salvoLv, cran_pel: s.extraPel, cran_pierce: s.cranPierceLv, cran_mine: s.mineLv, cab_mini: s.minis, cab_gas: s.gasLv, cab_pois: s.poisLv, lemon_eff: s.effLv, lemon_tgt: s.tgtLv, lemon_xfer: s.xferLv, chili_sweep: s.sweepLv, chili_tick: s.tickLv };
    const out: Record<string, number> = {}; for (const k in all) if (k.startsWith(id + '_')) out[k] = Math.max(0, all[k]); return out;
  }
  /** combo weapon owned by this main weapon state: every upgrade of both weapons folded into one set of numbers */
  comboStats(m: SkillState): ComboStats {
    const cid = m.combo as ComboId, CB = this.CB, C = CB.list[cid], u = m.partner!, U = this.cfg.upgrades, S = this.cfg.skills;
    const sp = { ...this.specials(C.main, m), ...this.specials(C.sub, u) }, keep = C.keep || [];
    let conv = 0; for (const k in sp) if (!keep.includes(k)) conv += sp[k];
    const k = (key: string) => keep.includes(key) ? (sp[key] || 0) : 0;
    const dm = 1 + U.damagePerLevel * (m.lvDmg + u.lvDmg) + CB.convertDamage * conv, rm = 1 + U.rangePerLevel * (m.lvRange + u.lvRange), cm = Math.pow(1 - U.cooldownPerLevel, m.lvCd + u.lvCd);
    const chTick = (t: number) => Math.max(U.chiliTick.min, t * Math.pow(U.chiliTick.factor, k('chili_tick')));
    const o: ComboStats = { cid, dmg: C.damage * dm, dmgPct: dm, range: (C.range ?? C.throwDistance ?? 3) * rm, cd: C.cooldown * cm, cost: C.ammoPerShot, shots: 1, gap: 0, need: 0, throwDist: C.throwDistance ?? 0,
      count: 1, pierce: 0, pf: 1, width: C.width ?? .3, radius: (C.radius ?? 0) * rm, blast: 0, burn: C.burnStacks ?? 0, tick: S.chili.burnTick, shock: C.shockDamage ?? 0, shockR: CB.shock.radius, shockTick: CB.shock.tick,
      links: 0, linkRange: 0, minis: 0, berryDmg: 0, spikeDmg: 0, splash: 0 };
    switch (cid) {
      case 'jam': o.shots = C.burstShots + k('cran_pel'); o.gap = C.burstGap * cm; o.width = C.width * (1 + U.aspSize.step * k('asp_size')); o.radius = C.blastRadius * (1 + .1 * k('cran_mine')); o.blast = C.blastDamage; break;
      case 'cole': o.range = C.throwDistance; o.count = C.spikes + 4 * k('cab_mini'); o.pierce = keep.includes('asp_pierce') && (C.main === 'asp' ? m : u).pierce >= PIERCE_ALL ? PIERCE_ALL : C.spikePierce + k('asp_pierce'); o.pf = Math.min(1, .7 + U.aspPierceBonus.step * k('asp_pb')); o.width = .22 * (1 + U.aspSize.step * k('asp_size')); o.spikeDmg = C.spikeDamage * dm; o.linkRange = C.spikeRange * rm; break;
      case 'sour': o.count = C.arrows + k('lemon_tgt'); o.width = C.width * (1 + U.aspSize.step * k('asp_size')); o.shock = C.shockDamage + .1 * k('lemon_xfer'); break;
      case 'lance': o.radius = C.radius * (1 + .3 * k('asp_size')); o.tick = chTick(S.chili.burnTick); break;
      case 'cabboom': o.range = C.throwDistance; o.count = C.berries + 2 * k('cran_pel'); o.berryDmg = C.berryDamage * dm * (1 + .1 * k('cran_mine')); o.minis = k('cab_mini'); break;
      case 'shock': o.count = C.pellets + k('cran_pel'); o.dmg *= 1 + .1 * k('cran_mine'); o.links = C.links + k('lemon_tgt'); o.linkRange = C.linkRange * (1 + .1 * k('lemon_xfer')); break;
      case 'hot': o.count = Math.round((S.cran.pellets + U.cranPellets.step * k('cran_pel')) * C.pelletFactor); o.range = S.cran.range * C.rangeFactor * rm; o.pierce = C.pierce; o.tick = chTick(S.chili.burnTick);
        o.splash = Math.min(1, S.cran.splashDamage + U.cranSplash.step * k('cran_mine')); break;
      case 'rocket': o.range = C.range * rm; o.minis = k('cab_mini'); o.width = C.size; break;
      case 'kimchi': o.range = C.throwDistance; o.tick = chTick(C.poolTick); break;
      case 'chilight': o.width = C.width * (1 + .2 * k('chili_sweep')); o.shock = C.shockDamage + .1 * k('lemon_xfer'); o.shockR = CB.shock.radius + .2 * k('lemon_tgt'); o.shockTick = chTick(CB.shock.tick); break;
    }
    o.need = this.minAmmo(cid, o.cost); // 27.11.2026: no minimum ammo any more
    return o;
  }
  /** thrown weapons aim at a throw distance instead of their range */
  thrown(s: SkillState, id: SkillId) { void id; return s.combo ? !!this.CB.list[s.combo as ComboId].throwDistance : false; } // plain cabbage is a mine since 22.11.2026
  /** combo weapon whose sub weapon uses this fruit: ammo goes to the main weapon, x subAmmo */
  comboOwner(p: Player, t: SkillId): { id: SkillId; f: number } | null {
    if (!p.skills[t].merged) return null;
    for (const id of SKILLS) { const s = p.skills[id]; if (s.combo && s.partner === p.skills[t]) return { id, f: this.CB.list[s.combo as ComboId].subAmmo }; }
    return null;
  }
  /** combos this player could take now: both weapons learned, not merged, each with unlockUpgrades upgrades */
  comboReady(p: Player): ComboId[] {
    const CB = this.cfg.combos; if (!CB) return [];
    return COMBOS.filter(cid => {
      const C = CB.list[cid]; if (!C) return false; const m = p.skills[C.main], u = p.skills[C.sub];
      return m.learned && u.learned && !m.combo && !u.combo && !m.merged && !u.merged && this.upCount(C.main, m) >= CB.unlockUpgrades && this.upCount(C.sub, u) >= CB.unlockUpgrades;
    });
  }
  /** merge: the main weapon becomes the combo, the sub weapon's slot gets free, its ammo is converted */
  mergeCombo(p: Player, cid: ComboId) {
    const C = this.CB.list[cid], m = p.skills[C.main], u = p.skills[C.sub];
    m.combo = cid; m.partner = u; m.learned = true; if (!p.slots.includes(C.main)) p.slots.push(C.main);
    u.merged = true; u.learned = false; u.firing = false; p.slots = p.slots.filter(x => x !== C.sub);
    p.ammo[C.main] += Math.floor(p.ammo[C.sub] * C.subAmmo); p.ammo[C.sub] = 0;
    if (p.active === C.sub) p.active = C.main;
    this.emit({ k: 'combo', p: p.id, c: COMBOS.indexOf(cid), x: r2(p.x), z: r2(p.z) }); this.sfx('ui.rarity', p.x, p.z);
  }
  /** fire a combo weapon (called through fireSkill of its main weapon) */
  fireCombo(p: Player, id: SkillId, dx: number, dz: number) {
    const s = p.skills[id], cs = this.comboStats(s), C = this.CB.list[cs.cid], a = Math.atan2(dx, dz);
    this.useAmmo(p, id, cs.cost); s.cdT = cs.cd; p.face = a; p.handT = .9; p.cwT = 1.1; p.cwId = cs.cid;
    const fx = p.x + dx * .45, fy = .78, fz = p.z + dz * .45;
    this.emit({ k: 'cshot', p: p.id, c: COMBOS.indexOf(cs.cid), x: r2(fx), z: r2(fz), a: r2(a) });
    const proj = (kind: ProjKind, ang: number, o: Partial<Proj>) => this.projs.push({ id: this.nid++, kind, x: fx, y: fy, z: fz, dx: Math.sin(ang), dz: Math.cos(ang), speed: 12, left: cs.range, total: cs.range, dmg: cs.dmg, pierceLeft: 0, pf: 1, mine: 0, w: .1, hit: new Set(), cs, ...o });
    const bomb = (kind: Bomb['kind'], fuse: number) => { // charged throw like the cabbage; fuse counts from a 0.6 s flight, so the time on the ground stays the same
      const td = this.throwAt(p, cs.throwDist), t = this.clampArena(p.x + dx * td, p.z + dz * td), flight = this.flightFor(hypot(t[0] - fx, t[1] - fz));
      this.snd('throw'); this.bombs.push({ id: this.nid++, fx, fy, fz, tx: t[0], tz: t[1], x: fx, y: fy, z: fz, t: 0, flight, fuse: Math.max(flight, fuse + flight - .6), radius: cs.radius, dmg: cs.dmg, minis: cs.minis, mini: false, kind, gen: 0, cs }); };
    switch (cs.cid) {
      case 'jam': this.jamBolt(p, dx, dz, cs, false); s.burst = cs.shots - 1; s.burstT = cs.gap; break;
      case 'cole': bomb('cole', C.fuse); break;
      case 'cabboom': bomb('cabboom', C.fuse + .6); break;
      case 'kimchi': bomb('kimchi', C.fuse + .5); break;
      case 'sour': { this.snd('asp'); const n = cs.count, arc = C.arc * Math.PI / 180; for (let i = 0; i < n; i++) proj('sour', a + (n > 1 ? (i / (n - 1) - .5) * arc : 0), { speed: C.speed, pierceLeft: 999, w: cs.width, shk: cs.shock }); break; }
      case 'lance': this.sfx('weapons.chiliStart', p.x, p.z); proj('lance', a, { speed: C.speed, pierceLeft: 999, w: cs.radius, r: cs.radius, burn: cs.burn, tick: cs.tick, dmgPct: cs.dmgPct }); break;
      case 'rocket': this.snd('boomS'); proj('rocket', a, { speed: C.speed, w: cs.width / 2, r: cs.radius, b: C.edge }); this.emit({ k: 'backblast', x: r2(p.x - dx * .5), z: r2(p.z - dz * .5), a: r2(a) }); break;
      case 'shock': case 'hot': {
        this.snd('shot'); const S = this.cfg.skills.cran, half = (cs.cid === 'shock' ? C.cone : S.cone) / 2, sig = S.spreadSigma;
        for (let i = 0; i < cs.count; i++) {
          let g = 0; for (let k = 0; k < 8; k++) { g = gauss() * sig; if (Math.abs(g) <= half) break; g = clamp(g, -half, half); }
          const an = a + g * Math.PI / 180, rr = cs.range * rand(.6, 1);
          if (cs.cid === 'shock') proj('shock', an, { speed: rand(9, 11), left: rr, total: rr });
          else proj('hot', an, { speed: rand(10, 12), left: rr, total: rr, pierceLeft: cs.pierce, mine: cs.splash, burn: cs.burn, tick: cs.tick, dmgPct: cs.dmgPct });
        }
        break;
      }
      case 'chilight': {
        this.snd('boom'); this.sfx('weapons.lemon', p.x, p.z);
        this.lwaves.push({ ox: p.x + dx * .7, oz: p.z + dz * .7, dx, dz, d: 0, len: cs.range, w: cs.width, sp: C.speed, dmg: cs.dmg, kb: C.knockback, cs, hit: new Set() });
        this.emit({ k: 'slam', x: r2(p.x + dx * .7), z: r2(p.z + dz * .7), a: r2(a), l: r2(cs.range), w: r2(cs.width), sp: C.speed });
        break;
      }
    }
  }
  /** Jam-Bow bolt (salvo like the crossbow) */
  jamBolt(p: Player, dx: number, dz: number, cs: ComboStats, follow: boolean) {
    if (follow) { this.useAmmo(p, 'asp', cs.cost); p.face = Math.atan2(dx, dz); p.aimX = dx; p.aimZ = dz; p.cwT = 1.1; this.emit({ k: 'cshot', p: p.id, c: COMBOS.indexOf('jam'), x: r2(p.x + dx * .45), z: r2(p.z + dz * .45), a: r2(Math.atan2(dx, dz)) }); }
    this.snd('asp');
    const C = this.CB.list.jam;
    this.projs.push({ id: this.nid++, kind: 'jam', x: p.x + dx * .45, y: .78, z: p.z + dz * .45, dx, dz, speed: C.speed, left: cs.range, total: cs.range, dmg: cs.dmg, pierceLeft: 0, pf: 1, mine: 0, w: cs.width, hit: new Set(), r: cs.radius, b: cs.blast, cs });
  }
  /** "unter Strom": crackles, every tick hurts itself and its neighbours */
  applyShock(e: Enemy, dmg: number, cs: ComboStats) {
    if (e.dead) return;
    const S = this.CB.shock;
    if (e.shock <= 0) e.shockT = cs.shockTick * .5;
    e.shock = S.duration; e.shockDmg = Math.max(e.shock > 0 ? e.shockDmg : 0, dmg); e.shockR = cs.shockR; e.shockTk = cs.shockTick;
  }
  private tickShock(e: Enemy, dt: number) {
    if (e.shock <= 0) return;
    e.shock -= dt; e.shockT -= dt;
    if (e.shockT > 0) return;
    e.shockT += e.shockTk;
    const segs: number[][] = [], dmg = e.shockDmg;
    for (const o of this.enemies) if (o !== e && !o.dead && hypot(o.x - e.x, o.z - e.z) < e.shockR + o.r + e.r) { segs.push([r2(o.x), r2(o.z)]); this.hurtEnemy(o, dmg, { color: 'z', silent: true, src: 'lemon' }); }
    this.emit({ k: 'shockArc', x: r2(e.x), z: r2(e.z), s: segs });
    this.hurtEnemy(e, dmg, { color: 'z', silent: true, src: 'lemon' });
    if (e.shock <= 0) e.shockDmg = 0;
  }
  /** projectile of a combo weapon hits an enemy; true = projectile is used up */
  private comboHit(pr: Proj, e: Enemy): boolean {
    const cs = pr.cs!;
    switch (pr.kind) {
      case 'jam': this.jamPop(pr, pr.x, pr.z, e); return true;
      case 'spike':
        this.hurtEnemy(e, pr.dmg, { color: 'g', src: 'asp' }); this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: 0 });
        if (pr.pierceLeft > 0) { pr.pierceLeft--; pr.dmg *= pr.pf; return false; } return true;
      case 'sour':
        this.hurtEnemy(e, pr.dmg, { color: 'z', src: 'lemon' }); this.applyShock(e, pr.dmg * (pr.shk || 0), cs);
        this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: 2 }); return false;
      case 'lance':
        this.ignite(e, { tick: pr.tick!, dmgPct: pr.dmgPct! }, pr.burn || 1); this.hurtEnemy(e, pr.dmg, { color: 'o', src: 'chili' }); return false;
      case 'hot':
        this.ignite(e, { tick: pr.tick!, dmgPct: pr.dmgPct! }, pr.burn || 1); this.hurtEnemy(e, pr.dmg, { bleed: true, color: 'o', src: 'cran' });
        this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: 3 });
        if (pr.pierceLeft > 0) { pr.pierceLeft--; return false; } return true;
      case 'rocket': this.rocketBoom(pr, e.x, e.z); return true;
    }
    return true;
  }
  /** combo projectile reached the end of its flight */
  private comboLand(pr: Proj) {
    if (pr.kind === 'jam') this.jamPop(pr, pr.x, pr.z, null);
    else if (pr.kind === 'rocket') this.rocketBoom(pr, pr.x, pr.z);
    else if (pr.kind === 'hot') this.mines.push({ id: this.nid++, x: pr.x, z: pr.z, dmg: pr.dmg * pr.mine, t: this.cfg.skills.cran.splashDelay, fire: { tick: pr.tick!, dmgPct: pr.dmgPct!, n: 1 } });
    else if (pr.kind === 'shock') { const C = this.CB.list.shock, cs = pr.cs!; this.snodes.push({ id: this.nid++, x: pr.x, z: pr.z, t: .15, ticks: C.ticks, dmg: cs.dmg, links: cs.links, lr: cs.linkRange, lw: C.linkWidth, tot: C.ticks }); }
  }
  /** Jam-Bow: berry tip bursts, everything around bleeds */
  private jamPop(pr: Proj, x: number, z: number, first: Enemy | null) {
    const r = pr.r || .5;
    if (first) this.hurtEnemy(first, pr.dmg, { color: 'p', src: 'asp', bleed: true });
    for (const e of [...this.enemies]) if (e !== first && !e.dead && !this.airborne(e) && hypot(e.x - x, e.z - z) < r + e.r) this.hurtEnemy(e, pr.dmg * (pr.b || .5), { color: 'p', src: 'cran', bleed: true });
    this.emit({ k: 'jamPop', x: r2(x), z: r2(z), r: r2(r) }); this.snd('berryPop');
  }
  /** Rocabblauncher: huge blast, damage falls off to the edge */
  private rocketBoom(pr: Proj, x: number, z: number) {
    const r = pr.r || 4, edge = pr.b ?? .5;
    for (const e of [...this.enemies]) { if (e.dead) continue; const d = hypot(e.x - x, e.z - z); if (d < r + e.r * .5) this.hurtEnemy(e, pr.dmg * (1 - (1 - edge) * clamp(d / r, 0, 1)), { color: 'z', src: 'lemon', dot: this.airborne(e) }); }
    const C = this.cfg.skills.cab;
    for (let i = 0; i < (pr.cs?.minis || 0); i++) { const a = rand(0, Math.PI * 2), t = this.clampArena(x + Math.cos(a) * rand(1.5, r), z + Math.sin(a) * rand(1.5, r)); this.spawnBomb(x, .3, z, t[0], t[1], C.radius * C.miniRadiusFactor, pr.dmg * .15, 0, true); }
    this.emit({ k: 'rocketBoom', x: r2(x), z: r2(z), r: r2(r) }); this.snd('boom'); this.snd('boom');
  }
  /** explosions of thrown combo weapons */
  private comboExplode(b: Bomb) {
    const cs = b.cs!, C = this.CB.list[cs.cid], x = b.tx, z = b.tz;
    const blast = (src: FruitType, color: string) => { for (const e of [...this.enemies]) if (!e.dead && hypot(e.x - x, e.z - z) < b.radius + e.r * .5) this.hurtEnemy(e, b.dmg, { color, src }); };
    if (b.kind === 'cole') { // spiked time bomb: blast + asparagus in all directions
      blast('cab', 'c'); this.snd('boom');
      const n = cs.count, a0 = rand(0, Math.PI * 2);
      for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; this.projs.push({ id: this.nid++, kind: 'spike', x, y: .45, z, dx: Math.sin(a), dz: Math.cos(a), speed: C.spikeSpeed, left: cs.linkRange, total: cs.linkRange, dmg: cs.spikeDmg, pierceLeft: cs.pierce - 1, pf: cs.pf, mine: 0, w: cs.width, hit: new Set(), cs }); }
      this.emit({ k: 'coleBoom', x: r2(x), z: r2(z), r: r2(b.radius) });
    } else if (b.kind === 'cabboom') { // cabbage full of berries: blast + poison debuff + berries in 5 directions
      this.explode(b);
      const n = cs.count, dirs = Math.max(1, C.directions), a0 = rand(0, Math.PI * 2);
      for (let i = 0; i < n; i++) {
        const dir = i % dirs, a = a0 + dir / dirs * Math.PI * 2 + rand(-.16, .16), d = rand(C.scatter[0], C.scatter[1]), t = this.clampArena(x + Math.sin(a) * d, z + Math.cos(a) * d), fl = .35 + d * .08;
        this.mines.push({ id: this.nid++, x: t[0], z: t[1], sx: x, sz: z, fl, ft: fl, dmg: cs.berryDmg, t: C.berryDelay + rand(0, .3), r: C.berryRadius, bleed: true });
      }
      this.emit({ k: 'cabboom', x: r2(x), z: r2(z), r: r2(b.radius) });
    } else if (b.kind === 'kimchi') { // splits 3 x 3, each blast leaves a burning pool
      blast('chili', 'o'); this.snd(b.gen ? 'boomS' : 'boom');
      const pr = b.radius * .9;
      this.pools.push({ id: this.nid++, x, z, r: pr, t: C.poolDuration, tickT: cs.tick, ticks: Math.round(C.poolDuration / cs.tick), dmg: b.dmg * C.poolDamage, dur: C.poolDuration, iv: cs.tick, fire: { tick: this.cfg.skills.chili.burnTick, dmgPct: cs.dmgPct } });
      const nSplit = C.splits[b.gen];
      if (nSplit) {
        const sc = C.splitScale, dist0 = C.splitDistance * Math.pow(sc, b.gen), a0 = rand(0, Math.PI * 2);
        for (let i = 0; i < nSplit; i++) {
          const a = a0 + i / nSplit * Math.PI * 2 + rand(-.25, .25), t = this.clampArena(x + Math.sin(a) * dist0, z + Math.cos(a) * dist0);
          this.bombs.push({ id: this.nid++, fx: x, fy: .3, fz: z, tx: t[0], tz: t[1], x, y: .3, z, t: 0, flight: .35, fuse: .45, radius: b.radius * sc, dmg: b.dmg * sc, minis: 0, mini: true, kind: 'kimchi', gen: b.gen + 1, cs });
        }
      }
      this.emit({ k: 'kimchiBoom', x: r2(x), z: r2(z), r: r2(b.radius), g: b.gen });
    }
  }
  /** Shockgun berries and Chillightning waves */
  private updateCombos(dt: number) {
    for (let i = this.snodes.length - 1; i >= 0; i--) {
      const n = this.snodes[i]; n.t -= dt; if (n.t > 0) continue;
      n.t += this.CB.list.shock.tickInterval; n.ticks--;
      // lightning to the nearest other berries; everything between gets hit
      const near = this.snodes.filter(o => o !== n && hypot(o.x - n.x, o.z - n.z) <= n.lr).sort((a, b) => hypot(a.x - n.x, a.z - n.z) - hypot(b.x - n.x, b.z - n.z)).slice(0, n.links);
      const segs: number[][] = [];
      for (const o of near) {
        segs.push([r2(o.x), r2(o.z)]);
        const lx = o.x - n.x, lz = o.z - n.z, L = hypot(lx, lz) || 1, ux = lx / L, uz = lz / L;
        for (const e of [...this.enemies]) {
          if (e.dead || this.airborne(e)) continue;
          const ex = e.x - n.x, ez = e.z - n.z, t = clamp(ex * ux + ez * uz, 0, L);
          if (hypot(ex - ux * t, ez - uz * t) < n.lw + e.r) this.hurtEnemy(e, n.dmg, { color: 'z', silent: true, src: 'lemon' });
        }
      }
      this.emit({ k: 'arcs', x: r2(n.x), z: r2(n.z), s: segs });
      if (n.ticks <= 0) { this.snodes.splice(i, 1); this.emit({ k: 'berryPop', x: r2(n.x), z: r2(n.z), r: .25, s: 1 }); }
    }
    for (let i = this.lwaves.length - 1; i >= 0; i--) {
      const w = this.lwaves[i], d0 = w.d; w.d = Math.min(w.len, w.d + w.sp * dt);
      for (const e of this.enemies) {
        if (e.dead || w.hit.has(e)) continue;
        const ex = e.x - w.ox, ez = e.z - w.oz, along = ex * w.dx + ez * w.dz, perp = ex * -w.dz + ez * w.dx;
        if (along < d0 - e.r - .2 || along > w.d + e.r || Math.abs(perp) > w.w / 2 + e.r) continue;
        w.hit.add(e);
        this.hurtEnemy(e, w.dmg, { color: 'z', src: 'lemon', dot: this.airborne(e) }); this.applyShock(e, w.dmg * w.cs.shock, w.cs);
        if (!e.boss && !e.dead && !this.cfg.enemies[e.type].heavy) { const sd = perp === 0 ? (Math.random() < .5 ? -1 : 1) : Math.sign(perp); e.kbx = -w.dz * sd; e.kbz = w.dx * sd; e.kbLeft = w.kb; }
      }
      if (w.d >= w.len) this.lwaves.splice(i, 1);
    }
  }
  clampArena(x: number, z: number): [number, number] { return clampArena(this.cfg, this.sb, x, z); }

  // ---------- enemies ----------
  spawnEnemy(type: EnemyType, angle: number, elite = false) {
    if (this.cfg.enemies[type].heavy) elite = false; // 29.11.2026 the Stelzstumpf is big enough
    const EL = this.cfg.enemies.elite, D = this.cfg.enemies[type], R = this.cfg.waves.spawnRadius, N = this.nightMul(), G = this.waveScale(), hpF = this.f(this.cfg.coop.enemyHpExponent) * (elite ? EL.hp : 1) * N.hp * G.hp;
    const e: Enemy = {
      id: this.nid++, type, x: Math.cos(angle) * R, z: Math.sin(angle) * R, hp: D.hp * hpF, maxHp: D.hp * hpF,
      shield: (D.shield || 0) * hpF, shieldMax: (D.shield || 0) * hpF, shieldT: D.shieldRegen || 3, r: D.radius * (elite ? EL.scale : 1), speed: D.speed,
      frz: 0, stun: 0, stunMax: 0, bleed: 0, bleedT: 1, flash: 0, atkT: 1, think: 0, target: null, carry: [], fleeing: false, leave: 0, face: angle + Math.PI,
      walk: rand(0, 7), hop: rand(0, 1), state: 'approach', st: 0, cdx: 0, cdz: 1, hitThisCharge: false,
      tongueT: 0, tongueCd: D.tongueCooldown || 1.5, tongueLen: 1, lunge: 0, dead: false, hurtOnce: false, kbx: 0, kbz: 0, kbLeft: 0, laughT: rand(2, 3.5), elite, dmgMul: (elite ? EL.damage : 1) * N.damage * G.damage, wv: this.wave,
      burn: 0, burnT: 0, burnTick: this.cfg.skills.chili.burnTick, burnDmg: 0, burnLeft: 0, burnSum: 0, burnNum: 0, shock: 0, shockT: 0, shockDmg: 0, shockR: 0, shockTk: .5, pois: 0, poisT: 0, poisDmg: 0, gasT: 0, gasCh: 0, gasDmg: 0, puff: rand(0, D.puffEvery || 2),
      hx: 0, hz: 0, cx: 0, cz: 0, y: 0, thorn: 0, thornT: 0, bx: 0, bz: 0, cs: -1, stealT: 0, cmax: 0,
    };
    if (this.cfg.enemies[type].surge) e.sg = rand(0, 1);
    if (type === 'raccoon' && this.cfg.chest) e.cmax = Math.floor(this.cfg.chest.carryStart + this.cfg.chest.carryPerWave * Math.max(0, this.wave - 1));
    else if (D.chest && this.cfg.chest) e.cmax = D.carryMax || 5; // 25.11.2026 red pandas steal from the chest too
    if (type === 'squirrel' && !this.squirrelStart(e)) return; // no nut tree (any more): nobody comes
    this.enemies.push(e); this.waveSpawned++;
  }
  /** place k on the circle around the chest */
  thiefPos(k: number): [number, number] { const C = this.cfg.chest!, a = k / C.maxThieves * Math.PI * 2 + Math.PI / C.maxThieves; return [Math.cos(a) * C.radius, Math.sin(a) * C.radius]; }
  private thiefAt(k: number, me: Enemy) { return this.enemies.some(o => o !== me && !o.dead && o.cmax > 0 && o.cs === k && !o.fleeing && o.leave <= 0); }
  /** the raccoon's place at the chest (keeps its own, else the free place farthest from the taken ones, near its way in); -1 = none */
  thiefSlot(e: Enemy) {
    if (!this.chestAtk && !this.stealables().length) { e.cs = -1; return -1; }
    if (e.cs >= 0 && !this.thiefAt(e.cs, e)) return e.cs;
    const C = this.cfg.chest!, N = C.maxThieves, taken: number[] = [], free: number[] = [];
    for (let k = 0; k < N; k++) (this.thiefAt(k, e) ? taken : free).push(k);
    if (!free.length) { e.cs = -1; return -1; }
    const me = Math.atan2(e.z, e.x), gap = (k: number) => taken.length ? Math.min(...taken.map(t => Math.min(Math.abs(k - t), N - Math.abs(k - t)))) : N;
    const ang = (k: number) => { const [x, z] = this.thiefPos(k); let d = Math.abs(Math.atan2(z, x) - me); if (d > Math.PI) d = Math.PI * 2 - d; return d; };
    free.sort((a, b) => (gap(b) - gap(a)) || (ang(a) - ang(b)));
    e.cs = free[0]; e.stealT = C.stealInterval; return e.cs;
  }
  /** everything the players have: ammo (berries, weapon fruits, flour, fried eggs) and the bag, as [player, pool key, item type, count] */
  stealables(): [Player, string, FruitType, number][] {
    const out: [Player, string, FruitType, number][] = [];
    for (const p of this.players) {
      for (const k of SKILLS) if (p.ammo[k] >= 1) out.push([p, 'a:' + k, (AMMO_OF[k] ?? k) as FruitType, Math.floor(p.ammo[k])]);
      for (const [t, n] of Object.entries(p.inv)) if ((n || 0) >= 1) out.push([p, 'i:' + t, t as FruitType, Math.floor(n!)]);
    }
    return out;
  }
  /** one item out of the chest (random, weighted by stock) into the raccoon's arms; full -> runs away fast */
  stealFromChest(e: Enemy) {
    const all = this.stealables(), sum = all.reduce((a, x) => a + x[3], 0);
    if (!sum) { e.cs = -1; e.target = null; return; }
    let r = Math.random() * sum, pick = all[0];
    for (const x of all) { r -= x[3]; if (r <= 0) { pick = x; break; } }
    const [p, key, type] = pick, k = key.slice(2);
    if (key[0] === 'a') p.ammo[k as SkillId] = Math.max(0, p.ammo[k as SkillId] - 1); else p.inv[k as FruitType] = Math.max(0, (p.inv[k as FruitType] || 0) - 1);
    const fr = this.spawnFruit(type, 0, 0, .6, 0, 0, 0, -1); fr.state = 'carried'; fr.val = 1; fr.nx = true;
    e.carry.push(fr); e.lunge = .15; this.sfx(e.type + '.steal', e.x, e.z); this.emit({ k: 'steal', e: e.id, t: FRUITS.indexOf(type) });
    if (e.carry.length >= e.cmax) { e.fleeing = true; e.cs = -1; e.target = { kind: 'flee' }; e.laughT = rand(.3, .8); this.sfx(e.type + '.flee', e.x, e.z); }
  }
  nearestField(x: number, z: number) { let best: Field | null = null, bd = 1e9; for (const f of this.fields) if (f.alive && f.hp > 0 && !this.isForest(f)) { const d = hypot(x - f.x, z - f.z); if (d < bd) { bd = d; best = f; } } return best; }
  chooseTarget(e: Enemy): Target {
    if (e.fleeing) return { kind: 'flee' };
    const D = this.cfg.enemies[e.type];
    if (e.type === 'raccoon' && this.chestOn) { // 23.11.2026: raccoons steal from the chest; whoever finds no place there attacks the nearest player
      if (!e.pHit && (e.pChase ?? 0) < (this.cfg.chest?.attackFirst ?? 0)) { // 24.11.2026: one go at the nearest player first
        let fp: Player | null = null, fd = 1e9;
        for (const p of this.players) if (p.alive) { const d = dist(e, p); if (d < fd) { fd = d; fp = p; } }
        if (fp) return { kind: 'player', p: fp };
      }
      if (this.thiefSlot(e) >= 0) return { kind: 'chest' };
      let bp: Player | null = null, bd = 1e9;
      for (const p of this.players) if (p.alive) { const d = dist(e, p); if (d < bd) { bd = d; bp = p; } }
      if (bp) return { kind: 'player', p: bp };
    }
    const aggro = D.aggroRadius ?? this.cfg.enemies.aggroRadius;
    if (D.chest && this.chestOn && !this.sb) { // 25.11.2026 red panda: heads for the chest, but attacks every player within its big aggro radius
      let bp: Player | null = null, bd = aggro;
      for (const p of this.players) if (p.alive) { const d = dist(e, p); if (d < bd) { bd = d; bp = p; } }
      if (bp) return { kind: 'player', p: bp };
      if (this.thiefSlot(e) >= 0) return { kind: 'chest' };
    }
    if (!D.peaceful) {
      let bp: Player | null = null, bd = this.sb ? 1e9 : aggro; // test room: everyone goes for the player
      for (const p of this.players) if (p.alive) { const d = dist(e, p); if (d < bd) { bd = d; bp = p; } }
      if (bp) return { kind: 'player', p: bp };
    }
    // fruit: preferred kinds first, then everything else it takes (steals or eats). 26.11.2026 research: no animal takes food any more
    const want = this.chestAtk ? null : D.eats || D.steals;
    if (want) {
      const near = (types: FruitType[]) => { let best: Fruit | null = null, b2 = 1e9; for (const fr of this.fruits) if (fr.state === 'ground' && types.includes(fr.type) && this.topOfStack(fr)) { const d = dist(e, fr); if (d < b2) { b2 = d; best = fr; } } return best; };
      const best = (D.prefers && near(D.prefers)) || near(want);
      if (best) return { kind: 'fruit', fr: best };
    }
    if (D.peaceful) { // strolls around the garden until it finds something
      const t = e.target;
      if (t && t.kind === 'wander' && hypot(t.x - e.x, t.z - e.z) > .5) return t;
      const f = this.fields.length ? this.fields[Math.floor(Math.random() * this.fields.length)] : null, a = rand(0, Math.PI * 2), r = rand(.5, 3);
      const [x, z] = this.clampArena((f ? f.x : 0) + Math.cos(a) * r, (f ? f.z : 0) + Math.sin(a) * r);
      return { kind: 'wander', x, z };
    }
    if (D.prefersFields) { let best: Field | null = null, bd = 1e9; for (const f of this.fields) if (f.alive && f.hp > 0 && D.prefersFields.includes(f.type)) { const d = dist(e, f); if (d < bd) { bd = d; best = f; } } if (best) return { kind: 'field', f: best }; }
    if (D.onlyFields) { // 25.11.2026 toads only eat berry bushes: none left -> they go for the nearest player
      let bp: Player | null = null, bd = 1e9;
      for (const p of this.players) if (p.alive) { const d = dist(e, p); if (d < bd) { bd = d; bp = p; } }
      return bp ? { kind: 'player', p: bp } : null;
    }
    const f = this.nearestField(e.x, e.z); if (f) return { kind: 'field', f };
    if (this.chestAtk) { // 26.11.2026 no field with HP left: off to the chest, else the nearest player
      if (this.thiefSlot(e) >= 0) return { kind: 'chest' };
      let bp: Player | null = null, bd = 1e9;
      for (const p of this.players) if (p.alive) { const d = dist(e, p); if (d < bd) { bd = d; bp = p; } }
      if (bp) return { kind: 'player', p: bp };
    }
    return null;
  }
  /** a stacked egg can only be taken from the top of the pyramid */
  topOfStack(fr: Fruit) { return fr.sk === undefined || !this.fruits.some(o => o.src === fr.src && o.sk !== undefined && o.sk > fr.sk! && o.state === 'ground'); }
  /** poisoned (cabbage) enemies are slower */
  slowF(e: Enemy) { return (e.pois > 0 ? 1 - (this.cfg.skills.cab.poisonSlow ?? 0) : 1) * (e.thorn > 0 ? 1 - this.cfg.skills.black.slow : 1); }
  /** thorns wrap around the animal and (one attempt) around its nearest neighbour within radius m */
  thornBind(e: Enemy) {
    const K = this.cfg.skills.black, fresh = e.thorn <= 0;
    const dur = K.duration * this.juiceF('black');
    e.thorn = dur; if (fresh) e.thornT = K.tick;
    if (!fresh) return;
    let nb: Enemy | null = null, bd = K.radius;
    for (const o of this.enemies) { if (o === e || o.dead || this.airborne(o)) continue; const d = hypot(o.x - e.x, o.z - e.z) - e.r - o.r; if (d < bd) { bd = d; nb = o; } }
    if (nb) { if (nb.thorn <= 0) nb.thornT = K.tick; nb.thorn = dur; this.emit({ k: 'thornLink', a: e.id, b: nb.id }); }
  }
  steer(e: Enemy, tx: number, tz: number, speed: number, dt: number, stop = 0, noSlow = false) {
    if (!noSlow) speed *= this.slowF(e);
    let vx = tx - e.x, vz = tz - e.z; const d = hypot(vx, vz); if (d < .001) return d;
    vx /= d; vz /= d;
    if (this.walls.length && e.type !== 'toad') [vx, vz] = this.wallAvoid(e, vx, vz, d); // 25.11.2026 walk round Steinkohle posts
    if (this.sacks.length && this.sackSolid(e)) [vx, vz] = this.sackAvoid(e, vx, vz, d); // 26.11.2026 ... and along Mehlsäcke
    if (!this.sb) [vx, vz] = chasmSteer(chasmLayout(this.cfg), e.x, e.z, vx, vz, e.r + .6, e.r, e.id % 2 ? 1 : -1); // 29.11.2026 slide along Schluchten
    e.face = Math.atan2(vx, vz);
    if (d > stop) { const s = Math.min(speed * dt, d - stop); e.x += vx * s; e.z += vz * s; e.walk += dt * speed * 4; }
    return d;
  }
  /** 25.11.2026 pack formation on the way in: lanes / ring keep their lateral offset, the snake (raccoons) swings left and right
   *  along the same curve; fades out over the last metres before the target */
  form(e: Enemy, tx: number, tz: number): [number, number] {
    const F = this.cfg.enemies[e.type].formation; if (!F || e.pk === undefined) return [tx, tz];
    const dx = tx - e.x, dz = tz - e.z, d = hypot(dx, dz); if (d < 2.5) return [tx, tz];
    const fade = clamp((d - 2.5) / 4, 0, 1), ux = dx / d, uz = dz / d;
    if (F.kind === 'snake') { // heading swings with the distance still to go: everyone in the line follows the same wiggle
      const sw = Math.sin(d * Math.PI * 2 / (F.wave || 6) + (e.sp ?? 0)) * (F.size ?? .7) * fade, c = Math.cos(sw), sn = Math.sin(sw);
      return [e.x + (ux * c - uz * sn) * 2, e.z + (uz * c + ux * sn) * 2];
    }
    const lat = (e.fx ?? 0) * fade; return [tx - uz * lat, tz + ux * lat];
  }
  targetPos(t: Target): { x: number; z: number } | null {
    if (!t) return null; if (t.kind === 'chest') return { x: 0, z: 0 }; if (t.kind === 'player') return t.p; if (t.kind === 'fruit') return t.fr; if (t.kind === 'field') return t.f; if (t.kind === 'wander') return t; return null;
  }
  /** 24.11.2026 Basti: Shift sprints (stamina for sprint.duration s, empty -> full in sprint.regen s, drained empty = locked until
   *  sprint.exhausted); the energy shield refills at shield.regen/s once shield.regenDelay s passed without a hit */
  private tickSprintShield(p: Player, dt: number, moving: boolean) {
    const H = this.cfg.player.shield;
    sprintStep(this.cfg, p, !!p.intent.sprint, moving, dt); // shared with the co-op guest's prediction (move.ts)
    if (H) { p.shT += dt; if (p.shT >= H.regenDelay) p.sh = Math.min(H.hp, p.sh + H.regen * dt); }
  }
  hurtPlayer(p: Player, dmg: number, color = 'h') {
    if (!p.alive || this.phase === 'over') return;
    dmg *= this.f(this.cfg.coop.enemyDamageExponent) * (this.cfg.player.damageTaken ?? 1);
    p.shT = 0; // the energy shield takes the hit first (24.11.2026)
    const soak = Math.min(p.sh, dmg); p.sh -= soak;
    p.hp -= dmg - soak; p.flash = .35; this.emit({ k: 'hurt', p: p.id });
    this.num(p.x, p.z, dmg, color);
    if (this.sb) { p.hp = this.cfg.player.hp; return; } // test room: hits show, nobody dies
    if (p.hp <= 0) {
      const P = this.cfg.player;
      p.hp = 0; p.alive = false; p.frz = 0; p.thorn = 0; p.vx = p.vz = 0; p.deaths++; p.respawnT = P.respawnBase + P.respawnPerDeath * (p.deaths - 1); p.poison = []; p.stun = 0; p.kb = null; p.swing = 0; p.rakeHit = false;
      this.burst(p.x, .8, p.z, 0xffd890, 40, 3, .2, 1);
      this.emit({ k: 'pdie', p: p.id }); this.sfx('player.die', p.x, p.z);
    }
  }
  tickPoison(obj: { poison: Poison[] }, dt: number, hurt: (d: number) => void) {
    const T = this.cfg.enemies.toad;
    for (let i = obj.poison.length - 1; i >= 0; i--) {
      const s = obj.poison[i]; if (!s) continue; s.t -= dt; // a lethal tick can clear the list (death)
      if (s.t <= 0) { s.t += T.poisonInterval!; s.ticks--; hurt(T.poisonDamage!); if (s.ticks <= 0 && obj.poison[i] === s) obj.poison.splice(i, 1); }
    }
  }
  /** test room with the settings open: enemies stand still, only damage over time keeps ticking */
  private frozenEnemy(e: Enemy, dt: number) {
    e.flash -= dt; e.lunge = 0; e.tongueT = 0;
    this.tickBurn(e, dt); if (e.dead) return;
    this.tickShock(e, dt); if (e.dead) return;
    this.tickEnemyPoison(e, dt);
  }
  updateEnemy(e: Enemy, dt: number) {
    const D = this.cfg.enemies[e.type], E = this.cfg.enemies;
    e.flash -= dt; e.lunge -= dt; e.tongueT -= dt;
    if (D.shield) { e.shieldT -= dt; if (e.shieldT <= 0) { e.shieldT = D.shieldRegen!; if (e.shield < e.shieldMax) { e.shield = e.shieldMax; this.sfx('sheep.shield', e.x, e.z); this.burst(e.x, .45, e.z, 0x6fd0ff, 10, 1.2, .15, .4); } } }
    // bleeding (Preiselbeere): ticks every bleedTick s, but only hurts while the animal moves (not frozen / stunned / standing)
    const CR = this.cfg.skills.cran, bt = CR.bleedTick ?? 1;
    if (e.bleed > 0) {
      e.bleed -= dt; e.bleedT -= dt;
      if (e.bleedT <= 0) {
        e.bleedT += bt; const moved = hypot(e.x - e.bx, e.z - e.bz) > .04 && e.frz <= 0 && e.stun <= 0; e.bx = e.x; e.bz = e.z;
        if (moved) { this.snd('bleed'); this.emit({ k: 'bleed', x: r2(e.x), z: r2(e.z) }); this.hurtEnemy(e, CR.bleedDps * bt, { color: 'b', src: 'cran' }); if (e.dead) return; }
      }
    } else { e.bleedT = bt; e.bx = e.x; e.bz = e.z; }
    // Dornenfessel (Brombeere): physical damage in ticks, 20 % slower (slowF)
    if (e.thorn > 0) {
      const K = this.cfg.skills.black; e.thorn -= dt; e.thornT -= dt;
      if (e.thornT <= 0) { e.thornT += K.tick; this.hurtEnemy(e, K.dps * K.tick, { color: 't', src: 'black', phys: true, silent: true }); if (e.dead) return; }
    }
    this.tickBurn(e, dt); if (e.dead) return;
    this.tickShock(e, dt); if (e.dead) return;
    this.tickEnemyPoison(e, dt); if (e.dead) return;
    if (e.kbLeft > 0) { const s = Math.min(e.kbLeft, 9 * dt); e.x += e.kbx * s; e.z += e.kbz * s; e.kbLeft -= s; } // rake knockback
    if (e.leave > 0) { // wave over: turn round, walk back to the forest and vanish (no more attacks)
      e.leave -= dt; e.lunge = 0; e.tongueT = 0;
      if (e.leave <= 0 || hypot(e.x, e.z) > this.cfg.arena.radius + 3) { this.removeEnemy(e); return; }
      const sf = e.stun > 0 ? this.stunF(e) : 1; e.stun = Math.max(0, e.stun - dt);
      const a = Math.atan2(e.z, e.x); this.steer(e, Math.cos(a) * 40, Math.sin(a) * 40, e.speed * (this.cfg.waves.leaveSpeed ?? 1.3) * this.slowF(e), dt * sf);
      if (e.type === 'toad') e.hop += dt * sf / (this.cfg.enemies.toad.hopPeriod || .5);
      return;
    }
    if (e.frz > 0) { e.frz -= dt; return; } // frozen: does nothing at all
    if (e.stun > 0) { // stunned: everything it does runs slower, ramping up from 0 to normal
      const sf = this.stunF(e); e.stun = Math.max(0, e.stun - dt); dt *= sf; if (dt <= 0) return;
    }
    if (e.tame) { // 29.11.2026 tutorial training animal: strolls about, harmless
      const T = e.tame; if (hypot(T.tx - e.x, T.tz - e.z) < .3) { const a = rand(0, 7), r = rand(.5, 2.5); [T.tx, T.tz] = this.clampArena(T.hx + Math.cos(a) * r, T.hz + Math.sin(a) * r); }
      this.steer(e, T.tx, T.tz, e.speed * .45, dt); return;
    }
    if (e.wAtk && this.wallAttack(e, dt)) return; // 25.11.2026 hacking at a Steinkohle post in its way
    if (e.sAtk && this.sackAttack(e, dt)) return; // 26.11.2026 gnawing at Mehlsäcke in its way
    if (this.baits.length && !e.fleeing && (!e.boss || this.cfg.skills.pan.boss) && e.state !== 'climb' && (e.type !== 'sheep' || e.state === 'approach') && this.lure(e, dt)) return;
    e.bait = 0;
    if (e.boss) return this.bossAI(e, dt);
    if (e.type === 'squirrel') return this.squirrelAI(e, dt);
    e.think -= dt;
    const t0 = e.target;
    if (e.think <= 0 || !t0 || (t0.kind === 'fruit' && t0.fr.state !== 'ground') || (t0.kind === 'field' && (!t0.f.alive || t0.f.hp <= 0)) || (t0.kind === 'player' && (!t0.p.alive || !this.players.includes(t0.p)))) {
      if (e.type !== 'sheep') e.target = this.chooseTarget(e); // sheep pick their own (line of sight, sheepAI)
      e.think = .3;
    }
    if (e.type === 'sheep') return this.sheepAI(e, dt);
    const t = e.target; if (!t) return;
    if (t.kind === 'flee') {
      const a = Math.atan2(e.z, e.x); this.steer(e, Math.cos(a) * 40, Math.sin(a) * 40, D.aggroSpeed ?? (e.type === 'raccoon' && e.carry.length >= e.cmax ? this.cfg.chest!.fleeSpeed : D.fleeSpeed!), dt); // 25.11.2026 raccoons run off as fast as a player
      if (e.carry.length) { e.laughT -= dt; if (e.laughT <= 0) { e.laughT = rand(2.5, 4); this.sfx(e.type + '.laugh', e.x, e.z); } } // cackling away with the loot
      if (hypot(e.x, e.z) > this.cfg.arena.radius + 3) {
        for (const fr of e.carry) { const i = this.fruits.indexOf(fr); if (i >= 0) this.fruits.splice(i, 1); }
        e.carry = []; this.removeEnemy(e);
      }
      return;
    }
    if (t.kind === 'player' && e.type === 'raccoon' && !e.pHit) e.pChase = (e.pChase ?? 0) + dt; // gives up after chest.attackFirst s
    const tp = this.targetPos(t)!;
    const FR = hexR(this.cfg) * .7; // enemies walk onto the field to attack it
    const reach = t.kind === 'field' ? FR : t.kind === 'player' ? e.r + .5 : e.r * .6;
    if (e.type === 'toad') {
      const A = this.toadAir, rng = t.kind === 'field' ? FR + .55 : t.kind === 'player' ? D.tongueRange! : .3;
      const d = dist(e, tp), crawl = e.thorn > 0 && D.thornCrawl !== undefined; // 25.11.2026 tied up in thorns: can't hop, waddles slowly
      if (crawl) { if (e.hop % 1 < A) e.hop = Math.floor(e.hop) + A; } else e.hop += dt / D.hopPeriod!;
      const air = !crawl && (e.hop % 1) < A, [gx, gz] = t.kind === 'player' ? [tp.x, tp.z] : this.form(e, tp.x, tp.z);
      if (crawl && d > rng * .8) this.steer(e, gx, gz, e.speed * D.thornCrawl!, dt, rng * .8, true);
      if (air) { if (d > rng * .8) this.steer(e, gx, gz, e.speed / A, dt, rng * .8); else e.face = Math.atan2(tp.x - e.x, tp.z - e.z); }
      else {
        e.tongueCd -= dt;
        if (d < rng && e.tongueCd <= 0 && (t.kind === 'player' || t.kind === 'field')) {
          // the tongue lashes out visibly onto the target (for a field: onto the plant in its middle)
          e.face = Math.atan2(tp.x - e.x, tp.z - e.z);
          e.tongueCd = D.tongueCooldown!; e.tongueT = .35; e.tongueLen = Math.max(.3, d - (t.kind === 'player' ? .15 : .3)); this.sfx(t.kind === 'player' ? 'toad.attack' : 'toad.fieldAttack', e.x, e.z);
          const L = e.tongueLen, hx = e.x + Math.sin(e.face) * L, hz = e.z + Math.cos(e.face) * L;
          this.emit({ k: 'lick', x: r2(hx), z: r2(hz), d: .14 }); // splat when the tip hits (view, slightly delayed)
          const ps = { t: D.poisonInterval!, ticks: D.poisonTicks! };
          for (let k = 0; k < Math.round(e.dmgMul); k++) { if (t.kind === 'player') t.p.poison.push({ ...ps }); else t.f.poison.push({ ...ps }); }
          if (t.kind === 'field') t.f.shake = Math.max(t.f.shake, .25);
        }
      }
      return;
    }
    if (D.puffEvery) this.puffTick(e, dt);
    if (t.kind === 'wander') { this.steer(e, tp.x, tp.z, D.wanderSpeed || e.speed * .7, dt); return; }
    if (t.kind === 'chest') { // thief: walks to its place on the circle, then takes one item every stealInterval s
      const C = this.cfg.chest!, [sx, sz] = this.thiefPos(e.cs), [gx, gz] = this.form(e, sx, sz), d = this.steer(e, gx, gz, e.speed, dt, 0);
      if (d < .15) {
        e.face = Math.atan2(-e.x, -e.z); e.stealT -= dt;
        if (e.stealT <= 0) { if (this.chestAtk) { e.stealT = this.cfg.enemies.meleeInterval; this.hurtChest(e, this.cfg.enemies.meleeDamage * e.dmgMul); } else { e.stealT = C.stealInterval; this.stealFromChest(e); } }
      } else e.stealT = C.stealInterval * .5;
      return;
    }
    // 25.11.2026 raccoon with a player in aggro range: as fast as the player
    let sp = t.kind === 'player' && D.aggroSpeed && dist(e, tp) < (D.aggroRadius ?? E.aggroRadius) ? D.aggroSpeed : e.speed;
    if (D.surge && e.sg !== undefined) { e.sg += dt / D.surge.period; sp *= surgeF(e.sg % 1, D.surge.rest); } // 29.11.2026 Stelzstumpf: in surges
    const [gx, gz] = t.kind === 'player' ? [tp.x, tp.z] : this.form(e, tp.x, tp.z);
    const d0 = this.steer(e, gx, gz, sp, dt, t.kind === 'fruit' ? 0 : reach * .9), d = gx === tp.x && gz === tp.z ? d0 : dist(e, tp);
    if (t.kind === 'fruit' && d < .35 + e.r) {
      const fr = t.fr; e.target = null;
      if (D.eats && D.eats.includes(fr.type)) { // eaten on the spot: gone for good
        fr.state = 'carried'; const i = this.fruits.indexOf(fr); if (i >= 0) this.fruits.splice(i, 1);
        this.sfx(e.type + '.steal', e.x, e.z); this.burst(fr.x, .2, fr.z, FRUIT_BURST[fr.type] ?? 0xe8c060, 6, 1.2, .08, .3); e.lunge = .15;
      } else {
        fr.state = 'carried'; e.carry.push(fr); this.sfx(e.type + '.steal', e.x, e.z);
        if (e.carry.length >= (D.carryMax || 5)) { e.fleeing = true; e.laughT = rand(.3, .8); this.sfx(e.type + '.flee', e.x, e.z); }
      }
    } else if (t.kind !== 'fruit' && d <= reach && !D.puffEvery) { // hedgehogs only hurt by puffing up
      e.atkT -= dt;
      if (e.atkT <= 0 && D.slamRadius) { e.atkT = D.meleeInterval ?? E.meleeInterval; e.lunge = .2; this.stumpSlam(e, t); }
      else if (e.atkT <= 0) { e.atkT = E.meleeInterval; e.lunge = .2; if (t.kind === 'player') { this.sfx(e.type + '.attack', e.x, e.z); this.hurtPlayer(t.p, E.meleeDamage * e.dmgMul); if (e.type === 'raccoon' && !e.pHit) { e.pHit = true; e.think = 0; } } else if (t.kind === 'field') { this.sfx(e.type + '.fieldAttack', e.x, e.z); this.hurtField(t.f, E.meleeDamage * e.dmgMul); } }
    } else e.atkT = Math.min(e.atkT, .5);
  }
  /** 29.11.2026 Stelzstumpf: the trunk slams down in front of it; hurts every player within slamRadius m of the impact (+ a short stun)
   *  and the field it is breaking */
  stumpSlam(e: Enemy, t: NonNullable<Target>) {
    const D = this.cfg.enemies[e.type], E = this.cfg.enemies, dmg = (D.meleeDamage ?? E.meleeDamage) * e.dmgMul;
    const hx = e.x + Math.sin(e.face) * e.r, hz = e.z + Math.cos(e.face) * e.r;
    this.sfx(e.type + (t.kind === 'field' ? '.fieldAttack' : '.attack'), e.x, e.z);
    this.emit({ k: 'stomp', x: r2(hx), z: r2(hz), r: D.slamRadius });
    for (const p of this.players) if (p.alive && hypot(p.x - hx, p.z - hz) < D.slamRadius! + .25) { this.hurtPlayer(p, dmg); if (p.alive && D.slamStun) this.stunPlayer(p, D.slamStun); }
    if (t && t.kind === 'field') { this.hurtField(t.f, (D.fieldDamage ?? D.meleeDamage ?? E.meleeDamage) * e.dmgMul); t.f.shake = Math.max(t.f.shake, .35); }
  }
  /** hedgehog: puffs up with a jerk every puffEvery s, spines hurt players around it (and the field it stands on) */
  puffTick(e: Enemy, dt: number) {
    const D = this.cfg.enemies[e.type], P = D.puffEvery!;
    e.puff += dt; if (e.puff < P) return;
    e.puff -= P;
    const reach = e.r * (1 + D.puffScale!) + D.puffRadius!;
    for (const p of this.players) if (p.alive && dist(e, p) < reach + .25) this.hurtPlayer(p, D.puffDamage! * e.dmgMul);
    const f = this.fieldAt(slotAt(this.cfg, this.slots, e.x, e.z)); if (f && f.alive) this.hurtField(f, D.puffDamage! * e.dmgMul);
    this.sfx(e.type + '.attack', e.x, e.z);
  }
  sheepAI(e: Enemy, dt: number) {
    const D = this.cfg.enemies.sheep; e.st -= dt;
    if (e.state === 'approach') {
      // 25.11.2026 Basti: sheep only see what is in front of them (sightRange m, +-sightCone deg), then they ram it.
      // Otherwise they graze vegetable fields (no berry bushes, they steal nothing).
      const seen = this.sheepSees(e), t0 = e.target;
      if (seen) e.target = { kind: 'player', p: seen };
      else if (t0?.kind === 'player' && (!t0.p.alive || dist(e, t0.p) > (D.sightRange ?? 9) * 1.3)) e.target = null;
      if (!e.target || (e.target.kind === 'field' && (!e.target.f.alive || e.target.f.hp <= 0)) || (e.target.kind === 'wander' && hypot(e.target.x - e.x, e.target.z - e.z) < .5)) e.target = this.sheepGraze(e);
      const t = e.target, tp = this.targetPos(t); if (!t || !tp) return;
      if (t.kind === 'field') { // grazing: walks onto the field and eats it bit by bit
        const FR = hexR(this.cfg) * .55, [gx, gz] = this.form(e, tp.x, tp.z), d = this.steer(e, gx, gz, e.speed, dt, FR * .6);
        if (dist(e, tp) <= FR) { e.atkT -= dt; if (e.atkT <= 0) { e.atkT = this.cfg.enemies.meleeInterval; e.lunge = .2; this.sfx('sheep.fieldAttack', e.x, e.z); this.hurtField(t.f, (D.grazeDamage ?? this.cfg.enemies.meleeDamage) * e.dmgMul); t.f.shake = Math.max(t.f.shake, .2); } }
        else e.atkT = Math.min(e.atkT, .5);
        void d; return;
      }
      if (t.kind === 'wander') { this.steer(e, tp.x, tp.z, D.wanderSpeed || e.speed * .7, dt); return; }
      const d = this.steer(e, tp.x, tp.z, e.speed, dt, 1);
      if (d < D.chargeRange!) { // aim once: the charge direction is fixed now and not followed any more
        const dx = tp.x - e.x, dz = tp.z - e.z, l = hypot(dx, dz) || 1; e.cdx = dx / l; e.cdz = dz / l; e.face = Math.atan2(e.cdx, e.cdz);
        e.state = 'windup'; e.st = D.windup!; this.sfx('sheep.charge', e.x, e.z);
      }
    } else if (e.state === 'windup') {
      if (e.st <= 0) { e.state = 'charge'; e.st = D.chargeTime!; e.hitThisCharge = false; }
    } else if (e.state === 'charge') {
      const s = D.chargeSpeed! * dt * this.slowF(e); e.x += e.cdx * s; e.z += e.cdz * s; e.walk += dt * 30;
      if (Math.random() < .6) this.emit({ k: 'dust', x: r2(e.x), z: r2(e.z) });
      if (!e.hitThisCharge) for (const p of this.players) if (p.alive && dist(e, p) < e.r + .4) {
        e.hitThisCharge = true; this.sfx('sheep.ram', e.x, e.z); this.hurtPlayer(p, D.ramDamage! * e.dmgMul); if (p.alive) this.stunPlayer(p, D.ramStun!); this.emit({ k: 'poof', x: r2(p.x), z: r2(p.z) });
        e.state = 'rest'; e.st = D.rest!; break;
      }
      if (e.st <= 0 && e.state === 'charge') { e.state = 'rest'; e.st = D.rest!; }
    } else if (e.state === 'rest') {
      if (e.st <= 0) { e.state = 'approach'; e.target = null; }
    }
  }

  /** 25.11.2026 sheep line of sight: nearest living player within sightRange m and +-sightCone deg of where it looks */
  sheepSees(e: Enemy): Player | null {
    const D = this.cfg.enemies.sheep, R = this.sb ? 1e9 : D.sightRange ?? 9, cone = (D.sightCone ?? 60) * Math.PI / 180;
    let best: Player | null = null, bd = R;
    for (const p of this.players) {
      if (!p.alive) continue; const dx = p.x - e.x, dz = p.z - e.z, d = hypot(dx, dz); if (d >= bd) continue;
      let da = Math.abs(Math.atan2(dx, dz) - e.face); if (da > Math.PI) da = Math.PI * 2 - da;
      if (da <= cone || d < e.r + .8) { best = p; bd = d; } // bumping into it counts as seeing it
    }
    return best;
  }
  /** 25.11.2026 sheep: nearest vegetable field it eats (prefersFields), else it strolls around the garden */
  sheepGraze(e: Enemy): Target {
    const D = this.cfg.enemies.sheep; let best: Field | null = null, bd = 1e9;
    for (const f of this.fields) if (f.alive && f.hp > 0 && !this.isForest(f) && (!D.prefersFields || D.prefersFields.includes(f.type))) { const d = dist(e, f); if (d < bd) { bd = d; best = f; } }
    if (best) return { kind: 'field', f: best };
    const a = rand(0, Math.PI * 2), r = rand(2, 8), [x, z] = this.clampArena(Math.cos(a) * r, Math.sin(a) * r);
    return { kind: 'wander', x, z };
  }

  // ---------- raccoon boss ----------
  // Cycle: collect blueberries (5 s) -> charge (2 s) -> special attack (trail, carousel, rain in turn).
  // More collected berries = more bombs (+3 % each). Bombs land, glow as a circle, then explode.
  /** 29.11.2026 (Basti) boss n (0, 1, ...) = the n-th Pilzwesen in spawn order (enemies.boss.order), its pattern enemies.boss.kinds */
  spawnBoss(n = 0) {
    const B = this.cfg.enemies.boss, a = rand(0, Math.PI * 2), O = B.order ?? ['raccoon'], role = O[Math.min(n, O.length - 1)] as EnemyType, kind = (B.kinds ?? [])[Math.min(n, (B.kinds ?? ['berry']).length - 1)] ?? 'berry';
    const F = kind === 'frost' ? B.frost : kind === 'earth' ? B.earth : undefined;
    this.spawnEnemy(role, a);
    const e = this.enemies[this.enemies.length - 1]; e.elite = false;
    const firstBoss = this.bossEvery(), G = this.waveScale(), hp = this.cfg.enemies.raccoon.hp * (F?.hpEnemies ?? B.hpEnemies) * G.hp * (1 + (B.hpGrowthPerWave ?? 0) * Math.max(0, this.wave - firstBoss)) * this.f(this.cfg.coop.enemyHpExponent);
    e.hp = e.maxHp = hp; e.r = this.cfg.enemies[role].radius * (F?.scale ?? B.scale); e.speed = F?.speed ?? B.speed; e.dmgMul = (F?.meleeDamage ?? B.meleeDamage) / this.cfg.enemies.meleeDamage * G.damage;
    e.target = null; e.fleeing = false; e.cs = -1;
    e.boss = F ? { st: 'walk', t: F.walkTime, berries: 0, atk: 0, spawned: 0, next: 0, hx: 0, hz: 0, hdx: 0, hdz: 1, ph: 0, kind: kind as 'frost' | 'earth' }
      : { st: 'collect', t: B.collectTime, berries: 0, atk: 0, spawned: 0, next: 0, hx: 0, hz: 0, hdx: 0, hdz: 1, ph: 0, kind: 'berry' };
    this.emit({ k: 'boss', id: e.id }); this.sfx(kind === 'frost' ? 'boss.frostRoar' : kind === 'earth' ? 'boss.earthRoar' : 'raccoon.laugh', e.x, e.z);
  }

  // ---------- 29.11.2026 (Basti) frost boss: the first Pilzwesen (Umärmling) big and ice blue ----------
  // walk (normal melee like every Pilzwesen) -> spin (ice arrows every 30 deg, 2 turns) / hail (ice clumps round the player) /
  // ice (the whole ground freezes: charge, then ram) in turn. Attacks never hurt fields or buildings, but walls.
  /** frozen ground: on while the boss runs its ice attack; ice = visual 0..1 (fades in / out) */
  iceOn = false; ice = 0;
  frostArrows: FrostArrow[] = [];
  /** damage that is a share of the players' start life (player.hp), not scaled by player.damageTaken */
  private pctDmg(pct: number) { return pct * this.cfg.player.hp * this.waveScale().damage ** (this.cfg.enemies.boss.frost?.waveScale ?? 0) / (this.cfg.player.damageTaken ?? 1); }
  freezePlayer(p: Player, s: number) { if (!p.alive || s <= 0) return; p.frz = Math.max(p.frz ?? 0, s); p.frzMax = p.frz; p.vx = p.vz = 0; this.emit({ k: 'pfreeze', p: p.id }); this.sfx('boss.freeze', p.x, p.z); }
  /** boss attacks break walls (Steinkohle posts, Mehlsäcke) within r m of (x, z), never fields or buildings */
  private bossWalls(x: number, z: number, r: number, dmg: number) {
    let n = 0;
    for (const w of [...this.walls]) if (hypot(w.x - x, w.z - z) < r + .25) { this.hurtWall(w, dmg); n++; }
    for (const k of [...this.sacks]) if (hypot(k.mx - x, k.mz - z) < r + .5) { this.hurtSack(k, dmg); n++; }
    return n;
  }
  /** nobody alive: walk to the chest and hit it (melee) until a player is back; true = it did that this tick */
  private bossAtChest(e: Enemy, dt: number, k: number) {
    if (!this.chestAtk) return false;
    const R = (this.cfg.chest?.radius ?? 1.25) * .5 + e.r;
    if (hypot(e.x, e.z) > R + .1) this.steer(e, 0, 0, e.speed, dt, R);
    else { e.face = Math.atan2(-e.x, -e.z); e.atkT -= dt * k; if (e.atkT <= 0) { e.atkT = this.cfg.enemies.meleeInterval; this.hurtChest(e, this.cfg.enemies.meleeDamage * e.dmgMul); } }
    return true;
  }
  private frostAI(e: Enemy, dt: number) {
    const B = this.cfg.enemies.boss, F = B.frost!, S = e.boss!;
    const nPh = Math.max(1, B.phases ?? 1), ph = Math.min(nPh - 1, Math.floor((1 - e.hp / e.maxHp) * nPh + 1e-6));
    if (ph > S.ph) { S.ph = ph; this.sfx('boss.frostRoar', e.x, e.z); this.emit({ k: 'poof', x: r2(e.x), z: r2(e.z) }); }
    const sp = Math.pow(1 + (B.phaseSpeedup ?? 0), S.ph), tdt = dt * sp; // later stages: everything a little faster
    S.t -= tdt;
    const target = this.players.filter(p => p.alive).sort((a, b) => dist(a, e) - dist(b, e))[0];
    const face = (x: number, z: number) => { e.face = Math.atan2(x - e.x, z - e.z); };
    const melee = () => { if (target && dist(e, target) < e.r + .6) { e.atkT -= tdt; if (e.atkT <= 0) { e.atkT = this.cfg.enemies.meleeInterval; e.lunge = .2; this.hurtPlayer(target, this.cfg.enemies.meleeDamage * e.dmgMul); } } };
    switch (S.st) {
      case 'walk': {
        this.iceOn = false;
        if (!target) { this.bossAtChest(e, dt, sp); S.t = Math.max(S.t, .5); return; } // (29.11.2026 Basti) nobody alive: the chest, no attacks
        this.steer(e, target.x, target.z, e.speed, dt, e.r + .6); melee();
        if (S.t <= 0) {
          if (S.atk === 2) { S.st = 'icec'; S.t = F.ice.charge; this.iceOn = true; this.emit({ k: 'iceOn', x: r2(e.x), z: r2(e.z) }); this.sfx('boss.iceOn', e.x, e.z); }
          else { S.st = 'wind'; S.t = F.windup; this.sfx('boss.frostCharge', e.x, e.z); }
        }
        return;
      }
      case 'wind': { // short warning: rises up, glows
        if (target) face(target.x, target.z);
        if (S.t > 0) return;
        if (S.atk === 0) { S.st = 'spin'; S.turn = 0; S.a0 = e.face; S.spawned = 0; }
        else { S.st = 'hail'; S.spawned = 0; S.next = 0; }
        S.t = 60; return;
      }
      case 'spin': { // turns on the spot, an ice arrow every step deg (2 turns of turnTime s)
        const P = F.spin, w = Math.PI * 2 / P.turnTime, step = P.step * Math.PI / 180, total = Math.round(P.turns * 360 / P.step);
        S.turn! += w * tdt; e.face = S.a0! + S.turn!;
        while (S.spawned < total && S.spawned * step <= S.turn! + 1e-6) {
          const a = S.a0! + S.spawned * step, dx = Math.sin(a), dz = Math.cos(a);
          this.frostArrows.push({ id: this.nid++, x: e.x + dx * e.r, z: e.z + dz * e.r, dx, dz, left: P.range, r: P.radius, dmg: this.pctDmg(F.dmgPct), frz: F.freeze });
          S.spawned++; if (S.spawned % 3 === 1) this.sfx('boss.arrow', e.x, e.z);
        }
        if (S.turn! >= P.turns * Math.PI * 2) this.frostNext(S);
        return;
      }
      case 'hail': { // ice clumps out of the cap: count at random spots within area m of the player, shadow first
        const H = F.hail; if (target) face(target.x, target.z);
        S.next -= tdt;
        if (S.next <= 0 && S.spawned < H.volleys) {
          S.next = H.every; S.spawned++; e.lunge = .25;
          for (const p of this.players.filter(q => q.alive)) {
            const n = Math.round(rand(H.count[0], H.count[1] + .999) - .499);
            for (let i = 0; i < n; i++) {
              const a = rand(0, Math.PI * 2), r = i === 0 ? rand(0, .5) : Math.sqrt(Math.random()) * H.area; // one always right at the player
              const [x, z] = this.clampArena(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
              this.berryBombs.push({ id: this.nid++, fx: e.x, fz: e.z, x, z, flight: 0, t: -rand(0, .12), fuse: H.shadow, rain: true, dmg: this.pctDmg(F.dmgPct), r: H.radius, frost: true });
            }
          }
          this.sfx('boss.hail', e.x, e.z);
        }
        if (S.spawned >= H.volleys && S.next <= 0) this.frostNext(S);
        return;
      }
      case 'icec': { // the ground is frozen; it gathers itself for the ram (the players slide around)
        this.iceOn = true; if (target) face(target.x, target.z);
        if (S.t > 0) return;
        const d = target ? hypot(target.x - e.x, target.z - e.z) || 1 : 1;
        S.hdx = target ? (target.x - e.x) / d : Math.sin(e.face); S.hdz = target ? (target.z - e.z) / d : Math.cos(e.face);
        S.st = 'ram'; S.t = F.ice.ramTime; S.hit = []; this.sfx('boss.ram', e.x, e.z); this.emit({ k: 'ram', e: e.id });
        return;
      }
      case 'ram': {
        this.iceOn = true; const I = F.ice;
        const ox = e.x, oz = e.z; [e.x, e.z] = this.clampArena(e.x + S.hdx * I.ramSpeed * dt, e.z + S.hdz * I.ramSpeed * dt); e.walk += dt * I.ramSpeed * 3; e.face = Math.atan2(S.hdx, S.hdz);
        for (const p of this.players) if (p.alive && !S.hit!.includes(p.id) && hypot(p.x - e.x, p.z - e.z) < e.r + .45) {
          S.hit!.push(p.id); this.hurtPlayer(p, this.pctDmg(I.dmgPct)); if (!p.alive) continue;
          const sx = p.x - e.x, sz = p.z - e.z, l = hypot(sx, sz) || 1, kx = S.hdx * .7 + sx / l * .5, kz = S.hdz * .7 + sz / l * .5, kl = hypot(kx, kz) || 1; // flies back, a bit to the side it was hit on
          p.kb = { dx: kx / kl, dz: kz / kl, left: I.knockback }; p.vx = p.vz = 0; p.stun = p.stunMax = I.stun ?? .4; this.emit({ k: 'ramHit', p: p.id, x: r2(p.x), z: r2(p.z) });
        }
        this.bossWalls(e.x, e.z, e.r, I.wallDamage ?? F.wallDamage);
        if (S.t <= 0 || (hypot(e.x - ox, e.z - oz) < I.ramSpeed * dt * .3)) { S.st = 'thaw'; S.t = I.after; this.emit({ k: 'dust', x: r2(e.x), z: r2(e.z) }); }
        return;
      }
      case 'thaw': { // stands a moment, then the ice melts
        this.iceOn = S.t > 0; if (S.t > 0) return;
        this.iceOn = false; this.emit({ k: 'iceOff' }); this.frostNext(S); return;
      }
      default: S.st = 'walk'; S.t = F.walkTime;
    }
  }
  private frostNext(S: BossState) { S.st = 'walk'; S.t = this.cfg.enemies.boss.frost!.walkTime; S.atk = (S.atk + 1) % 3; }
  private updateFrostArrows(dt: number) {
    for (let i = this.frostArrows.length - 1; i >= 0; i--) {
      const a = this.frostArrows[i], sp = this.cfg.enemies.boss.frost?.spin.speed ?? 9, st = sp * dt;
      a.x += a.dx * st; a.z += a.dz * st; a.left -= st;
      let gone = a.left <= 0 || hypot(a.x, a.z) > this.cfg.arena.radius + 1;
      if (!gone) for (const p of this.players) if (p.alive && hypot(p.x - a.x, p.z - a.z) < a.r + PLAYER_R) {
        this.hurtPlayer(p, a.dmg); this.freezePlayer(p, a.frz); gone = true; this.emit({ k: 'frostHit', x: r2(a.x), z: r2(a.z) }); break;
      }
      if (!gone && this.bossWalls(a.x, a.z, a.r, this.cfg.enemies.boss.frost?.wallDamage ?? 20)) { gone = true; this.emit({ k: 'frostHit', x: r2(a.x), z: r2(a.z) }); }
      if (gone) this.frostArrows.splice(i, 1);
    }
  }
  /** frozen ground: everything but the boss and the players stops (animals frozen, fields and auto harvest paused) */
  private tickIce(dt: number) {
    if (this.iceOn && !this.enemies.some(e => !e.dead && e.boss?.kind === 'frost')) { this.iceOn = false; this.emit({ k: 'iceOff' }); }
    const I = this.cfg.enemies.boss.frost?.ice;
    this.ice = this.iceOn ? Math.min(1, this.ice + dt / Math.max(.05, I?.fadeIn ?? .4)) : Math.max(0, this.ice - dt / Math.max(.05, I?.fadeOut ?? .8));
    if (this.iceOn) for (const e of this.enemies) if (!e.dead && !e.boss) e.frz = Math.max(e.frz, .15);
  }

  // ---------- 29.11.2026 (Basti) earth boss "Erdpilz": the Stelzstumpf big in brown / ochre ----------
  // walk (normal melee) -> rift (the ground tears open towards the player, then spiky fungus tentacles lash out to both sides) /
  // summon (minions climb out of the ground left and right of the player) / roll (tips over, rolls across the whole garden as a log) in turn.
  earthRifts: EarthRift[] = [];
  /** 29.11.2026 thorns on a player (earth boss tentacles): s left, slows the player (boss.earth.rift.thornSlow) */
  thornPlayer(p: Player, s: number) { if (!p.alive || s <= 0) return; p.thorn = Math.max(p.thorn ?? 0, s); this.emit({ k: 'pthorn', p: p.id }); }
  private earthAI(e: Enemy, dt: number) {
    const B = this.cfg.enemies.boss, F = B.earth!, S = e.boss!;
    const nPh = Math.max(1, B.phases ?? 1), ph = Math.min(nPh - 1, Math.floor((1 - e.hp / e.maxHp) * nPh + 1e-6));
    if (ph > S.ph) { S.ph = ph; this.sfx('boss.earthRoar', e.x, e.z); this.emit({ k: 'poof', x: r2(e.x), z: r2(e.z) }); }
    const sp = Math.pow(1 + (B.phaseSpeedup ?? 0), S.ph), tdt = dt * sp;
    S.t -= tdt;
    const target = this.players.filter(p => p.alive).sort((a, b) => dist(a, e) - dist(b, e))[0];
    const face = (x: number, z: number) => { e.face = Math.atan2(x - e.x, z - e.z); };
    const aim = () => { const d = target ? hypot(target.x - e.x, target.z - e.z) || 1 : 1; S.hdx = target ? (target.x - e.x) / d : Math.sin(e.face); S.hdz = target ? (target.z - e.z) / d : Math.cos(e.face); };
    switch (S.st) {
      case 'walk': {
        if (!target) { this.bossAtChest(e, dt, sp); S.t = Math.max(S.t, .5); return; } // nobody alive: the chest, no attacks
        this.steer(e, target.x, target.z, e.speed, dt, e.r + .6);
        if (dist(e, target) < e.r + .6) { e.atkT -= tdt; if (e.atkT <= 0) { e.atkT = this.cfg.enemies.meleeInterval; e.lunge = .2; this.hurtPlayer(target, this.cfg.enemies.meleeDamage * e.dmgMul); } }
        if (S.t <= 0) { S.st = 'wind'; S.t = S.atk === 2 ? F.roll.tip : F.windup; this.sfx('boss.earthCharge', e.x, e.z); }
        return;
      }
      case 'wind': {
        if (target) face(target.x, target.z);
        if (S.t > 0) return;
        if (S.atk === 0) { // tear the ground open towards the player
          aim(); const R = F.rift, len = Math.min(R.length, this.rayToEdge(e.x, e.z, S.hdx, S.hdz));
          this.earthRifts.push({ id: this.nid++, x0: e.x + S.hdx * e.r * .6, z0: e.z + S.hdz * e.r * .6, dx: S.hdx, dz: S.hdz, head: 0, len, t: -1, hit: [], struck: false });
          this.sfx('boss.rift', e.x, e.z); S.st = 'rift'; S.t = len / R.speed + R.tentacleDelay + R.tentacleTime; e.lunge = .3; return;
        }
        if (S.atk === 1) { // minions climb out of the ground left and right of the player
          const M = F.summon, cap = this.cfg.enemies.maxAlive * this.f(this.cfg.coop.enemyCountExponent);
          if (target) for (let i = 0; i < M.spots; i++) {
            const side = i % 2 ? 1 : -1, sideA = Math.atan2(S.hdx ?? 0, S.hdz ?? 1); aim();
            const base = Math.atan2(target.x - e.x, target.z - e.z) + side * Math.PI / 2 + rand(-M.spread, M.spread) * Math.PI / 180, r = M.distance * rand(.8, 1.2); void sideA;
            const [cx, cz] = this.clampArena(target.x + Math.sin(base) * r, target.z + Math.cos(base) * r);
            this.emit({ k: 'dirt', x: r2(cx), z: r2(cz) });
            for (let j = 0; j < M.each; j++) {
              if (this.enemies.filter(q => !q.dead).length >= cap) break;
              const type = (M.types ?? ['raccoon'])[Math.floor(Math.random() * (M.types ?? ['raccoon']).length)] as EnemyType, n = this.enemies.length;
              this.spawnEnemy(type, 0); const m = this.enemies[n]; if (!m) continue;
              const a = rand(0, Math.PI * 2), q = .35 + j * .25; let mx = cx + Math.cos(a) * q, mz = cz + Math.sin(a) * q; [mx, mz] = this.clampArena(mx, mz);
              m.x = mx; m.z = mz; m.face = Math.atan2(target.x - mx, target.z - mz); m.minion = true;
              const E = this.cfg.chasms?.emerge; if (E) { m.rise = E.rise * rand(.85, 1.15); m.rs = [mx, mz, mx, mz]; }
            }
          }
          this.sfx('boss.summon', e.x, e.z); S.st = 'summon'; S.t = F.summon.after; return;
        }
        // tips over and rolls as a log across the whole garden
        S.rolls = F.roll.count; this.earthRoll(e, target); return;
      }
      case 'rift': case 'summon': { if (target) face(target.x, target.z); if (S.t <= 0) this.earthNext(S); return; }
      case 'roll': {
        const R = F.roll, ox = e.x, oz = e.z;
        [e.x, e.z] = this.clampArena(e.x + S.hdx * R.speed * dt, e.z + S.hdz * R.speed * dt); e.walk += dt * R.speed * 3; e.face = Math.atan2(S.hdx, S.hdz);
        const half = R.length * .5;
        for (const p of this.players) if (p.alive && !S.hit!.includes(p.id)) {
          const rx = p.x - e.x, rz = p.z - e.z, along = rx * S.hdx + rz * S.hdz, side = rx * -S.hdz + rz * S.hdx;
          if (Math.abs(along) < e.r * .7 + PLAYER_R && Math.abs(side) < half + PLAYER_R) {
            S.hit!.push(p.id); this.hurtPlayer(p, this.pctDmg(R.dmgPct)); if (p.alive) { p.stun = p.stunMax = R.stun; p.kb = { dx: S.hdx, dz: S.hdz, left: R.push ?? 1 }; this.emit({ k: 'ramHit', p: p.id, x: r2(p.x), z: r2(p.z) }); }
          }
        }
        for (const w of [...this.walls]) { const rx = w.x - e.x, rz = w.z - e.z; if (Math.abs(rx * S.hdx + rz * S.hdz) < e.r && Math.abs(rx * -S.hdz + rz * S.hdx) < half) this.hurtWall(w, F.wallDamage); }
        for (const k of [...this.sacks]) { const rx = k.mx - e.x, rz = k.mz - e.z; if (Math.abs(rx * S.hdx + rz * S.hdz) < e.r + .3 && Math.abs(rx * -S.hdz + rz * S.hdx) < half + .3) this.hurtSack(k, F.wallDamage); }
        if (S.t <= 0 || hypot(e.x - ox, e.z - oz) < R.speed * dt * .3) { // reached the edge of the garden: stands a moment
          S.rolls = (S.rolls ?? 1) - 1; S.st = 'rest'; S.t = rand(R.rest[0], R.rest[1]); this.emit({ k: 'dust', x: r2(e.x), z: r2(e.z) }); this.sfx('boss.rollStop', e.x, e.z);
        }
        return;
      }
      case 'rest': {
        if (target) face(target.x, target.z);
        if (S.t > 0) return;
        if ((S.rolls ?? 0) > 0 && target) this.earthRoll(e, target); else this.earthNext(S);
        return;
      }
      default: this.earthNext(S);
    }
  }
  private earthRoll(e: Enemy, target: Player | undefined) {
    const S = e.boss!, R = this.cfg.enemies.boss.earth!.roll;
    const d = target ? hypot(target.x - e.x, target.z - e.z) || 1 : 1;
    S.hdx = target ? (target.x - e.x) / d : -e.x / (hypot(e.x, e.z) || 1); S.hdz = target ? (target.z - e.z) / d : -e.z / (hypot(e.x, e.z) || 1);
    S.st = 'roll'; S.hit = []; S.t = (this.cfg.arena.radius * 2 + 2) / R.speed; this.sfx('boss.roll', e.x, e.z);
  }
  private earthNext(S: BossState) { S.st = 'walk'; S.t = this.cfg.enemies.boss.earth!.walkTime; S.atk = (S.atk + 1) % 3; }
  /** m from (x, z) along (dx, dz) to the edge of the arena */
  private rayToEdge(x: number, z: number, dx: number, dz: number) {
    const R = this.cfg.arena.radius, b = x * dx + z * dz, c = x * x + z * z - R * R, D = b * b - c; return D > 0 ? Math.max(0, -b + Math.sqrt(D)) : 0;
  }
  private updateEarthRifts(dt: number) {
    const F = this.cfg.enemies.boss.earth; if (!F) { this.earthRifts.length = 0; return; }
    const R = F.rift, hw = R.width * .5;
    for (let i = this.earthRifts.length - 1; i >= 0; i--) {
      const r = this.earthRifts[i];
      const seg = (p: { x: number; z: number }, upto: number) => { const rx = p.x - r.x0, rz = p.z - r.z0, al = rx * r.dx + rz * r.dz; return al < -.2 || al > upto + .2 ? 1e9 : Math.abs(rx * -r.dz + rz * r.dx); };
      if (r.t < 0) { // still tearing open: whoever the head runs over is hit directly
        const h0 = r.head; r.head = Math.min(r.len, r.head + R.speed * dt);
        for (const p of this.players) if (p.alive && !r.hit.includes(p.id)) { const rx = p.x - r.x0, rz = p.z - r.z0, al = rx * r.dx + rz * r.dz; if (al >= h0 - .4 && al <= r.head + .2 && seg(p, r.head) < hw + PLAYER_R) { r.hit.push(p.id); this.hurtPlayer(p, this.pctDmg(R.dmgPct)); } }
        this.bossWalls(r.x0 + r.dx * r.head, r.z0 + r.dz * r.head, hw, F.wallDamage);
        if (r.head >= r.len) r.t = 0;
        continue;
      }
      r.t += dt;
      if (!r.struck && r.t >= R.tentacleDelay) { // spiky fungus tentacles lash out to both sides
        r.struck = true; this.sfx('boss.tentacles', r.x0 + r.dx * r.len * .5, r.z0 + r.dz * r.len * .5); this.emit({ k: 'tentacles', i: r.id });
        for (const p of this.players) if (p.alive && seg(p, r.len) < hw + R.reach + PLAYER_R) { this.hurtPlayer(p, this.pctDmg(R.tentaclePct)); this.thornPlayer(p, R.thorns); }
        for (let d = 0; d <= r.len; d += 1) this.bossWalls(r.x0 + r.dx * d, r.z0 + r.dz * d, hw + R.reach, F.wallDamage);
      }
      if (r.t >= R.tentacleDelay + R.linger) this.earthRifts.splice(i, 1);
    }
  }
  private spitBomb(e: Enemy, x: number, z: number, rain = false) {
    const B = this.cfg.enemies.boss; [x, z] = this.clampArena(x, z);
    this.berryBombs.push({ id: this.nid++, fx: e.x, fz: e.z, x, z, flight: rain ? 0 : .35, t: 0, fuse: rain ? B.rain.warn : B.bombFuse, rain, dmg: B.bombDamage * this.waveScale().damage, r: rain ? B.rain.bombRadius ?? B.bombRadius : B.bombRadius });
  }
  private bossAI(e: Enemy, dt: number) {
    const B = this.cfg.enemies.boss, S = e.boss!;
    if (S.kind === 'frost') return this.frostAI(e, dt);
    if (S.kind === 'earth') return this.earthAI(e, dt);
    if (!this.players.some(p => p.alive) && this.bossAtChest(e, dt, 1)) return; // 29.11.2026 (Basti) nobody alive: the boss goes for the chest until someone is back
    // HP is split into B.phases stages; after each lost stage the boss attacks phaseSpeedup faster (multiplicative)
    const nPh = Math.max(1, B.phases ?? 1), ph = Math.min(nPh - 1, Math.floor((1 - e.hp / e.maxHp) * nPh + 1e-6));
    if (ph > S.ph) { S.ph = ph; this.sfx('raccoon.laugh', e.x, e.z); this.emit({ k: 'poof', x: r2(e.x), z: r2(e.z) }); }
    const tdt = dt * Math.pow(1 + (B.phaseSpeedup ?? 0), S.ph); // attack timers run faster
    S.t -= tdt;
    const target = this.players.filter(p => p.alive).sort((a, b) => dist(a, e) - dist(b, e))[0];
    const mult = 1 + B.berryBonus * S.berries;
    // 25.11.2026 Basti: while not using an ability the boss dodges shots coming at him (sidestep, then a cooldown)
    const DG = B.dodge; let dodging = false;
    if (DG && S.st === 'collect') {
      S.dCd = (S.dCd ?? 0) - dt;
      if ((S.dT ?? 0) > 0) { S.dT! -= dt; [e.x, e.z] = this.clampArena(e.x + S.ddx! * DG.speed * dt, e.z + S.ddz! * DG.speed * dt); e.walk += dt * DG.speed * 4; dodging = true; }
      else if (S.dCd <= 0) for (const pr of this.projs) {
        const rx = e.x - pr.x, rz = e.z - pr.z, along = rx * pr.dx + rz * pr.dz; if (along < 0 || along > Math.min(DG.look, pr.left + e.r)) continue;
        const side = rx * -pr.dz + rz * pr.dx; if (Math.abs(side) > e.r + .5) continue; // flies past anyway
        const sg = side === 0 ? (Math.random() < .5 ? -1 : 1) : Math.sign(side);
        S.ddx = -pr.dz * sg; S.ddz = pr.dx * sg; S.dT = DG.time; S.dCd = DG.cooldown; e.lunge = .15; dodging = true;
        this.emit({ k: 'dust', x: r2(e.x), z: r2(e.z) }); break;
      }
    }
    if (S.st === 'collect') {
      let best: Fruit | null = null, bd = 1e9; // walk to the nearest blueberry on the ground and eat it
      for (const fr of this.fruits) if (fr.state === 'ground' && coopCrop(fr.type)) { const d = dist(e, fr); if (d < bd) { bd = d; best = fr; } }
      if (dodging) { /* sidestepping */ }
      else if (best) { this.steer(e, best.x, best.z, e.speed, dt); if (bd < e.r + .25) { this.fruits.splice(this.fruits.indexOf(best), 1); S.berries += best.val; this.emit({ k: 'bossEat', x: r2(best.x), z: r2(best.z) }); } }
      else if (target) this.steer(e, target.x, target.z, e.speed, dt, e.r + .6);
      if (target && dist(e, target) < e.r + .6) { e.atkT -= tdt; if (e.atkT <= 0) { e.atkT = this.cfg.enemies.meleeInterval; e.lunge = .2; this.hurtPlayer(target, this.cfg.enemies.meleeDamage * e.dmgMul); } }
      if (S.t <= 0) { S.st = 'charge'; S.t = B.chargeTime; this.sfx('raccoon.attack', e.x, e.z); }
    } else if (S.st === 'charge') {
      if (target) e.face = Math.atan2(target.x - e.x, target.z - e.z);
      if (S.t <= 0) {
        S.st = 'attack'; S.spawned = 0; S.next = 0; S.hx = e.x; S.hz = e.z;
        if (target) { const dx = target.x - e.x, dz = target.z - e.z, l = hypot(dx, dz) || 1; S.hdx = dx / l; S.hdz = dz / l; }
        S.t = S.atk === 1 ? B.carousel.duration : 30; // trail and rain end when all bombs are out
      }
    } else {
      S.next -= tdt;
      if (S.atk === 0) { // chasing trail: a head that is fast when far away but turns slowly
        const T = B.trail, n = Math.round(T.count * mult);
        if (target) {
          const dx = target.x - S.hx, dz = target.z - S.hz, l = hypot(dx, dz) || 1;
          const want = Math.atan2(dx, dz), cur = Math.atan2(S.hdx, S.hdz);
          let d = want - cur; d = Math.atan2(Math.sin(d), Math.cos(d));
          const a = cur + clamp(d, -T.turnRate * dt, T.turnRate * dt); S.hdx = Math.sin(a); S.hdz = Math.cos(a);
          const sp = l > T.farDistance ? T.speedFar : T.speedNear; S.hx += S.hdx * sp * dt; S.hz += S.hdz * sp * dt;
        }
        if (S.next <= 0 && S.spawned < n) { S.next = T.interval; S.spawned++; this.spitBomb(e, S.hx, S.hz); this.sfx('boss.spit', e.x, e.z); }
        if (S.spawned >= n) S.t = 0;
      } else if (S.atk === 1) { // carousel: spinning, 3 trails in random directions every second
        const C = B.carousel; e.face += tdt * 9;
        if (S.next <= 0) {
          S.next = C.every; const n = Math.round(C.count * mult);
          for (let k = 0; k < C.trails; k++) { const a = rand(0, Math.PI * 2); for (let i = 1; i <= n; i++) this.spitBomb(e, e.x + Math.sin(a) * (e.r + i * C.spacing), e.z + Math.cos(a) * (e.r + i * C.spacing)); }
          this.sfx('boss.spit', e.x, e.z);
        }
      } else { // rain: big blueberries fall at random spots, 0.5 s to dodge
        const Rn = B.rain, n = Math.round(Rn.count * mult);
        while (S.next <= 0 && S.spawned < n) {
          S.next += Rn.interval; S.spawned++;
          const p = Math.random() < .5 && target ? target : null; // half of them aimed near a player
          const a = rand(0, Math.PI * 2), r = p ? rand(0, 2.5) : Math.sqrt(Math.random()) * Rn.radius;
          this.spitBomb(e, (p ? p.x : 0) + Math.cos(a) * r, (p ? p.z : 0) + Math.sin(a) * r, true);
        }
        if (S.spawned >= n) S.t = 0;
      }
      if (S.t <= 0) { S.st = 'collect'; S.t = B.collectTime; S.berries = 0; S.atk = (S.atk + 1) % 3; }
    }
  }
  private updateBerryBombs(dt: number) {
    for (let i = this.berryBombs.length - 1; i >= 0; i--) {
      const b = this.berryBombs[i]; b.t += dt;
      if (b.t < b.flight + b.fuse) continue;
      this.berryBombs.splice(i, 1);
      if (b.frost) { // 29.11.2026 frost boss: ice clump lands, freezes and hurts whoever stands in its circle
        this.emit({ k: 'frostBoom', x: r2(b.x), z: r2(b.z), r: b.r }); this.sfx('boss.iceBoom', b.x, b.z);
        for (const p of this.players) if (p.alive && hypot(p.x - b.x, p.z - b.z) < b.r + PLAYER_R * .5) { this.hurtPlayer(p, b.dmg); this.freezePlayer(p, this.cfg.enemies.boss.frost?.freeze ?? 1); }
        this.bossWalls(b.x, b.z, b.r, this.cfg.enemies.boss.frost?.wallDamage ?? 20);
        continue;
      }
      this.emit({ k: 'berryBoom', x: r2(b.x), z: r2(b.z), r: b.r }); this.sfx('boss.boom', b.x, b.z);
      for (const p of this.players) if (p.alive && hypot(p.x - b.x, p.z - b.z) < b.r) this.hurtPlayer(p, b.dmg);
      this.bossWalls(b.x, b.z, b.r, b.dmg); // 29.11.2026 (Basti) boss attacks break walls
      if (this.cfg.enemies.boss.fieldDamage !== false) for (const f of this.fields) if (f.alive && hypot(f.x - b.x, f.z - b.z) < b.r + hexR(this.cfg) * .5) this.hurtField(f, b.dmg * .5); // 25.11.2026: off
    }
  }

  // ---------- waves ----------
  // A wave is a schedule of groups (bursts). It ends when its last group has started and at least
  // A wave lasts a fixed countdown (group schedule + waves.countdownAfter); when it runs out every enemy except the boss
  // turns round and vanishes, then a fixed pause follows. Groups grow during a wave and the wave
  // closes with one big group.
  wave = 0; wavePause = true; won = false; private waveSpawned = 0; private bossCount = 0;
  private waveGroups: { at: number; size: number; planned?: PlannedWave }[] = [];
  /** 29.11.2026 rifts open in the ground (a group climbs out, then it closes) */
  rifts: Rift[] = [];
  private emergeCfg() { const E = this.cfg.chasms?.emerge; return E?.on && !this.sb ? E : null; }
  /** where a group from direction a comes up: mostly from the nearest Schlucht, sometimes (riftShare) a new rift in the ground */
  private emergeSrc(a: number): Emerge | null {
    const E = this.emergeCfg(); if (!E) return null;
    const S = chasmLayout(this.cfg);
    if (!S.list.length || Math.random() < E.riftShare) {
      for (let k = 0; k < 12; k++) {
        const b = a + rand(-.25, .25), r = rand(E.riftRadius[0], E.riftRadius[1]), x = Math.cos(b) * r, z = Math.sin(b) * r;
        if (inChasm(S, x, z, E.riftSize) || this.rifts.some(o => hypot(o.x - x, o.z - z) < E.riftSize * 2)) continue;
        if (this.shrooms.some(o => hypot(o.x - x, o.z - z) < 1)) continue;
        return { x, z };
      }
      if (!S.list.length) return null;
    }
    // the Schlucht nearest in angle; a stretch of it within chasmRadius
    let best = 0, bd = 1e9;
    S.list.forEach((P, i) => { const m = Math.floor(P.spine.length / 4) * 2, d = Math.abs(Math.atan2(Math.sin(Math.atan2(P.spine[m + 1], P.spine[m]) - a), Math.cos(Math.atan2(P.spine[m + 1], P.spine[m]) - a))); if (d < bd) { bd = d; best = i; } });
    const sp = S.list[best].spine, ok: number[] = [];
    for (let i = 1; i < sp.length / 2; i++) { const r = hypot(sp[i * 2], sp[i * 2 + 1]); if (r >= E.chasmRadius[0] && r <= E.chasmRadius[1]) ok.push(i); }
    const i = ok.length ? ok[Math.floor(Math.random() * ok.length)] : Math.min(3, sp.length / 2 - 1);
    return { x: sp[i * 2], z: sp[i * 2 + 1], ch: best, i };
  }
  /** a spawned enemy starts below its source and climbs up (rift: inside it; Schlucht: in the crack, ends beside it on the edge) */
  private emergeStart(e: Enemy, src: Emerge) {
    const E = this.emergeCfg(); if (!E) return;
    let sx = src.x, sz = src.z, ex: number, ez: number;
    if (src.rift) {
      const R = src.rift, u = rand(-.5, .5) * R.size * .7, v = rand(-.15, .15);
      sx = R.x + Math.cos(R.a) * u - Math.sin(R.a) * v; sz = R.z + Math.sin(R.a) * u + Math.cos(R.a) * v; ex = sx; ez = sz;
    } else {
      const S = chasmLayout(this.cfg), sp = S.list[src.ch!].spine, n = sp.length / 2, d = rand(-E.chasmSpread, E.chasmSpread);
      const j = clamp(src.i! + d, 1, n - 1.001), j0 = Math.floor(j), f = j - j0;
      sx = sp[j0 * 2] + (sp[j0 * 2 + 2] - sp[j0 * 2]) * f; sz = sp[j0 * 2 + 1] + (sp[j0 * 2 + 3] - sp[j0 * 2 + 1]) * f;
      const q = { x: sx + rand(-.2, .2), z: sz + rand(-.2, .2) };
      // climbs out to the nearest edge, ends just outside it
      chasmPush(S, q, e.r + .05); ex = q.x; ez = q.z;
    }
    e.x = sx; e.z = sz; e.rise = E.rise * rand(.85, 1.15); e.rs = [sx, sz, ex, ez];
    e.face = Math.atan2(-ex, -ez);
  }
  private tickRifts() {
    const E = this.cfg.chasms?.emerge; if (!E) { this.rifts.length = 0; return; }
    for (let i = this.rifts.length - 1; i >= 0; i--) { const R = this.rifts[i]; if (this.time > R.until + E.riftClose) this.rifts.splice(i, 1); }
  }
  private riftOpenF(R: Rift) { const E = this.cfg.chasms!.emerge!; return this.time < R.until ? clamp((this.time - R.t) / E.riftOpen, 0, 1) : clamp(1 - (this.time - R.until) / E.riftClose, 0, 1); }
  private pickType(): EnemyType {
    const W = this.cfg.waves, w = this.wave, table: [EnemyType, number][] = [];
    const early = !!(this.fieldOf('cran') || this.fieldOf('asp')) && w >= 2;
    for (const type of ENEMIES) {
      const T = W.types[type]; if (!T) continue;
      if (T.needs && !this.fields.some(f => f.alive && f.type === T.needs)) continue; // e.g. squirrels only once a nut tree stands
      if (w >= T.from) table.push([type, T.weight]);
      else if (T.early && early) table.push([type, T.early]);
    }
    if (!table.length) return 'raccoon';
    const tot = table.reduce((a, x) => a + x[1], 0); let r = Math.random() * tot;
    for (const [type, wt] of table) { r -= wt; if (r <= 0) return type; }
    return table[table.length - 1][0];
  }
  private planGroup(size: number): PlannedWave {
    const W = this.cfg.waves, w = this.wave;
    const dMax = Math.min(W.directionsMax, W.directionsStart + Math.floor((w - 1) / W.directionEveryWaves));
    const k = Math.max(1, Math.min(size, Math.floor(rand(Math.max(1, dMax - 1), dMax + .999))));
    const a0 = rand(0, Math.PI * 2), dirs: number[] = [], groups: EnemyType[][] = [], packs: { type: EnemyType; n: number }[][] = [];
    for (let i = 0; i < k; i++) { dirs.push(a0 + i * Math.PI * 2 / k + rand(-.35, .35)); groups.push([]); packs.push([]); }
    for (let i = 0, g = 0; i < size; g++) { // 25.11.2026: every animal comes as a pack of its kind from one direction (waves.types.*.group)
      const type = w === 1 ? 'raccoon' : this.pickType(), G = this.cfg.waves.types[type]?.group;
      const n = G ? Math.max(1, Math.min(Math.floor(rand(G[0], G[1] + .999)), w === 1 ? size - i : 99)) : 1;
      for (let j = 0; j < n; j++) groups[g % k].push(type);
      packs[g % k].push({ type, n });
      i += n;
    }
    return { dirs, groups, packs };
  }
  /** 25.11.2026 Basti: a pack of n animals of one kind from angle a, in its formation (enemies.<type>.formation):
   *  snake = raccoons one after another on the same wiggly line, ring = red pandas in a round bunch,
   *  lanes = toads side by side in pairs hopping in turn (one over the other), loose = a little herd. Returns the time of the last spawn. */
  private queuePack(type: EnemyType, n: number, a: number, at: number, src?: Emerge) {
    const F = this.cfg.enemies[type].formation, W = this.cfg.waves;
    if (!F || n <= 1) { for (let j = 0; j < n; j++) { this.spawnQueue.push({ at, type, angle: a, src }); if (j < n - 1) at += rand(W.staggerMin, W.staggerMax); } return at; }
    const pk = this.nid++, sz = F.size ?? 1, sp = rand(0, Math.PI * 2);
    for (let j = 0; j < n; j++) {
      const s: PendingSpawn = { at, type, angle: a, pk, sp, src };
      if (F.kind === 'snake') { if (j < n - 1) at += F.stagger ?? .45; }
      else if (F.kind === 'ring') { const r = j === 0 && n > 4 ? 0 : sz, k = n > 4 ? j - 1 : j, m = n > 4 ? n - 1 : n, q = k / m * Math.PI * 2 + rand(-.2, .2); s.fx = j === 0 && n > 4 ? 0 : Math.cos(q) * r; s.fb = j === 0 && n > 4 ? 0 : Math.sin(q) * r + r; }
      else if (F.kind === 'lanes') { const lanes = Math.ceil(n / 2), l = Math.floor(j / 2); s.fx = (l - (lanes - 1) / 2) * sz + rand(-.15, .15); s.fb = (j % 2) * sz * .9 + rand(0, .2); s.hop = (j % 2) * .5 + rand(0, .08); }
      else { s.fx = rand(-1, 1) * sz; s.fb = rand(0, sz * 1.5); at += rand(W.staggerMin, W.staggerMax) * .5; }
      this.spawnQueue.push(s);
    }
    return at;
  }
  // ---------- day / night ----------
  // A day-night cycle = dayWaves day waves + nightWaves night waves (16 + 8 like 16 h / 8 h). The boss comes in the
  // last night wave; after it the next day starts. Night waves are bigger and stronger (dayNight.night).
  private waveT0 = 0; private waveDur = 1; private waveEndAt = 0; private pauseLen = 1; private dayEnd = .75;
  cycleLen() { const D = this.cfg.dayNight; return D ? D.dayWaves + D.nightWaves : 0; }
  isNight(w = this.wave) { const D = this.cfg.dayNight; return !!D && w >= 1 && (w - 1) % this.cycleLen() >= D.dayWaves; }
  bossEvery() { return this.cycleLen() || this.cfg.enemies.boss.every || 0; }
  /** enemies get stronger over the waves, same curve shape as the XP need: growth^(w-1) + linear*(w-1) (wave 1 = 1) */
  waveScale(w = this.wave) {
    const S = this.cfg.enemies.scaling, k = Math.max(0, w - 1);
    const c = (x?: { growth: number; linear: number }) => x ? Math.pow(x.growth, k) + x.linear * k : 1;
    return { hp: c(S?.hp) * this.earlyF('hp', w), damage: c(S?.damage) * this.earlyF('damage', w) };
  }
  /** 29.11.2026 (Basti) harder start: waves.early multiplies wave 1 by the full factor, fading out linearly to 1 at wave "until" */
  earlyF(k: 'size' | 'hp' | 'damage', w = this.wave) {
    const E = this.cfg.waves.early; if (!E || !E[k] || w < 1) return 1;
    const f = clamp(1 - (w - 1) / Math.max(1, E.until - 1), 0, 1); return 1 + (E[k]! - 1) * f;
  }
  nightMul(w = this.wave) { const N = this.cfg.dayNight?.night; return this.isNight(w) && N ? N : { size: 1, hp: 1, damage: 1 }; }
  /** share of the current wave "hour" that has passed (0..1): fighting covers the first 75 %, the pause the rest */
  private dayFrac() { return this.wavePause ? this.dayEnd + (1 - this.dayEnd) * (1 - Math.max(0, this.waveT) / Math.max(.1, this.pauseLen)) : .75 * Math.min(1, (this.time - this.waveT0) / Math.max(1, this.waveDur)); }
  /** hour of the cycle: 0 .. cycleLen (one hour per wave); 0 = morning of day 1 */
  dayHour() { if (this.sb) return this.sb.hour; if (this.wave < 1 || !this.cycleLen()) return 0; return (this.wave - 1) % this.cycleLen() + this.dayFrac(); }
  /** start wave w now: builds the group schedule */
  startWave(w: number) {
    const W = this.cfg.waves, cf = this.f(this.cfg.coop.enemyCountExponent);
    this.wave = w; this.wavePause = false; this.waveGroups = []; this.waveSpawned = 0;
    if (this.merchant && this.merchant.st <= 1) { this.merchant.st = 2; this.merchant.t = 0; this.emit({ k: 'merchLeave' }); } // pause over: the merchant packs up and goes
    const D = W.durationStart + W.durationPerWave * (w - 1), base = Math.min(W.sizeMax, W.sizeStart + W.sizePerWave * (w - 1)) * cf * this.nightMul(w).size * (W.countMultiplier ?? 1) * this.earlyF('size', w);
    const gap = Math.max(W.gapMin, W.gapStart - W.gapPerWave * (w - 1));
    const round = (v: number) => Math.max(1, Math.floor(v) + (Math.random() < v % 1 ? 1 : 0));
    let t = 0;
    while (t < D - gap * .5) { const x = t / D; this.waveGroups.push({ at: this.time + t, size: round(base * (W.rampFrom + (W.rampTo - W.rampFrom) * x)) }); t += gap * rand(1 - W.gapJitter, 1 + W.gapJitter); }
    this.waveGroups.push({ at: this.time + D, size: round(base * W.finalMultiplier) }); // big closing group
    if (w === 1) { // wave 1: exactly firstWaveEnemies raccoons, spread over the groups (growing)
      let left = Math.round(W.firstWaveEnemies * cf * (W.countMultiplier ?? 1) * this.earlyF('size', w));
      const gs = this.waveGroups, n = Math.min(gs.length, left);
      this.waveGroups = gs.slice(gs.length - n);
      this.waveGroups.forEach((g, i) => { g.size = i === n - 1 ? left : 1; left -= g.size; });
    }
    this.waveT = 0; this.waveT0 = this.time; this.waveDur = D + (W.countdownAfter ?? 20); this.waveEndAt = this.time + this.waveDur;
    this.emit({ k: 'waveStart', w });
    const BW = this.cfg.enemies.boss.waves, BL = this.cfg.enemies.boss.levels;
    if (BW) { const i = BW.indexOf(w); if (i >= 0 && !this.sb) this.spawnBoss(i); } // 29.11.2026 (Basti) bosses in fixed waves (10, 20)
    else if (BL) { // boss by player level: first wave after reaching level first, first+every, ... (one boss at a time)
      if (this.level >= BL.first + BL.every * this.bossCount && !this.enemies.some(e => e.boss && !e.dead)) { this.bossCount++; this.spawnBoss(); }
    } else { const be = this.bossEvery(); if (be > 0 && w % be === 0) this.spawnBoss(); } // boss wave: last wave of every night
  }
  // ---------- weapon test room ----------
  private sbUpdate(dt: number) {
    const B = this.sb!;
    if (B.rate <= 0) return;
    B.acc += dt * B.rate / 60;
    while (B.acc >= 1) {
      B.acc -= 1;
      if (this.enemies.length >= this.cfg.enemies.maxAlive) continue;
      const type = B.type === 'random' ? SB_ENEMIES[Math.floor(Math.random() * SB_ENEMIES.length)] : B.type, n = this.enemies.length;
      this.spawnEnemy(type, 0);
      const e = this.enemies[n]; if (!e) continue;
      e.x = B.W + .6; e.z = rand(-B.D + .8, B.D - .8); e.face = -Math.PI / 2; // right edge of the room
    }
  }
  /** test room: put weapon w in the hand (rake, a fruit weapon or a combo id); everything else is put away */
  sbSelect(id: number, w: string) {
    const p = this.player(id); if (!p || !this.sb) return;
    this.sb.weapon = w;
    for (const sid of SKILLS) { const s = p.skills[sid]; Object.assign(s, { combo: '', partner: undefined, merged: false, learned: false, burst: 0, firing: false, cdT: 0 }); }
    p.slots = []; p.flOn = 0; p.active = 'rake'; for (const sid of SKILLS) p.ammo[sid] = 9999;
    if ((SKILLS as string[]).includes(w)) { this.learn(p, w as SkillId); p.active = w as SkillId; }
    else if ((COMBOS as string[]).includes(w) && this.cfg.combos) { const C = this.CB.list[w as ComboId]; this.learn(p, C.main); this.learn(p, C.sub); this.mergeCombo(p, w as ComboId); p.active = C.main; }
  }
  /** test room: remove every enemy (e.g. after switching the enemy type) */
  sbClear() { for (const e of [...this.enemies]) this.removeEnemy(e); this.berryBombs.length = 0; this.frostArrows.length = 0; this.earthRifts.length = 0; this.iceOn = false; }

  /** test room: every upgrade of weapon w (rake, fruit weapon, or both weapons of a combo) with its level,
   *  the regular maximum from the level-up cards (0 = none) and a hard cap where more levels change nothing */
  sbUps(id: number, w: string): SbUp[] {
    const p = this.player(id); if (!p) return [];
    const U = this.cfg.upgrades, out: SbUp[] = [];
    if (w === 'rake') {
      const L = p.rakeLv as any;
      for (const [k, label] of [['dmg', 'Schaden'], ['rng', 'Reichweite'], ['dia', 'Durchmesser'], ['cd', 'Tempo']]) out.push({ key: 'rake.' + k, w: 'rake', label, lv: L[k] || 0, max: 0, cap: 0 });
      return out;
    }
    const ids: SkillId[] = (SKILLS as string[]).includes(w) ? [w as SkillId] : this.cfg.combos && (COMBOS as string[]).includes(w) ? [this.CB.list[w as ComboId].main, this.CB.list[w as ComboId].sub] : [];
    let sweepMax = 0; while (sweepMax < 60 && !this.chiliGeom(sweepMax).sweepMax) sweepMax++;
    let tickMax = 0; while (tickMax < 60 && this.cfg.skills.chili.burnTick * Math.pow(U.chiliTick.factor, tickMax) > U.chiliTick.min + 1e-6) tickMax++;
    const pierceN = Math.round(((U.aspPierce.max ?? 4) - this.cfg.skills.asp.pierce) / U.aspPierce.step) + 1;
    for (const sid of ids) {
      const s = p.skills[sid], add = (k: string, label: string, lv: number, max: number, cap = 0) => out.push({ key: `${sid}.${k}`, w: sid, label, lv, max, cap });
      add('lvDmg', 'Schaden', s.lvDmg, 0);
      add('lvRange', sid === 'cab' || sid === 'sling' ? 'Radius' : sid === 'lemon' ? 'Kugelgröße' : 'Reichweite', s.lvRange, 0);
      if (sid !== 'chili') add('lvCd', 'Abklingzeit', s.lvCd, 0); // flamethrower: fixed rate, no cooldown card
      if (sid === 'asp') { add('pierce', 'Durchbohren', this.pierceLv(s), pierceN, pierceN); add('pierceBonus', 'Durchbohr-Schaden', s.pierceBonus, U.aspPierceBonus.maxLevel || 5, U.aspPierceBonus.maxLevel || 5); add('sizeLv', 'Geschossgröße', s.sizeLv, U.aspSize.maxLevel || 4); add('salvoLv', 'Salve', s.salvoLv, U.aspSalvo.shots.length, U.aspSalvo.shots.length); }
      if (sid === 'cran') { add('extraPel', 'Projektile', s.extraPel, U.cranPellets.maxLevel || 5); add('cranPierceLv', 'Durchbohr-Chance', s.cranPierceLv, U.cranPierce.maxLevel || 5, Math.ceil(1 / U.cranPierce.step - 1e-9)); add('mineLv', 'Platzschaden', s.mineLv, U.cranSplash.maxLevel || 5, Math.ceil((1 - this.cfg.skills.cran.splashDamage) / U.cranSplash.step - 1e-9)); }
      if (sid === 'cab') { add('minis', 'Mini-Kohl', Math.round(s.minis / (U.cabMini.step || 1)), U.cabMini.maxLevel || 5); add('gasLv', 'Kohlgas', s.gasLv, U.cabGas.maxLevel || 5, Math.ceil(1 / U.cabGas.step - 1e-9)); add('poisLv', 'Giftschaden', s.poisLv, U.cabPoison.maxLevel || 5); }
      if (sid === 'lemon') { add('tgtLv', 'Kettenziele', s.tgtLv, U.lemonTargets.maxLevel || 5); add('xferLv', 'Rückblitz', s.xferLv, U.lemonTransfer.maxLevel || 5, Math.ceil(1 / U.lemonTransfer.step - 1e-9)); add('effLv', 'Schadenseffizienz', s.effLv, U.lemonEfficiency.maxLevel || 5, Math.ceil((1 - this.cfg.skills.lemon.chainDamage) / U.lemonEfficiency.step - 1e-9)); }
      if (sid === 'chili') { add('sweepLv', 'Schwenk + Flamme', s.sweepLv, sweepMax, sweepMax); add('tickLv', 'Brand-Tick', s.tickLv, tickMax, tickMax); }
    }
    return out;
  }
  /** test room: one upgrade level up (d = 1) or down (d = -1); stays between 0 and the hard cap */
  sbUp(id: number, w: string, key: string, d: number) {
    const p = this.player(id); if (!p) return;
    const r = this.sbUps(id, w).find(x => x.key === key); if (!r) return;
    const lv = Math.max(0, r.cap > 0 ? Math.min(r.cap, r.lv + d) : r.lv + d);
    const [a, b] = key.split('.');
    if (a === 'rake') { (p.rakeLv as any)[b] = lv; return; }
    const s = p.skills[a as SkillId] as any, U = this.cfg.upgrades;
    if (b === 'pierce') { const B = this.cfg.skills.asp.pierce; s.pierce = lv >= r.cap ? PIERCE_ALL : B + lv * U.aspPierce.step; }
    else if (b === 'minis') s.minis = lv * (U.cabMini.step || 1);
    else s[b] = lv;
  }
  /** test mode: jump to wave w */
  jumpToWave(w: number) { this.spawnQueue.length = 0; this.time = Math.max(this.time, 0); this.startWave(Math.max(1, Math.round(w))); }
  private waves(dt: number) {
    const W = this.cfg.waves;
    if (this.wavePause) {
      if (!(this.tutHold && this.wave === 0)) this.waveT -= dt; // 28.11.2026 solo tutorial: wave 1 waits (29.11.2026: until the tutorial is over)
      if (this.waveT <= 0) { if (this.wave >= W.total) { this.won = true; this.gameOver(); return; } this.startWave(this.wave + 1); }
    } else {
      const R = W.spawnRadius, spread = W.directionSpread * Math.PI / 180;
      for (const g of this.waveGroups) {
        if (!g.planned && this.time >= g.at - W.warnTime) { // eyes + calls warn of the coming group
          g.planned = this.planGroup(g.size);
          g.planned.srcs = g.planned.dirs.map(a => this.emergeSrc(a)); // 29.11.2026 out of the Schluchten / a rift
          g.planned.srcs.forEach((s, i) => { if (s) g.planned!.dirs[i] = Math.atan2(s.z, s.x); });
          this.emit({ k: 'warn', d: g.planned.dirs.map(r2), ty: g.planned.groups.map(x => x.map(t => ENEMIES.indexOf(t))), w: W.warnTime });
          g.planned.dirs.forEach((a, i) => { const t = g.planned!.groups[i][0]; if (t) this.sfx(t + '.wave', Math.cos(a) * R, Math.sin(a) * R); });
        }
      }
      while (this.waveGroups.length && this.time >= this.waveGroups[0].at && this.waveGroups[0].planned) {
        const g = this.waveGroups.shift()!;
        g.planned!.dirs.forEach((a, i) => {
          let at = this.time; const src = g.planned!.srcs?.[i] ?? undefined, E = this.cfg.chasms?.emerge;
          if (src && src.ch === undefined && E) { // a rift tears open first, the group comes once it is open
            const R: Rift = { id: this.nid++, x: src.x, z: src.z, a: Math.atan2(src.z, src.x) + Math.PI / 2 + rand(-.5, .5), size: E.riftSize * rand(.85, 1.2), t: this.time, until: 1e9 };
            this.rifts.push(R); src.rift = R; at += E.riftOpen; this.sfx('rift.open', src.x, src.z); this.burst(src.x, .1, src.z, 0x9a5cff, 16, 2.2, .14, .8);
          }
          for (const pk of g.planned!.packs[i]) { at = this.queuePack(pk.type, pk.n, src ? a : a + rand(-spread, spread), at, src); at += rand(W.staggerMin, W.staggerMax); }
          if (src?.rift && E) src.rift.until = at + E.rise * 1.15; // closes after the last one is up
        });
      }
      if (this.time >= this.waveEndAt) { // countdown ran out: every enemy except the boss turns round and vanishes, pause begins
        this.waveGroups.length = 0; this.spawnQueue.length = 0;
        for (const R of this.rifts) R.until = Math.min(R.until, this.time); // open rifts close
        for (const e of this.enemies) if (!e.boss && !e.dead && !e.leave) { this.dropCarry(e); e.fleeing = false; e.leave = W.leaveTime ?? 3; e.target = null; }
        this.wavePause = true; this.waveT = this.pauseLen = W.pauseStart + W.pausePerWave * (this.wave - 1);
        const MC = this.cfg.merchant; // 24.11.2026 (Basti): every everyLevels levels the merchant comes after the wave; his stay is the pause
        if (MC && !this.sb && !this.rsMode && Math.floor(this.level / Math.max(1, MC.everyLevels)) > this.shopTier && this.wave < W.total) this.waveT = this.pauseLen = this.merchArrive();
        this.dayEnd = this.dayFrac();
        this.emit({ k: 'waveEnd', w: this.wave });
        this.xpHist.push({ w: this.wave, ...this.xpNow, lv: this.level }); this.xpNow = { h: 0, e: 0, j: 0 };
      }
    }
    const cap = this.cfg.enemies.maxAlive * this.f(this.cfg.coop.enemyCountExponent);
    for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
      const s = this.spawnQueue[i]; if (s.at > this.time) continue;
      this.spawnQueue.splice(i, 1);
      if (this.enemies.length < cap) {
        const lim = this.cfg.enemies[s.type].maxAlive; // e.g. at most 5 sheep at once
        const type = lim !== undefined && this.enemies.filter(e => e.type === s.type).length >= lim ? 'raccoon' : s.type;
        const EL = this.cfg.enemies.elite, ch = this.wave >= EL.fromWave ? Math.min(EL.chanceMax, EL.chanceStart + EL.chancePerWave * (this.wave - EL.fromWave)) : 0;
        const n0 = this.enemies.length; this.spawnEnemy(type, s.angle, Math.random() < ch);
        const e = this.enemies[n0];
        if (e && s.pk !== undefined && type === s.type) { // pack member: its place in the formation
          const ox = Math.cos(s.angle), oz = Math.sin(s.angle), fx = s.fx ?? 0, fb = s.fb ?? 0;
          e.x += -oz * fx + ox * fb; e.z += ox * fx + oz * fb; e.pk = s.pk; e.fx = fx; e.sp = s.sp;
          if (s.hop !== undefined) e.hop = s.hop;
        }
        if (e && s.src && e.type !== 'squirrel' && !e.boss) this.emergeStart(e, s.src); // 29.11.2026 climbs up out of the ground
      }
    }
  }

  // ---------- per-player control ----------
  private updatePlayer(p: Player, dt: number) {
    const P = this.cfg.player;
    // 29.11.2026 frost boss: frozen solid = no moving, no weapon, no work for frz s
    if ((p.thorn ?? 0) > 0) p.thorn = Math.max(0, p.thorn! - dt);
    if ((p.frz ?? 0) > 0) { p.frz = Math.max(0, p.frz! - dt); if (p.alive) p.intent = { ...p.intent, mx: 0, mz: 0, fire: null, aim: false, sprint: false, tapSeq: p.lastTap } as Intent; }
    const it = p.intent;
    p.flash -= dt; p.swing -= dt; p.tillT -= dt;
    if (!p.alive) {
      p.chW = ''; p.chT = 0; p.benchWork = false; p.chestWork = false; p.compWork = false; p.shWork = 0; // a held throw is lost when the player falls
      p.respawnT -= dt;
      if (p.respawnT <= 0) { p.alive = true; p.hp = this.maxHp; p.sh = P.shield?.hp ?? 0; p.sta = 1; p.staX = false; p.dk = 0; p.dDir = 0; p.pend = null; p.x = 0; p.z = 0; this.burst(0, .6, 0, 0xffe0a0, 40, 3, .2, .8); this.sfx('player.spawn', 0, 0); }
      return;
    }
    const [mx, mz, ml] = normMove(it);
    const sf = this.moveF(p); // stunned: movement and attacks ramp up from 0 to normal (29.11.2026 frozen: 0)
    this.tickSprintShield(p, dt, ml > .05 && sf > 0 && !p.kb);
    if (p.stun > 0) p.stun = Math.max(0, p.stun - dt);
    this.tickPoison(p, dt, d => this.hurtPlayer(p, d, 'v'));
    if (!p.alive) return;
    if (p.kb) { const s = Math.min(p.kb.left, 12 * dt); p.x += p.kb.dx * s; p.z += p.kb.dz * s; p.kb.left -= s; if (p.kb.left <= 0) p.kb = null; }
    else walkStep(this.cfg, p, it, mx, mz, ml, sf, dt, this.iceGrip());
    [p.x, p.z] = this.clampArena(p.x, p.z);
    if (!this.sb) chasmPush(chasmLayout(this.cfg), p, PLAYER_R); // 29.11.2026 Schluchten: solid edge
    if (this.chestOn) chestPush(p); // the chest is solid
    const bc = this.benchCircle(); if (bc) benchPush(p, bc); // 25.11.2026 so is the Werkbank
    // standing (with the centre) on a field heals it
    const under = this.fieldAt(slotAt(this.cfg, this.slots, p.x, p.z));
    if (under && under.alive && under.hp < under.maxHp) under.hp = Math.min(under.maxHp, under.hp + this.cfg.fields.healPerSecond * dt);

    p.rakeCd -= dt * sf; for (const id of SKILLS) p.skills[id].cdT = Math.max(0, p.skills[id].cdT - dt * sf);
    { // Körner-MP: cools down coolDelay s after the last grain (full -> cold in coolTime s); overheated stays locked until cold
      const w = p.skills.wheat, W = this.cfg.skills.wheat;
      if (W && w.heat) { w.idle = (w.idle ?? 0) + dt; if (w.idle > W.coolDelay || w.hot) w.heat = Math.max(0, w.heat - dt / W.coolTime); if (w.hot && w.heat <= 0) { w.hot = false; this.sfx('weapons.cooled', p.x, p.z); } }
    }
    p.xbT = Math.max(0, p.xbT - dt); p.handT = Math.max(0, p.handT - dt); p.spinT = Math.max(0, p.spinT - dt); p.cwT = Math.max(0, p.cwT - dt);
    const xa = p.skills.asp; // crossbow salvo: remaining bolts follow at burstGap, re-aimed each time
    if (xa.burst > 0) {
      xa.burstT -= dt * sf;
      while (xa.burst > 0 && xa.burstT <= 0) { // several bolts per frame if the gap is shorter than a frame (big salvos)
        if (!p.alive || !this.canFire(p, 'asp')) xa.burst = 0;
        else if (xa.combo === 'jam') { const cs = this.comboStats(xa), d = this.aimDir(p, cs.range); this.jamBolt(p, d[0], d[1], cs, true); xa.burst--; xa.burstT += cs.gap; }
        else { const st = this.stats('asp', xa), d = this.aimDir(p, st.range); this.aspBolt(p, d[0], d[1], st, true); xa.burst--; xa.burstT += st.gap; }
      }
    }
    if (p.flOn > 0) { // flame keeps sweeping while it burns
      p.flOn -= dt; const fs = this.stats('chili', p.skills.chili);
      p.flPh = (p.flPh + dt / this.cfg.skills.chili.sweepPeriod) % 1; p.flSpin += fs.spin * Math.PI / 180 * dt;
      p.flAng = fs.circle ? p.flSpin : p.flBase + fs.sweep * Math.PI / 360 * (1 - 4 * Math.abs(p.flPh - .5)); // smooth angle for the view
    }
    // active weapon: auto-switch when empty, cycle on request
    if (p.active !== 'rake' && this.isEmpty(p, p.active)) p.active = this.nextAvailable(p, p.active, true);
    // 23.11.2026: the rake has its own button (left click), so the active weapon is always a shooting weapon when there is one
    if (p.active === 'rake') { const n = this.nextAvailable(p, 'rake', true); if (n !== 'rake' && this.canFire(p, n as SkillId)) p.active = n; }
    if (it.cycle !== p.lastCycle) { p.lastCycle = it.cycle; p.active = this.nextAvailable(p, p.active, true); this.emit({ k: 'cycle', p: p.id }); }
    // shotgun berry: switch on request, and by itself when the selected berry is used up
    if ((it.berry ?? 0) !== p.lastBerry) { p.lastBerry = it.berry ?? 0; this.nextBerry(p); }
    else if (p.ammo[p.berry] < this.stats('blue', p.skills.blue).cost) this.nextBerry(p);
    // 24.11.2026 (Basti) PC: 10-slot bar, slot keys pick, Q / E next primary / secondary, left click fires the primary, right click the secondary
    const G = this.slotGroups(p);
    for (const [k, g] of [['prim', G.slice(0, 5)], ['sec', G.slice(5)]] as const) {
      const list = g.filter((w): w is SkillId => !!w);
      if (!list.includes(p[k] as SkillId)) p[k] = list.find(w => !this.isEmpty(p, w)) ?? list[0] ?? 'rake';
      else if (this.isEmpty(p, p[k] as SkillId)) { const n = this.nextInGroup(p, list, p[k]); if (n) p[k] = n; }
    }
    if ((it.pick ?? 0) !== p.lastPick) {
      p.lastPick = it.pick ?? 0; const k = it.pickS ?? -1, w = G[k];
      if (w) { if (k < 5) p.prim = w; else p.sec = w; p.active = w; this.emit({ k: 'cycle', p: p.id }); }
    }
    if ((it.cycP ?? 0) !== p.lastCycP) { p.lastCycP = it.cycP ?? 0; const n = this.nextInGroup(p, G.slice(0, 5).filter((w): w is SkillId => !!w), p.prim); if (n) { p.prim = n; p.active = n; this.emit({ k: 'cycle', p: p.id }); } }
    if ((it.cycS ?? 0) !== p.lastCycS) { p.lastCycS = it.cycS ?? 0; const n = this.nextInGroup(p, G.slice(5).filter((w): w is SkillId => !!w), p.sec); if (n) { p.sec = n; p.active = n; this.emit({ k: 'cycle', p: p.id }); } }
    let fw: Weapon | null = it.fire === 'active' ? p.active : it.fire === 'prim' ? p.prim : it.fire === 'sec' ? p.sec : it.fire;
    if ((it.fire === 'prim' || it.fire === 'sec') && fw !== 'rake') p.active = fw!; // the fired weapon is the one in the hand (model swap like a switch)
    if (fw === 'rake' && (it.fire === 'prim' || it.fire === 'sec')) fw = null; // empty group: nothing to fire
    // 25.11.2026 Werkbank: holding the harvest action next to the bench hammers on the idea instead of raking
    const hold = fw === 'rake' && it.fire === 'rake', bOk = hold && this.canWork(p), cOk = hold && (this.canWorkChest(p) || this.canRummage(p)), kf = hold ? this.workBld(p) : null, kOk = !!kf; // 29.11.2026 + durchwühlen, Presse, Manufaktur
    { // several in reach: the nearest one (bench, chest, 27.11.2026 Kompostierer)
      const b = this.benchCircle(), D = (o: { x: number; z: number } | null, ok: boolean) => ok && o ? hypot(p.x - o.x, p.z - o.z) : 1e9;
      const db = D(b, bOk), dc = D({ x: 0, z: 0 }, cOk), dk = D(kf, kOk), m = Math.min(db, dc, dk);
      p.benchWork = m < 1e9 && m === db; p.chestWork = m < 1e9 && !p.benchWork && m === dc; p.compWork = m < 1e9 && !p.benchWork && !p.chestWork;
      p.wkS = p.compWork && kf ? kf.slot : -1;
    }
    // 28.11.2026 (Basti) Wildpilze: holding the harvest action within mushrooms.reach m picks the nearest one (mushrooms.time s, bar over it),
    // unless an animal is right there (then the rake strikes)
    { const sm = hold && !p.benchWork && !p.chestWork && !p.compWork ? this.shroomInReach(p) : null; p.shWork = sm ? sm.id : 0;
      if (sm) { fw = null; p.dk = 0; p.dDir = 0; p.pend = null; p.swing = 0; p.rakeHit = false; p.face = Math.atan2(sm.x - p.x, sm.z - p.z); } }
    if (p.benchWork || p.chestWork || p.compWork) { fw = null; p.dk = 0; p.dDir = 0; p.pend = null; p.swing = 0; p.rakeHit = false; const b = p.benchWork ? this.benchCircle()! : p.compWork ? (this.fieldAt(p.wkS ?? -1) ?? this.compostField()!) : { x: 0, z: 0 }; p.face = Math.atan2(b.x - p.x, b.z - p.z); }
    for (const id of SKILLS) if (fw !== id) p.skills[id].firing = false;
    if (it.aim && hypot(it.ax, it.az) > .01) { const l = hypot(it.ax, it.az); p.aimX = it.ax / l; p.aimZ = it.az / l; p.face = Math.atan2(p.aimX, p.aimZ); }
    if (p.swing > 0 || p.rakeHit) { // running stroke: turns with the player at once, impact at the end of the push
      const d = this.rakeDir(p); p.aimX = d[0]; p.aimZ = d[1]; p.face = p.swingDir = Math.atan2(d[0], d[1]);
      if (p.swing <= 0) { p.rakeHit = false; this.rakeImpact(p, d[0], d[1]); }
    }
    // 24.11.2026 (Basti): the weapon hangs on the back until Space; it goes back only when the rake is used again.
    // Drawing / putting away takes player.drawTime s; shooting and raking only after that. Tab swaps the model only.
    const tapW = it.tapSeq !== p.lastTap ? it.tapW : null;
    const DT = Math.max(.01, P.drawTime ?? .1), hasW = p.active !== 'rake';
    if (!hasW) { p.dk = 0; p.dDir = 0; if (p.pend && p.pend.w !== 'rake') p.pend = null; }
    const wantW = hasW && ((!!fw && fw !== 'rake') || (!!tapW && tapW !== 'rake')), wantR = fw === 'rake' || tapW === 'rake';
    // a press while the weapon is still moving is kept and done once the animation is over
    if (wantR && p.dk > 0) p.pend = { w: 'rake', tap: tapW === 'rake' };
    else if (wantW && (p.dk < 1 || p.dDir)) p.pend = { w: (tapW && tapW !== 'rake' ? tapW : fw) as Weapon, tap: !!tapW && tapW !== 'rake' };
    if (p.pend?.w === 'rake') { if (p.dk > 0) p.dDir = -1; }
    else if (p.pend && p.dk < 1 && p.swing <= 0 && !p.rakeHit) p.dDir = 1; // not in the middle of a rake stroke
    if (p.dDir) { p.dk = clamp(p.dk + p.dDir * dt / DT, 0, 1); if (p.dk <= 0 || p.dk >= 1) p.dDir = 0; }
    const drawn = hasW && p.dk >= 1 && !p.dDir, stowed = p.dk <= 0 && !p.dDir;
    if (p.pend && (p.pend.w === 'rake' ? stowed : drawn)) {
      const q = p.pend; p.pend = null;
      if (q.w === 'rake') { if (fw !== 'rake' && p.rakeCd <= 0) { const d = this.aimDir(p, this.rakeStats(p).range, !q.tap); this.rakeAttack(p, d[0], d[1]); } }
      else if ((!fw || fw === 'rake') && p.active !== 'rake') { const w = p.active; { const s = this.stats(w, p.skills[w]); this.tryFire(p, w, q.tap ? this.aimDir(p, this.thrown(p.skills[w], w) ? s.throwDist : s.range, false) : undefined); } }
    }
    if (fw && (fw === 'rake' ? !stowed : !drawn)) { for (const id of SKILLS) p.skills[id].firing = false; fw = null; }
    // thrown weapons (cabbage, Coleateral Bomb, Cabboomberry, Kimchi): hold to charge, the throw flies on release
    const chg = fw && fw !== 'rake' && this.thrown(p.skills[fw], fw) ? fw : null;
    if (p.chW && p.chW !== chg) {
      const w = p.chW, dir: [number, number] | undefined = p.chAim ? [p.aimX, p.aimZ] : undefined;
      p.thrK = this.chargeK(p); p.chW = ''; p.chT = 0; p.chAim = false;
      this.tryFire(p, w, dir); p.thrK = 0;
    }
    if (chg) {
      if (!p.chW) { if (this.canFire(p, chg) && p.skills[chg].cdT <= 0) { p.chW = chg; p.chT = 0; p.chAim = false; } }
      else p.chT += dt * sf;
      if (p.chW) { p.skills[chg].firing = true; if (it.aim) { p.chAim = true; p.face = Math.atan2(p.aimX, p.aimZ); } }
    } else if (fw) {
      if (fw === 'rake') { if (p.rakeCd <= 0) { const d = this.aimDir(p, this.rakeStats(p).range); this.rakeAttack(p, d[0], d[1]); } }
      else this.tryFire(p, fw);
    }
    if (it.tapSeq !== p.lastTap) {
      p.lastTap = it.tapSeq;
      const w = tapW && (tapW === 'rake' ? stowed : drawn) && !p.pend ? tapW : null; // else kept in p.pend (see above)
      if (w === 'rake') { if (p.rakeCd <= 0) { const d = this.aimDir(p, this.rakeStats(p).range, false); this.rakeAttack(p, d[0], d[1]); } }
      else if (w) { const s = this.stats(w, p.skills[w]); this.tryFire(p, w, this.aimDir(p, this.thrown(p.skills[w], w) ? s.throwDist : s.range, false)); }
    }
  }
  /** PC 10-slot bar (24.11.2026): 10 entries, 0-4 primary group, 5-9 secondary (balancing weaponSlots.primary / secondary);
   *  learned weapons fill their group in learn order, a full group spills into free slots of the other one */
  slotGroups(p: Player): (SkillId | null)[] {
    const W = this.cfg.weaponSlots, sec = new Set(W?.secondary ?? []), out: (SkillId | null)[] = Array(10).fill(null), spill: SkillId[] = [];
    const put = (w: SkillId, a: number) => { for (let i = a; i < a + 5; i++) if (!out[i]) { out[i] = w; return true; } return false; };
    for (const w of p.slots) { if (!p.skills[w].learned) continue; if (!put(w, sec.has(w) ? 5 : 0)) spill.push(w); }
    for (const w of spill) put(w, sec.has(w) ? 0 : 5);
    return out;
  }
  /** next weapon after "from" in a group that has ammo for a shot (null if no other one) */
  private nextInGroup(p: Player, list: SkillId[], from: Weapon): SkillId | null {
    const i0 = list.indexOf(from as SkillId);
    for (let k = 1; k <= list.length; k++) { const w = list[(i0 + k + list.length) % list.length]; if (w !== from && !this.isEmpty(p, w)) return w; }
    return null;
  }
  /** next weapon in order rake → asp → cran → cab that is available (skills: ready). */
  nextAvailable(p: Player, from: Weapon, skipRake: boolean): Weapon {
    const i0 = WEAPONS.indexOf(from);
    for (let k = 1; k <= WEAPONS.length; k++) {
      const w = WEAPONS[(i0 + k) % WEAPONS.length];
      if (w === 'rake') { if (!skipRake) return 'rake'; continue; }
      if (w !== from && this.isReady(p, w)) return w;
    }
    return 'rake';
  }

  // ---------- main update ----------
  /** co-op host (25.11.2026): lag compensation, set by the network code. Moves the animals back to where a guest saw them
   *  while that guest's attacks are worked out and returns the function that undoes it. null in solo. */
  rewindFor: ((p: Player) => (() => void) | null) | null = null;
  update(rdt: number) {
    // pauses are eased: the game slows to a stop / speeds up again instead of jumping
    this.tickShop(rdt);
    if (this.rsMode) this.tickFieldWeapons(rdt); // 30.11.2026 also while paused (e.g. right after planting in the seed window)
    const want = this.phase === 'play' && !this.paused && !this.tutPause && !this.shopPause && !this.rsPause ? 1 : 0, T = Math.max(.01, this.cfg.transitions?.slow ?? .5);
    this.ramp = want ? Math.min(1, this.ramp + rdt / T) : Math.max(0, this.ramp - rdt / T);
    const scale = this.ramp * this.ramp * (3 - 2 * this.ramp);
    if (scale <= 0) return;
    const dt = rdt * scale;
    this.time += dt;
    if (this.sb) for (const p of this.players) { for (const id of SKILLS) p.ammo[id] = 9999; p.hp = this.cfg.player.hp; } // test room: endless ammo, full health
    for (const p of this.players) { const back = this.rewindFor?.(p); this.updatePlayer(p, dt); back?.(); }
    if (this.rsMode) { this.tickResearch(dt); this.tickChest(dt); this.tickOrbs(dt); this.tickMycDrain(dt); this.tickMycel(); this.tickShrooms(dt); this.pickShrooms(dt); this.tickCompost(dt); this.tickRummage(dt); this.tickBld(dt); }
    this.updateMerchant(dt);
    this.updateClouds(dt); this.updateBaits(dt);
    this.tickIce(dt);
    // fields
    for (const f of this.fields) {
      if (this.iceOn) { f.shake = Math.max(0, f.shake - dt); continue; } // 29.11.2026 frozen ground: nothing grows, no auto harvest, buildings stand still
      this.tickPoison(f, dt, d => this.hurtField(f, d));
      if (f.tilledT > 0) { f.tilledT -= dt; this.tillHeal(f, dt); if (f.tilledT <= 0) f.tilledBy = -1; }
      if (isBuilding(f.type)) this.tickBuilding(f, dt);
      else if (f.alive) { this.growField(f, dt * this.prodMult(f) * this.hpF(f), dt); if (f.myc) this.autoHarvest(f, dt); }
      f.shake = Math.max(0, f.shake - dt);
    }
    // fruit
    this.mergeT -= dt; if (this.mergeT <= 0) { this.mergeT = this.cfg.fruit.mergeCheck; this.mergeFruit(); }
    for (let i = this.merges.length - 1; i >= 0; i--) {
      const mg = this.merges[i]; mg.t -= dt; if (mg.t > 0) continue; this.merges.splice(i, 1);
      const ot = mg.type, fr = this.spawnFruit(ot, mg.tier, mg.x, .3, mg.z, mg.x, mg.z, mg.src); fr.vx = fr.vz = 0; fr.vy = 3;
      this.emit({ k: 'merge', x: r2(mg.x), z: r2(mg.z), t: FRUITS.indexOf(ot) });
    }
    const PL = this.cfg.player;
    for (let i = this.fruits.length - 1; i >= 0; i--) {
      const fr = this.fruits[i];
      if (fr.state === 'fly') {
        fr.vy -= 9.8 * dt; fr.x += fr.vx * dt; fr.y += fr.vy * dt; fr.z += fr.vz * dt;
        if (fr.gy !== undefined) { if (fr.y <= fr.gy && fr.vy < 0) { fr.y = fr.gy; fr.vx = fr.vy = fr.vz = 0; const [lx, , lz] = fr.lx !== undefined ? [fr.lx, 0, fr.lz!] : eggSlot(fr.sk!, this.cfg.buildings.hens.stack || 4), f = this.fields.find(q => q.slot === fr.src); fr.x = (f?.x ?? 0) + lx; fr.z = (f?.z ?? 0) + lz; fr.state = 'ground'; } }
        else if (fr.y <= fr.r && fr.vy < 0) { if (fr.bounce < 1) { fr.vy *= -.32; fr.vx *= .4; fr.vz *= .4; fr.bounce++; fr.y = fr.r; } else { fr.y = fr.r; fr.state = 'ground'; } }
      } else if (fr.state === 'ground') {
        let best: Player | null = null, bd = 1e9;
        for (const p of this.players) if (p.alive) { const d = dist(fr, p); if (d < bd) { bd = d; best = p; } }
        if (best) {
          if (bd < PL.pickupRadius + fr.tier * PL.pickupPerTier) {
            if (fr.sk !== undefined) { // egg pyramid: the whole stack is taken, top egg first
              const st = this.fruits.filter(x => x.src === fr.src && x.sk !== undefined && x.state === 'ground').sort((a, b) => b.sk! - a.sk!);
              st.forEach((x, k) => { x.state = 'collect'; x.ct = -k * .035; x.fx = x.x; x.fy = x.y; x.fz = x.z; x.collector = best; });
            } else { fr.state = 'collect'; fr.ct = 0; fr.fx = fr.x; fr.fy = fr.y; fr.fz = fr.z; fr.collector = best; }
          }
          else if (fr.sk === undefined && bd < PL.magnetRadius && this.cfg.plants[fr.type]?.magnet !== false) { fr.x += (best.x - fr.x) / bd * PL.magnetSpeed * dt; fr.z += (best.z - fr.z) / bd * PL.magnetSpeed * dt; }
        }
      } else if (fr.state === 'collect') {
        const p = fr.collector!; fr.ct += dt; const k = Math.max(0, Math.min(1, fr.ct / .14));
        fr.x = fr.fx + (p.x - fr.fx) * k; fr.y = fr.fy + (.9 - fr.fy) * k; fr.z = fr.fz + (p.z - fr.fz) * k;
        if (k >= 1) { this.fruits.splice(i, 1); if (this.players.includes(p)) this.collectFruit(fr, p); }
      } else if (fr.state === 'merge') {
        fr.mt += dt; const k = Math.min(1, fr.mt / .25); fr.x += (fr.tx - fr.x) * k * .5; fr.z += (fr.tz - fr.z) * k * .5; fr.y = fr.r + Math.sin(k * Math.PI) * .4;
        if (k >= 1) this.fruits.splice(i, 1);
      }
    }
    // enemies
    if (this.sb) { if (!this.sb.freeze) this.sbUpdate(dt); } else { this.tickTutTarget(); this.waves(dt); }
    const CH = this.sb ? null : chasmLayout(this.cfg);
    this.tickRifts();
    for (const e of [...this.enemies]) if (!e.dead) {
      if (e.rise !== undefined && e.rs) { // 29.11.2026 climbing up out of the ground: stands still on its path from below to the edge
        e.rise -= dt; const E = this.cfg.chasms?.emerge, f = E ? clamp(1 - e.rise / E.rise, 0, 1) : 1, g = f * f * (3 - 2 * f);
        e.x = e.rs[0] + (e.rs[2] - e.rs[0]) * g; e.z = e.rs[1] + (e.rs[3] - e.rs[1]) * g; e.walk += dt * 3;
        if (e.rise <= 0) { e.rise = undefined; e.rs = undefined; }
        continue;
      }
      if (this.sb?.freeze) this.frozenEnemy(e, dt); else this.updateEnemy(e, dt); if (CH && !e.dead) chasmPush(CH, e, e.r);
    }
    const en = this.enemies;
    for (let i = 0; i < en.length; i++) for (let j = i + 1; j < en.length; j++) {
      const a = en[i], b = en[j]; if (this.inTree(a) || this.inTree(b)) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = hypot(dx, dz), m = a.r + b.r;
      if (d < m && d > .001) { const k = (m - d) / d * .5; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
    }
    if (this.walls.length) for (const e of this.enemies) if (!e.dead) this.wallCollide(e, dt); // 25.11.2026 Steinkohle: solid for animals (not toads)
    if (this.sacks.length) { this.tickSacks(dt); for (const e of this.enemies) if (!e.dead) this.sackCollide(e, dt); } // 26.11.2026 Mehlsäcke: solid, self repair
    // burning pools (Kimchi)
    for (let i = this.pools.length - 1; i >= 0; i--) {
      const pl = this.pools[i]; pl.t -= dt; pl.tickT -= dt;
      while (pl.tickT <= 1e-6 && pl.ticks > 0) {
        pl.ticks--;
        pl.tickT += pl.iv;
        for (const e of [...this.enemies]) if (!e.dead && hypot(e.x - pl.x, e.z - pl.z) < pl.r + e.r * .5) {
          if (pl.fire) { this.ignite(e, pl.fire, 1); e.burnSum += pl.dmg; this.hurtEnemy(e, pl.dmg, { silent: true, dot: true, src: 'chili' }); } // Kimchi: burning pool
        }
      }
      if (pl.ticks <= 0 || pl.t < -.1) this.pools.splice(i, 1);
    }
    this.updateProjs(dt);
    this.updateCombos(dt);
    this.updateBerryBombs(dt);
    this.updateFrostArrows(dt);
    this.updateEarthRifts(dt);
  }
  private updateProjs(dt: number) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i]; const step = Math.min(pr.speed * dt, pr.left);
      const ax = pr.x, az = pr.z; let done = false; const hits: [number, Enemy][] = [];
      if (pr.kind === 'ball') this.ballTick(pr, dt);
      if (pr.kind !== 'shock') for (const e of this.enemies) { // Shockgun berries fly through enemies
        if (e.dead || pr.hit.has(e)) continue;
        const ex = e.x - ax, ez = e.z - az; const tp = clamp(ex * pr.dx + ez * pr.dz, 0, step);
        if (hypot(e.x - (ax + pr.dx * tp), e.z - (az + pr.dz * tp)) < e.r + pr.w && !this.airborne(e)) hits.push([tp, e]);
      }
      hits.sort((a, b) => a[0] - b[0]);
      for (const [, e] of hits) {
        pr.hit.add(e);
        const DF = this.cfg.enemies[e.type];
        if (DF.deflect && DF.deflectKinds?.includes(pr.kind) && Math.random() < DF.deflect) { // 25.11.2026 sheep wool: half the berries / grains bounce off (no damage, no debuff)
          this.emit({ k: 'imm', x: r2(e.x), z: r2(e.z) }); this.burst(e.x, .5, e.z, 0xf4f0e6, 4, 1.6, .06, .25);
          done = true; break;
        }
        if (pr.kind === 'asp') {
          this.hurtEnemy(e, pr.dmg, { color: 'g', src: 'asp', phys: true }); this.burst(e.x, .4, e.z, 0x9cff60, 6, 2, .1, .3); this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: 0 });
          if (pr.pierceLeft > 0) { pr.pierceLeft--; pr.dmg *= pr.pf; } else { done = true; break; }
        } else if (pr.kind === 'ball') {
          this.ballHit(pr, e); done = true; break;
        } else if (pr.kind === 'pea' || pr.kind === 'wshot') { // 25.11.2026 Erbse (one big hit) / Weizen-Schrot (grain pellet, no debuff)
          this.hurtEnemy(e, pr.dmg, { color: 'w', src: pr.kind === 'pea' ? 'pea' : 'wheat', phys: true, punch: pr.kind === 'pea' });
          this.juiceHit(pr.po, pr.kind === 'pea' ? 'pea' : 'wshot', e, pr.dmg); // 29.11.2026 Saftpresse
          this.burst(e.x, .45, e.z, pr.kind === 'pea' ? 0x8fd050 : 0xe8c060, pr.kind === 'pea' ? 10 : 4, 1.8, pr.kind === 'pea' ? .1 : .06, .3); this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: pr.kind === 'pea' ? 4 : 5 });
          if (pr.pierceLeft > 0) { pr.pierceLeft--; pr.dmg *= pr.pf; continue; }
          done = true; break;
        } else if (pr.kind === 'wheat') { // grain: small physical hit
          // 10 hits/s: no number per grain, the damage is summed up and shown every .35 s
          const d0 = e.hp; this.hurtEnemy(e, pr.dmg, { color: 'w', src: 'wheat', phys: true, silent: true, dot: true }); e.flash = .06;
          e.gs = (e.gs ?? 0) + Math.max(0, d0 - e.hp); if (this.time - (e.gt ?? -9) >= .35 || e.dead) { if (e.gs > 0) this.num(e.x, e.z, e.gs, 'w'); e.gs = 0; e.gt = this.time; }
          this.burst(e.x, .45, e.z, 0xe8c060, 3, 1.4, .05, .2);
          done = true; break;
        } else if (pr.kind === 'black') { // blackberry: thorn bind (and one neighbour)
          this.hurtEnemy(e, pr.dmg, { color: 't', src: 'black', phys: true });
          this.thornBind(e);
          this.burst(e.x, .4, e.z, 0x5a2a6a, 7, 1.5, .1, .35); this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: 1 });
          if (pr.pierceLeft > 0) { pr.pierceLeft--; continue; }
          done = true; break;
        } else if (pr.kind === 'blue') { // blueberry: freezes the animal solid for a moment (no bleeding, no popping)
          this.hurtEnemy(e, pr.dmg, { color: 'p', src: 'blue', phys: true });
          if (!e.boss) { e.frz = Math.max(e.frz, this.cfg.skills.blue.freeze * this.juiceF('blue')); this.emit({ k: 'freeze', x: r2(e.x), z: r2(e.z) }); }
          this.burst(e.x, .4, e.z, 0x9ad8ff, 8, 1.6, .1, .4); this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: 1 });
          if (pr.pierceLeft > 0) { pr.pierceLeft--; continue; }
          done = true; break;
        } else if (pr.kind !== 'cran') {
          if (this.comboHit(pr, e)) { done = true; break; }
        } else {
          this.hurtEnemy(e, pr.dmg, { bleed: true, color: 'p', src: 'cran', phys: true });
          this.emit({ k: 'decal', x: r2(e.x), z: r2(e.z), c: 0x7a0a14, r: r2(rand(.08, .16)), l: 5, op: .7 });
          this.burst(e.x, .35, e.z, 0xff2040, 5, 1.5, .1, .3, { g: 5 }); this.emit({ k: 'impact', x: r2(e.x), z: r2(e.z), c: 1 });
          if (pr.pierceLeft > 0) { pr.pierceLeft--; continue; } // pierce upgrade: this berry flies on through one enemy
          done = true; break;
        }
      }
      pr.x = ax + pr.dx * step; pr.z = az + pr.dz * step; pr.left -= step;
      if (pr.kind === 'cran' || pr.kind === 'blue' || pr.kind === 'black' || pr.kind === 'hot' || pr.kind === 'shock' || pr.kind === 'wshot') { const k = 1 - pr.left / pr.total; pr.y = .75 * (1 - k) + Math.sin(k * Math.PI) * .25 + .03; }
      if (pr.kind === 'rocket' && pr.left > 1e-4) { pr.speed += 30 * dt; } // rocket picks up speed
      if (!done && pr.left <= 1e-4) {
        done = true;
        if (pr.kind === 'cran' && pr.mine > 0) {
          this.mines.push({ id: this.nid++, x: pr.x, z: pr.z, dmg: pr.dmg * pr.mine, t: this.cfg.skills.cran.splashDelay }); // missed: lies, then pops
        } else if (pr.kind === 'ball') this.burst(pr.x, pr.y, pr.z, 0xfff0a0, 10, 1.6, .08, .3); // fizzles out
        else if (pr.kind === 'blue') this.burst(pr.x, .1, pr.z, 0x4a64f0, 4, .8, .06, .3);
        else if (pr.kind === 'wheat' || pr.kind === 'wshot') { if (Math.random() < .3) this.burst(pr.x, .1, pr.z, 0xd8b050, 2, .6, .04, .25); }
        else if (pr.kind === 'pea') this.burst(pr.x, .1, pr.z, 0x7ac943, 5, .9, .07, .3);
        else this.comboLand(pr);
      }
      if (done) this.projs.splice(i, 1);
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i]; b.t += dt; const k = Math.min(1, b.t / b.flight);
      b.x = b.fx + (b.tx - b.fx) * k; b.z = b.fz + (b.tz - b.fz) * k; b.y = b.fy + (.14 - b.fy) * k + Math.sin(k * Math.PI) * (b.kind === 'egg' ? .55 : b.mini ? .6 : 1.4);
      if (b.kind === 'cole' && b.t >= b.flight) { // time bomb: ticks faster and faster
        b.tickT = (b.tickT ?? 0) - dt;
        if (b.tickT <= 0) { const k = clamp((b.t - b.flight) / Math.max(.01, b.fuse - b.flight), 0, 1); b.tickT = .34 * (1 - k) + .05; this.emit({ k: 'tick', x: r2(b.tx), z: r2(b.tz), f: r2(k) }); }
      }
      if (b.mine && b.t >= b.flight) { // cabbage mine: goes off as soon as an animal steps on it
        const R = this.cfg.skills.cab.mineTrigger ?? .45;
        if (this.enemies.some(e => !e.dead && !this.airborne(e) && !this.inTree(e) && dist(e, b) < R + e.r)) { this.bombs.splice(i, 1); this.explode(b); }
        else if (b.t >= b.fuse) { this.bombs.splice(i, 1); this.burst(b.x, .2, b.z, 0x6fbf3a, 8, 1, .1, .4); } // rotted away: falls apart quietly
        continue;
      }
      if (b.t >= b.fuse) { this.bombs.splice(i, 1); if (b.kind === 'cab') this.explode(b); else if (b.kind === 'egg') this.eggBurst(b); else this.comboExplode(b); }
    }
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const mn = this.mines[i];
      if (mn.fl && mn.fl > 0) { mn.fl -= dt; continue; } // scattered berry still in the air
      mn.t -= dt;
      if (mn.t > 0) continue;
      const C = this.cfg.skills.cran, mr = mn.r ?? C.splashRadius;
      for (const e of [...this.enemies]) if (!e.dead && !this.airborne(e) && dist(e, mn) < mr + e.r * .5) {
        this.hurtEnemy(e, mn.dmg, { color: 'p', src: 'cran', bleed: mn.bleed });
        if (mn.fire) this.ignite(e, mn.fire, mn.fire.n);
      }
      this.emit({ k: 'berryPop', x: r2(mn.x), z: r2(mn.z), r: mr, f: mn.fire ? 1 : 0 });
      this.snd('berryPop');
      this.mines.splice(i, 1);
    }
  }
  gameOver() { if (this.phase === 'over') return; this.phase = 'over'; this.emit({ k: 'over' }); }

  // ---------- level-up offers ----------
  offers(p: Player): Offer[] {
    // short explanation line under upgrade values (names.hints): full key, then the part after "_", then the part before
    const out = this.drawOffers(p), H = this.cfg.names.hints || {};
    for (const o of out) if (!o.wp) { const [k0, k1] = o.key.split('_'); const h = H[o.key] ?? H[k1] ?? H[k0]; if (h) o.hint = h; }
    return out;
  }
  /** Werkstatt pool (23.11.2026): weapon upgrades (normal ideas) and weapon unlocks / combos (golden ideas) */
  upgradePool(p: Player): { normal: (Offer & { w: number })[]; golden: Offer[] } {
    const N = this.cfg.names, U = this.cfg.upgrades, PL = this.cfg.plants;
    const pool: (Offer & { w: number })[] = [], prio: Offer[] = [], learn: (Offer & { w: number })[] = [];
    // guaranteed openers: 1st level-up = new field, 2nd level-up = its weapon (or rake upgrades)
    const first = !!U.firstUpgradeNewField && this.lvRound === 1, second = !!U.secondUpgradeWeapon && this.lvRound === 2;
    const nf = (n: number, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
    // combo weapons: both weapons with unlockUpgrades upgrades each -> big unlock card (before everything else)
    for (const cid of this.comboReady(p)) {
      const C = this.CB.list[cid], m = p.skills[C.main], cs = this.comboStats({ ...m, combo: cid, partner: p.skills[C.sub] });
      const lines = [`{dmg} ${nf(cs.dmg, cs.dmg < 10 ? 1 : 0)}${cs.count > 1 && cid !== 'cole' && cid !== 'cabboom' ? ' × ' + cs.count : ''}`, cs.radius > 0 && cid !== 'lance' ? `{radius} ${nf(cs.radius, 1)} m` : `{range} ${nf(cs.range, 1)} m`, `{cd} ${nf(cs.cd, 2)} s`, `${nf(cs.cost * cs.shots)} {${C.main}}`];
      prio.push({ key: 'combo_' + cid, cat: 'skill', pic: 'combo_' + cid, title: N.combos?.[cid] ?? cid, lines, wp: C.main, fx: N.comboFx?.[cid], combo: cid });
    }
    for (const id of SKILLS) {
      const s = p.skills[id]; if (isBerry(id)) continue; // berries are shotgun ammo, no weapons of their own (23.11.2026)
      const src = SOURCE_OF[id], srcFull = !!src && SKILLS.filter(k => p.skills[k].learned).length >= this.maxWeapons;
      // 24.11.2026 (Basti): a weapon is only offered once its field / building (weaponNeeds) is unlocked AND built
      if (this.weaponReady(id) && !srcFull && !s.learned && !s.merged && (src || !this.closedType(p, id as FruitType)) && (second || src || p.collected[id] >= (PL[id as FruitType]?.unlockAt || 0))) {
        // weapon unlock card: every stat as an icon chip, special effect named briefly
        const st = this.stats(id, s), C = this.cfg.skills, ammo = `${nf(st.cost * st.shots)} {${id}}`;
        const lines = id === 'chili' ? [`{dmg} ${nf(st.dmg, 1)}`, `{fire} ${nf(C.chili.burnDamage * st.dmgPct, 1)} × ${C.chili.burnStacks}`, `{range} ${nf(st.range, 1)} m`, `{sweep} ${nf(st.sweep)}°`, `{arc} ${nf(st.cone)}°`, `${nf(st.cost / st.cd)} {chili} / s`]
          : id === 'cab' ? [`{dmg} ${nf(st.dmg)}`, `{radius} ${nf(st.range * 100)} cm`, `{cd} ${nf(st.cd, 2)} s`, ammo]
          : id === 'sling' ? [`{dmg} ${nf(st.dmg)}`, `{radius} ${nf(st.blast * 100)} cm`, `{cd} ${nf(st.cd, 2)} s`, `{range} ${nf(st.range, 1)} m`, `${nf(st.cost)} {egg}`]
          : id === 'pan' ? [`{range} ${nf(C.pan.throw, 1)} m`, `{radius} ${nf(st.range, 1)} m`, `{cd} ${nf(st.cd, 2)} s`, `${nf(st.eat, 1)} s / {fegg}`, `${nf(st.cost)} {fegg}`]
          : [`{dmg} ${nf(st.dmg)}`, `{range} ${nf(st.range, 1)} m`, `{cd} ${nf(st.cd, 2)} s`, ammo, ...(id === 'asp' ? [`{pierce} ${st.pierce}`] : id === 'lemon' ? [`{chain} ${nf(C.lemon.chainRadius, 1)} m`] : [])];
        // 23.11.2026: unlock card is no longer forced every level-up (it blocked all weapon upgrades while you did not want it): weighted draw instead
        learn.push({ key: 'learn_' + id, cat: 'skill', w: U.learnWeight ?? 4, pic: 'skill_' + id, title: N.skills[id], lines, wp: id, fx: N.effects?.[id] });
      }
    }
    for (const id of SKILLS) {
      const s = p.skills[id]; if (!s.learned) continue;
      if (s.combo) { this.comboCards(p, id, s, pool, nf); continue; }
      const a = this.stats(id, s);
      const mk = (key: string, mut: (x: SkillState) => void, line: (b: SkillStats) => string) => {
        const s2 = { ...s }; mut(s2); const b = this.stats(id, s2);
        pool.push({ key, cat: 'skill', w: 1, pic: 'skill_' + id, title: N.skills[id], lines: [line(b)] });
      };
      if (id === 'pan') { // Spiegeleischleuder: no damage, only faster / wider lure / longer eating
        mk('pan_cd', x => x.lvCd++, b => `{cd} ${nf(a.cd, 2)} → ${nf(b.cd, 2)} s`);
        mk('pan_rng', x => x.lvRange++, b => `{radius} ${nf(a.range, 1)} → ${nf(b.range, 1)} m`);
        mk('pan_eat', x => x.lvDmg++, b => `{fegg} ${nf(a.eat, 1)} → ${nf(b.eat, 1)} s`);
        continue;
      }
      if (id === 'sling') { // Eierschleuder: damage, cooldown, burst radius
        mk('sling_dmg', x => x.lvDmg++, b => `{dmg} ${nf(a.dmg, 1)} → ${nf(b.dmg, 1)}`);
        mk('sling_cd', x => x.lvCd++, b => `{cd} ${nf(a.cd, 2)} → ${nf(b.cd, 2)} s`);
        mk('sling_rad', x => x.lvRange++, b => `{radius} ${nf(a.blast * 100)} → ${nf(b.blast * 100)} cm`);
        continue;
      }
      mk(id + '_dmg', x => x.lvDmg++, b => id === 'chili' ? `{dmg} ${nf(a.dmg, 1)} → ${nf(b.dmg, 1)} · {fire} ${nf(this.cfg.skills.chili.burnDamage * a.dmgPct, 1)} → ${nf(this.cfg.skills.chili.burnDamage * b.dmgPct, 1)}` : `{dmg} ${nf(a.dmg, 1)} → ${nf(b.dmg, 1)}`);
      mk(id + '_rng', x => x.lvRange++, b => id === 'cab' ? `{radius} ${nf(a.range * 100)} → ${nf(b.range * 100)} cm` : id === 'lemon' ? `{radius} ${nf(a.ballR * 200)} → ${nf(b.ballR * 200)} cm` : `{range} ${nf(a.range, 1)} → ${nf(b.range, 1)} m`);
      if (id !== 'chili' && id !== 'wheat') mk(id + '_cd', x => x.lvCd++, b => `{cd} ${nf(a.cd, 2)} → ${nf(b.cd, 2)} s`); // flamethrower: fixed 8 chilis/s; Körner-MP: fixed 10 grains/s
      if (id === 'wheat' && (s.durLv ?? 0) < (U.wheatDuration?.maxLevel || 5)) mk('wheat_dur', x => x.durLv = (x.durLv ?? 0) + 1, b => `{heat} ${nf(a.dur, 1)} → ${nf(b.dur, 1)} s`);
      if (id === 'chili') {
        // "circle": sweep + cone grow together; from 360 deg the flame spins (U/s = turns per second)
        if (!a.sweepMax) {
          const b = this.chiliGeom(s.sweepLv + 1), card = (l1: string, l2: string) => pool.push({ key: 'chili_sweep', cat: 'skill', w: 1, pic: 'skill_chili', title: N.skills.chili, lines: [l1, l2] });
          if (!a.circle) card(`{sweep} ${nf(a.sweep)}° → ${nf(b.sweep)}°`, `{arc} ${nf(a.cone)}° → ${nf(b.cone)}°`);
          else card(`{arc} ${nf(a.cone)}° → ${nf(b.cone)}°`, `{spin} ${nf(a.spin / 360, 1)} → ${nf(b.spin / 360, 1)} U/s`);
        }
        const T = this.cfg.upgrades.chiliTick;
        if (a.tick > T.min + 1e-6) mk('chili_tick', x => x.tickLv++, b => `{fire} {cd} ${nf(a.tick, 2)} → ${nf(b.tick, 2)} s`);
      }
      if (id === 'asp') {
        // [[...]] = golden increase on the card
        if (s.pierce < PIERCE_ALL) mk('asp_pierce', x => this.pierceUp(x), b => `{pierce} ${a.pierce} → ${b.pierce >= PIERCE_ALL ? 'alle' : b.pierce}`);
        if (s.pierceBonus < (U.aspPierceBonus.maxLevel || 5)) { const b = this.stats('asp', { ...s, pierceBonus: s.pierceBonus + 1 }); pool.push({ key: 'asp_pb', cat: 'skill', w: 1, pic: 'skill_asp', title: N.skills.asp, lines: ['Piercing Damage', `{pierce} ${nf(a.pf * 100)} % [[+${nf((b.pf - a.pf) * 100)} %]]`] }); }
        if (s.salvoLv < U.aspSalvo.shots.length) mk('asp_salvo', x => x.salvoLv++, b => `{pellet} ${a.shots} → ${b.shots}`);
        if (s.sizeLv < (U.aspSize.maxLevel || 4)) mk('asp_size', x => x.sizeLv++, b => `{size} ${nf(a.size * 100)} % [[+${nf((b.size - a.size) * 100)} %]]`);
      }
      if (isGun(id)) {
        if (s.extraPel < (U.cranPellets.maxLevel || 5)) mk(id + '_pel', x => x.extraPel++, b => `{pellet} ${a.pellets} [[+${b.pellets - a.pellets}]]`);
        if (s.cranPierceLv < (U.cranPierce.maxLevel || 5) && a.cranPierce < 1) mk(id + '_pierce', x => x.cranPierceLv++, b => `{pierce} ${nf(a.cranPierce * 100)} % [[+${nf((b.cranPierce - a.cranPierce) * 100)} %]]`);
        if (id === 'cran' && s.mineLv < (U.cranSplash.maxLevel || 5) && a.splash < 1) mk('cran_mine', x => x.mineLv++, b => `{mine} ${nf(a.splash * 100)} % [[+${nf((b.splash - a.splash) * 100)} %]]`);
      }
      if (id === 'lemon') {
        if (s.tgtLv < (U.lemonTargets.maxLevel || 5)) mk('lemon_tgt', x => x.tgtLv++, b => `{chain} ${a.chains} [[+${b.chains - a.chains}]]`);
        if (s.xferLv < (U.lemonTransfer.maxLevel || 5) && a.chainReturn < 1) { const b = this.stats('lemon', { ...s, xferLv: s.xferLv + 1 }); pool.push({ key: 'lemon_xfer', cat: 'skill', w: 1, pic: 'skill_lemon', title: N.skills.lemon, lines: ['Rückblitz', `{chain} ${nf(a.chainReturn * 100)} % [[+${nf((b.chainReturn - a.chainReturn) * 100)} %]]`] }); }
        if (s.effLv < (U.lemonEfficiency.maxLevel || 5) && a.chainDmg < 1) { const b = this.stats('lemon', { ...s, effLv: s.effLv + 1 }); pool.push({ key: 'lemon_eff', cat: 'skill', w: 1, pic: 'skill_lemon', title: N.skills.lemon, lines: ['Schadenseffizienz', `{chain} ${nf(a.chainDmg * 100)} % [[+${nf((b.chainDmg - a.chainDmg) * 100)} %]]`] }); }
      }
      if (id === 'cab' && s.minis < (U.cabMini.maxLevel || 5)) mk('cab_mini', x => x.minis += U.cabMini.step, b => `{mini} ${a.minis} → ${b.minis}`);
      if (id === 'cab' && s.gasLv < (U.cabGas.maxLevel || 5)) { const b = this.stats('cab', { ...s, gasLv: s.gasLv + 1 }); pool.push({ key: 'cab_gas', cat: 'skill', w: 1, pic: 'skill_cab', title: N.skills.cab, lines: ['Kohlgas', `{poison} ${nf(a.gas * 100)} % [[+${nf((b.gas - a.gas) * 100)} %]]`] }); }
      if (id === 'cab' && s.poisLv < (U.cabPoison.maxLevel || 5)) { const b = this.stats('cab', { ...s, poisLv: s.poisLv + 1 }); pool.push({ key: 'cab_pois', cat: 'skill', w: 1, pic: 'skill_cab', title: N.skills.cab, lines: ['Poison Damage', `{poison} ${nf(a.poisonMul * 100)} % [[+${nf((b.poisonMul - a.poisonMul) * 100)} %]]`] }); }
    }
    // starting weapon (rake) upgrades: always available, no limit
    { const RL = p.rakeLv, RS = this.rakeStats(p), mkR = (key: string, line: string) => pool.push({ key, cat: 'skill', w: p.slots.some(id => p.skills[id as SkillId]?.learned) ? (U.rakeWeight ?? 1) : 1, pic: 'skill_rake', title: N.skills.rake, lines: [line] });
      const nx = { ...p, rakeLv: { ...RL } } as Player;
      nx.rakeLv = { ...RL, dia: RL.dia + 1 }; mkR('rake_dia', `{radius} ${nf(RS.dia * 100)} → ${nf(this.rakeStats(nx).dia * 100)} cm`);
      nx.rakeLv = { ...RL, rng: RL.rng + 1 }; mkR('rake_rng', `{range} ${nf(RS.range * 100)} → ${nf(this.rakeStats(nx).range * 100)} cm`);
      nx.rakeLv = { ...RL, dmg: RL.dmg + 1 }; mkR('rake_dmg', `{dmg} ${nf(RS.dmg, 1)} → ${nf(this.rakeStats(nx).dmg, 1)}`);
      nx.rakeLv = { ...RL, cd: RL.cd + 1 }; if (U.rakeSpeed) mkR('rake_cd', `{cd} ${nf(RS.cd, 2)} → ${nf(this.rakeStats(nx).cd, 2)} s`); }
    for (const o of pool) o.w *= 1 + U.repeatWeight * (p.taken[o.key] || 0);
    void first; void second; void PL;
    return { normal: pool, golden: [...prio, ...learn.map(({ w, ...o }) => { void w; return o; })] };
  }
  // ---------- Werkstatt (23.11.2026) ----------
  /** the bench of one pause: werkstatt.slots normal ideas (weapon upgrades, cost 1) + one golden idea (cost 2):
   *  unlock the well, learn a weapon (Mehlsack once a mill stands), else a double upgrade ("Meisterstück") */
  genShop(p: Player) {
    const WS = this.cfg.werkstatt; if (!WS) { p.shop = null; return; }
    const N = this.cfg.names, H = WS.names || {}, { normal, golden } = this.upgradePool(p), out: Offer[] = [];
    const draw = (from: (Offer & { w: number })[]): Offer | null => {
      if (!from.length) return null;
      const tot = from.reduce((a, o) => a + o.w, 0); let r = Math.random() * tot, k = 0;
      for (; k < from.length - 1; k++) { r -= from[k].w; if (r <= 0) break; }
      const { w, ...o } = from.splice(k, 1)[0]; void w; return o;
    };
    const head = (key: string) => { const [a, b] = key.split('_'); return a === 'learn' ? H.learn ?? '' : H[b] ?? H[a] ?? ''; };
    // 24.11.2026 (Basti): the bench holds only upgrades of weapons the player already has (cost 1); at most ONE weapon,
    // always on the golden spot (cost 2). First Werkstatt (Level 5): Flammenwerfer or Kohlmine first (firstLearn), if its field stands.
    for (let k = 0; k < WS.slots; k++) { const o = draw(normal); if (!o) break; out.push({ ...o, hd: head(o.key), cost: WS.cost }); }
    const pickOne = <T,>(a: T[]) => a.length ? a[Math.floor(Math.random() * a.length)] : null;
    const first = this.shopTier <= 1 ? golden.filter(o => (WS.firstLearn ?? []).some(id => o.key === 'learn_' + id)) : [];
    const gold: Offer[] = [];
    if (!first.length && WS.golden.includes('well') && !this.wellOpen && this.cfg.buildings.well?.cropBonus) {
      const B = this.cfg.buildings.well.cropBonus!;
      gold.push({ key: 'gold_well', cat: 'field', pic: 'field_well', title: N.fields.well ?? 'Brunnen', hd: H.well ?? '', lines: [`{sprout} +${Math.round(B[0] * 100)} %`, B.map(b => Math.round(b * 100)).join(' · ') + ' %'] });
    }
    if (WS.golden.includes('learn')) for (const o of (first.length ? first : golden)) gold.push({ ...o, hd: head(o.key) });
    let g: Offer | null = pickOne(gold);
    if (g) g = { ...g, hd: head(g.key) || g.hd };
    if (!g) { const o = draw(normal); if (o) g = { ...o, key: 'x2_' + o.key, hd: H.x2 ?? '', x2: 1 }; }
    if (g) out.push({ ...g, cost: WS.goldenCost, gold: 1 });
    p.shop = out;
  }
  /** price of the next reroll (24.11.2026: 1 idea, +1 for every reroll during this visit) */
  rerollCost(p: Player) { const M = this.cfg.merchant; return (M?.rerollCost ?? 1) + p.rerolls * (M?.rerollStep ?? 1); }
  /** new offers for every card not bought yet (bought cards stay) */
  reroll(id: number) {
    const p = this.player(id); if (!p || !p.shopOpen || !p.shop) return;
    const c = this.rerollCost(p); if (p.ideas < c || !p.shop.some(o => !o.sold)) return;
    const old = p.shop; this.genShop(p); const nw = p.shop!;
    p.shop = nw.map((o, i) => old[i]?.sold ? old[i] : o);
    p.ideas -= c; p.rerolls++;
    this.emit({ k: 'reroll', p: p.id });
  }
  /** buy idea i of the bench (only while the Werkstatt is open) */
  buy(id: number, i: number) {
    const p = this.player(id); if (!p || !p.shopOpen || !p.shop) return;
    const o = p.shop[i], cost = o?.cost ?? 1; if (!o || o.sold || p.ideas < cost) return;
    p.ideas -= cost; o.sold = 1; p.taken[o.key] = (p.taken[o.key] || 0) + 1;
    if (o.key === 'gold_well') this.wellOpen = true;
    else if (o.key.startsWith('x2_')) { this.applyOffer(p, o.key.slice(3)); this.applyOffer(p, o.key.slice(3)); }
    else this.applyOffer(p, o.key);
    this.emit({ k: 'buy', p: p.id, i, g: o.gold ? 1 : 0 });
  }
  /** close the merchant's bench (opens again after walking away from him and coming back) */
  closeShop(id: number) { const p = this.player(id); if (!p || !p.shopOpen) return; p.shopOpen = false; p.shopLock = true; this.emit({ k: 'shopClose', p: p.id }); }
  /** everyone (alive) at the bench: the world stands still like during a level-up */
  /** solo: a tutorial explanation is open (24.11.2026) */
  tutPause = false;
  /** 28.11.2026 solo: the tutorial holds the countdown to wave 1 (29.11.2026: the whole tutorial, no attacks before it is over) */
  tutHold = false;
  /** 29.11.2026 solo tutorial "shoot" step: one harmless training animal near the player (gone again when false) */
  tutTarget = false;
  private tickTutTarget() {
    const tame = this.enemies.filter(e => e.tame && !e.dead);
    if (!this.tutTarget) { for (const e of tame) { e.tame = undefined; e.leave = this.cfg.waves.leaveTime ?? 3; e.target = null; } return; }
    if (tame.length) return;
    const p = this.players.find(q => q.alive); if (!p) return;
    const a = rand(-.5, .5), [x, z] = this.clampArena(p.x + Math.cos(a) * 6, p.z + Math.sin(a) * 6); // to the side: in view, not under the HUD
    const n0 = this.enemies.length; this.spawnEnemy('raccoon', a); const e = this.enemies[n0]; if (!e) return;
    this.waveSpawned--; e.x = x; e.z = z; e.cmax = 0; e.tame = { hx: x, hz: z, tx: x, tz: z };
  }
  get shopPause() { return !this.sb && this.players.some(p => p.shopOpen) && this.players.every(p => p.shopOpen || !p.alive); }
  /** merchant visits so far (the first one offers firstLearn) */
  shopTier = 0;
  /** Händler (24.11.2026): null = not here */
  merchant: Merchant | null = null;
  /** distance of a point to the merchant (his body, not the cart) */
  merchDist(x: number, z: number) { const m = this.merchant; return m ? hypot(x - m.x, z - m.z) : 1e9; }
  /** 24.11.2026: the bench opens when a player walks up to the ready merchant (talkRadius), closes when he leaves */
  private tickShop(dt: number) {
    void dt;
    const M = this.cfg.merchant, m = this.merchant; if (!M || this.sb) return;
    const ready = !!m && m.st === 1 && m.t >= M.reveal && this.phase === 'play' && !this.won; // first the tarp dissolves
    for (const p of this.players) {
      if (!ready) { if (p.shopOpen) { p.shopOpen = false; p.shopLock = true; this.emit({ k: 'shopClose', p: p.id }); } continue; }
      const d = this.merchDist(p.x, p.z);
      if (p.shopLock && d > M.talkRadius + .4) p.shopLock = false; // walked away after closing: may open again
      if (!p.shopOpen && !p.shopLock && p.alive && p.shop && d <= M.talkRadius) { p.shopOpen = true; this.emit({ k: 'shopOpen', p: p.id }); }
    }
  }
  private chasmOnRay(a: number, r0: number, r1: number) {
    const S = chasmLayout(this.cfg); for (let r = r0; r <= r1; r += .4) if (inChasm(S, Math.cos(a) * r, Math.sin(a) * r, 1.2)) return true; return false;
  }
  /** where the merchant stops: on the ray from the edge towards the centre, just before the first bed he would meet */
  private merchStop(a: number) {
    const ux = Math.cos(a), uz = Math.sin(a), H = hexR(this.cfg), M = this.cfg.merchant!;
    let r = (this.chestOn ? 1 : 0) + M.gap + 1;
    for (const f of this.fields) {
      if (!f.alive) continue; const sl = this.slots[f.slot]; if (sl.forest) continue;
      const along = sl.x * ux + sl.z * uz, side = Math.abs(-sl.x * uz + sl.z * ux);
      if (along > 0 && side < H + 1) r = Math.max(r, along + H * .9 + M.gap);
    }
    return Math.min(r, this.cfg.arena.radius - 4);
  }
  /** the merchant arrives (after a merchant wave): comes from the far side of the garden (top of the screen) */
  private merchArrive() {
    const M = this.cfg.merchant!; let best = { a: -Math.PI / 2, r: 1e9 };
    for (let k = 0; k < 9; k++) { // candidate directions over the upper half; prefers the one where he gets closest to the centre
      const a = -Math.PI / 2 + (k / 8 - .5) * M.arc * Math.PI / 180 + rand(-.05, .05), r = this.merchStop(a) + rand(0, .8);
      if (this.chasmOnRay(a, r, M.spawnRadius)) continue; // 29.11.2026 his cart does not drive through a Schlucht
      if (r < best.r) best = { a, r };
    }
    const R = M.spawnRadius, r = this.merchStop(best.a), ux = Math.cos(best.a), uz = Math.sin(best.a);
    this.merchant = { st: 0, x: ux * R, z: uz * R, face: Math.atan2(-ux, -uz), t: 0, sx: ux * R, sz: uz * R, tx: ux * r, tz: uz * r, from: R, to: r };
    for (const p of this.players) { this.genShop(p); p.shopLock = false; }
    this.shopTier = Math.floor(this.level / Math.max(1, M.everyLevels)); // several levels at once: still one visit
    for (const p of this.players) p.rerolls = 0;
    this.emit({ k: 'merchCome' });
    return M.delay + (R - r) / M.speed + M.stay;
  }
  /** moves the merchant, pushes players (and animals) out of him and his cart */
  private updateMerchant(dt: number) {
    const m = this.merchant, M = this.cfg.merchant; if (!m || !M) return;
    m.t += dt;
    if (m.st === 0) {
      const go = Math.max(0, m.t - M.delay) * M.speed, L = m.from - m.to, k = Math.min(1, go / Math.max(.01, L));
      m.x = m.sx + (m.tx - m.sx) * k; m.z = m.sz + (m.tz - m.sz) * k;
      if (k >= 1) { m.st = 1; m.t = 0; this.emit({ k: 'merchReady' }); }
    } else if (m.st === 2) { // turn round on the spot (the cart swings round behind him)
      const k = Math.min(1, m.t / M.turn), a0 = Math.atan2(-m.tx, -m.tz);
      m.face = a0 + Math.PI * (k * k * (3 - 2 * k));
      if (k >= 1) { m.st = 3; m.t = 0; }
    } else if (m.st === 3) {
      m.x += Math.sin(m.face) * M.leaveSpeed * dt; m.z += Math.cos(m.face) * M.leaveSpeed * dt;
      if (hypot(m.x, m.z) > M.spawnRadius + 1) { this.merchant = null; return; }
    }
    // solid: the merchant cannot be stopped, he pushes everyone out of his way
    const fx = Math.sin(m.face), fz = Math.cos(m.face);
    const push = (o: { x: number; z: number }, own: number) => {
      for (const [off, r] of MERCH_BODY) {
        const cx = m.x + fx * off, cz = m.z + fz * off, dx = o.x - cx, dz = o.z - cz, d = hypot(dx, dz), R = r + own;
        if (d < R) { const k = d > 1e-3 ? R / d : 0; o.x = d > 1e-3 ? cx + dx * k : cx + R; o.z = d > 1e-3 ? cz + dz * k : cz; }
      }
    };
    for (const p of this.players) if (p.alive) { push(p, .3); [p.x, p.z] = this.clampArena(p.x, p.z); }
    for (const e of this.enemies) if (!e.dead) push(e, .3);
  }
  /** level-up (23.11.2026): three hex fields out of the field pool (chosen start field + fieldPool.types; well once unlocked).
   *  Only types that can be built somewhere right now (free slot or a tile of that type below level 3, chain rules) */
  private drawOffers(p: Player): Offer[] {
    const FP = this.cfg.fieldPool, N = this.cfg.names, W = FP?.weights || {};
    // 24.11.2026: weapon fields (Chili, Kohl ...) come first as fields, from their minLevel on; the weapon follows in the Werkstatt
    const types: FruitType[] = [...this.startTypes, ...(FP?.types || [])].filter((t, i, a) => a.indexOf(t) === i && (t !== 'well' || this.wellOpen) && (this.startTypes.has(t) || this.level >= this.minLevelOf(t)));
    const pool = types.filter(t => this.placeSlots(t).length > 0).map(t => ({ t, w: (this.startTypes.has(t) ? W.start : W[t]) ?? 1 }));
    const out: Offer[] = [], n = FP?.offers ?? 3;
    while (out.length < n && pool.length) {
      const tot = pool.reduce((a, o) => a + o.w, 0); let r = Math.random() * tot, k = 0;
      for (; k < pool.length - 1; k++) { r -= pool[k].w; if (r <= 0) break; }
      const { t } = pool.splice(k, 1)[0];
      out.push({ key: 'tile_' + t, cat: 'field', pic: 'field_' + t, title: N.fields[t] ?? t, lines: [] });
    }
    const T = this.cfg.upgrades.herbalTea;
    while (out.length < n) out.push({ key: 'tea_' + out.length, cat: 'misc', pic: 'tea', title: N.tea, lines: [`{heart} +${T.playerHeal} · {fieldhp} +${T.fieldHeal}`] });
    void p;
    return out;
  }
  /** level-up cards of a combo weapon: damage / range / cooldown of the combo + the special upgrades it keeps */
  private comboCards(p: Player, id: SkillId, s: SkillState, pool: (Offer & { w: number })[], nf: (n: number, d?: number) => string) {
    const cid = s.combo as ComboId, C = this.CB.list[cid], U = this.cfg.upgrades, title = this.cfg.names.combos?.[cid] ?? cid, a = this.comboStats(s);
    const icon: [keyof ComboStats, string, number, string][] = [['dmg', '{dmg}', 1, ''], ['spikeDmg', '{dmg}', 1, ''], ['berryDmg', '{dmg}', 1, ''], ['count', '{pellet}', 0, ''], ['shots', '{pellet}', 0, ''], ['pierce', '{pierce}', 0, ''], ['pf', '{pierce}', 0, ' %'],
      ['radius', '{radius}', 1, ' m'], ['width', '{size}', 0, ' cm'], ['links', '{chain}', 0, ''], ['linkRange', '{chain}', 1, ' m'], ['shock', '{chain}', 0, ' %'], ['shockR', '{radius}', 0, ' cm'], ['minis', '{mini}', 0, ''], ['tick', '{fire} {cd}', 2, ' s'], ['shockTick', '{chain} {cd}', 2, ' s'], ['range', '{range}', 1, ' m'], ['cd', '{cd}', 2, ' s']];
    const show = (k: keyof ComboStats, v: number): number | string => k === 'pierce' && v >= PIERCE_ALL ? 'alle' : k === 'pf' || k === 'shock' ? v * 100 : k === 'width' || k === 'shockR' ? v * 100 : v;
    const card = (key: string, mut: (m: SkillState, u: SkillState) => void) => {
      const fmt = (v: number | string) => typeof v === 'string' ? v : nf(v, d);
      const m2 = { ...s }, u2 = { ...s.partner! }; m2.partner = u2; mut(m2, u2); const b = this.comboStats(m2);
      const diff = icon.find(([k]) => Math.abs((b[k] as number) - (a[k] as number)) > 1e-6); if (!diff) return;
      const [k, ic, d, unit] = diff;
      pool.push({ key, cat: 'skill', w: 1, pic: 'combo_' + cid, title, lines: [`${ic} ${fmt(show(k, a[k] as number))} → ${fmt(show(k, b[k] as number))}${unit}`] });
    };
    card(id + '_dmg', m => m.lvDmg++);
    card(id + '_rng', m => m.lvRange++);
    card(id + '_cd', m => m.lvCd++);
    const lim: Record<string, [string, number]> = { asp_pierce: ['pierce', PIERCE_ALL], asp_pb: ['pierceBonus', U.aspPierceBonus.maxLevel || 5], asp_size: ['sizeLv', U.aspSize.maxLevel || 4], cran_pel: ['extraPel', U.cranPellets.maxLevel || 5], cran_mine: ['mineLv', U.cranSplash.maxLevel || 5],
      cab_mini: ['minis', U.cabMini.maxLevel || 5], lemon_tgt: ['tgtLv', U.lemonTargets.maxLevel || 5], lemon_xfer: ['xferLv', U.lemonTransfer.maxLevel || 5], chili_sweep: ['sweepLv', 8], chili_tick: ['tickLv', 8] };
    for (const key of C.keep || []) {
      const [sk] = key.split('_') as [SkillId], L = lim[key]; if (!L) continue;
      const st = sk === C.main ? s : s.partner!; if ((st as any)[L[0]] >= L[1]) continue;
      card(key, (m, u) => { const t: any = sk === C.main ? m : u; if (key === 'asp_pierce') this.pierceUp(t); else t[L[0]] += key === 'cab_mini' ? U.cabMini.step : 1; });
    }
  }
  applyOffer(p: Player, key: string) {
    const U = this.cfg.upgrades;
    const [a, b] = key.split('_') as [string, string];
    const tea = () => { p.hp = Math.min(this.maxHp, p.hp + U.herbalTea.playerHeal); this.fields.forEach(f => f.alive && (f.hp = Math.min(f.maxHp, f.hp + U.herbalTea.fieldHeal))); };
    if (a === 'learn') { this.learn(p, b as SkillId); return; }
    if (a === 'combo') { this.mergeCombo(p, b as ComboId); return; }
    if (a === 'tile') { p.placing = b as FruitType; p.placeMode = 'any'; if (!this.placeSlots(p.placing).length) { p.placing = null; tea(); } return; }
    if (a === 'field' || a === 'new') { p.placing = b as FruitType; p.placeMode = 'new'; return; }
    if (a === 'up') { p.placing = b as FruitType; p.placeMode = 'stack'; return; }
    if (a === 'yield') { if (this.yieldLv[b as FruitType] < (U.doubleHarvest.maxLevel || 6)) this.yieldLv[b as FruitType]++; else tea(); return; }
    if (a === 'tea') { tea(); return; }
    if (a === 'rake') { if (b === 'rng') p.rakeLv.rng++; else if (b === 'dmg') p.rakeLv.dmg++; else if (b === 'dia') p.rakeLv.dia++; else if (b === 'cd') p.rakeLv.cd++; return; }
    if (a === 'care') { this.tillHealLv++; return; }
    const s = p.skills[a as SkillId];
    switch (key) {
      case 'asp_dmg': case 'cran_dmg': case 'cab_dmg': case 'lemon_dmg': case 'blue_dmg': s.lvDmg++; break;
      case 'asp_rng': case 'cran_rng': case 'cab_rng': case 'lemon_rng': case 'blue_rng': s.lvRange++; break;
      case 'asp_cd': case 'cran_cd': case 'cab_cd': case 'lemon_cd': case 'blue_cd': s.lvCd++; break;
      case 'blue_pel': s.extraPel++; break;
      case 'blue_pierce': s.cranPierceLv++; break;
      case 'flour_dmg': s.lvDmg++; break;
      case 'flour_rng': s.lvRange++; break;
      case 'flour_cd': s.lvCd++; break;
      case 'pan_cd': s.lvCd++; break;
      case 'sling_dmg': s.lvDmg++; break;
      case 'sling_cd': s.lvCd++; break;
      case 'sling_rad': s.lvRange++; break;
      case 'pan_rng': s.lvRange++; break;
      case 'pan_eat': s.lvDmg++; break;
      case 'lemon_tgt': s.tgtLv++; break;
      case 'lemon_xfer': s.xferLv++; break;
      case 'lemon_eff': s.effLv++; break;
      case 'chili_dmg': s.lvDmg++; break;
      case 'chili_rng': s.lvRange++; break;
      case 'chili_cd': s.lvCd++; break;
      case 'chili_sweep': s.sweepLv++; break;
      case 'chili_tick': s.tickLv++; break;
      case 'asp_pierce': this.pierceUp(s); break;
      case 'asp_pb': s.pierceBonus++; break;
      case 'asp_size': s.sizeLv++; break;
      case 'asp_salvo': s.salvoLv++; break;
      case 'cran_pel': s.extraPel++; break;
      case 'cran_pierce': s.cranPierceLv++; break;
      case 'cran_mine': s.mineLv++; break;
      case 'cab_mini': s.minis += U.cabMini.step; break;
      case 'cab_gas': s.gasLv++; break;
      case 'cab_pois': s.poisLv++; break;
      case 'sack_hp': s.lvDmg++; break;   // 26.11.2026 Mehlsäcke: +HP per stack
      case 'sack_heal': s.lvRange++; break; // ... self repair per minute
      case 'sack_cost': s.lvCd++; break;  // ... one flour less per stack
      case 'wall_hp': s.lvDmg++; break;   // Steinkohle: +HP per post
      default: if (s) { // 26.11.2026 Techtree: the common upgrades of every other weapon (pea_dmg, wshot_pel ...)
        if (b === 'dmg') s.lvDmg++; else if (b === 'rng') s.lvRange++; else if (b === 'cd') s.lvCd++; else if (b === 'pel') s.extraPel++; else if (b === 'pierce') s.cranPierceLv++; else if (b === 'dur') s.durLv = (s.durLv ?? 0) + 1;
      }
    }
  }

  // ---------- 25.11.2026 Werkbank-Techtree: research at the bench ----------
  /** the world stands still while a pickup popup is open (anyone), or while everyone (alive) has the techtree panel / the merchant open */
  get rsPause() {
    if (!this.rsMode) return false; const P = this.players;
    return P.some(p => p.rsUi === 2) || (P.some(p => p.rsUi === 1) && P.every(p => p.rsUi > 0 || p.shopOpen || !p.alive));
  }
  /** the Werkbank as a solid circle (centre of its hex slot), null without research */
  benchCircle(): { x: number; z: number; r: number } | null {
    if (!this.rsMode || this.benchSlot < 0) return null;
    const s = this.slots[this.benchSlot]; return { x: s.x, z: s.z, r: this.cfg.research!.bench.radius };
  }
  /** s of work the next idea costs now (whole team) */
  rsCost() { return researchCost(this.cfg, this.rs, this.n); }
  /** 26.11.2026 s of work one node costs now (upgrades: cheaper, growing along their chain) */
  rsCostOf(id: string | null) { return nodeCost(this.cfg, this.rs, id, this.n); }
  /** may this player hammer at the bench now: an idea is chosen and not complete, he is close to the bench, no research UI open */
  canWork(p: Player) {
    const b = this.benchCircle(); if (!b || !p.alive || !this.rs.cur || this.rs.ready || p.rsUi || this.phase !== 'play') return false;
    return hypot(p.x - b.x, p.z - b.z) <= this.cfg.research!.bench.work;
  }
  /** every working player adds his s of work; complete -> ready (waits at the bench). Walking into the bench opens the popup (ready idea)
   *  or the techtree panel (nothing chosen); after closing, the player has to walk away before it opens again */
  private tickResearch(dt: number) {
    const R = this.cfg.research!, b = this.benchCircle(), st = this.rs; if (!b) return;
    const n = this.players.filter(p => p.alive && p.benchWork).length;
    if (n && st.cur && !st.ready) {
      st.work[st.cur] = (st.work[st.cur] ?? 0) + dt * n;
      if (st.work[st.cur] >= this.rsCostOf(st.cur)) { st.ready = true; this.emit({ k: 'rsReady', n: rIndex(this.cfg, st.cur) }); this.sfx('research.ready', b.x, b.z); }
    }
    // 29.11.2026 (Basti) a researched field / building is finished on its own: it waits in rsPend until a player builds it (Bauen button, ghost)
    if (st.cur && st.ready) { const nd = rNode(this.cfg, st.cur); if (nd && isPlaceNode(nd) && !this.players.some(p => p.rsUi === 2)) this.autoFinish(nd); }
    for (const p of this.players) {
      const d = hypot(p.x - b.x, p.z - b.z) - b.r;
      if (d > R.bench.touch + .4) p.rsLock = 0;
      if (!p.alive || p.rsUi || p.rsPlace || d > R.bench.touch || this.phase !== 'play') continue;
      if (st.ready && st.cur && !(p.rsLock & 2) && !this.players.some(q => q.rsUi === 2)) { p.rsUi = 2; p.rsLock |= 2; this.emit({ k: 'rsPopup', p: p.id, n: rIndex(this.cfg, st.cur) }); this.sfx('research.pickup', b.x, b.z); }
      // 29.11.2026 (Basti) no more choosing by walking into the bench: the idea is chosen in the techtree panel only (bulb button / key)
    }
  }
  /** techtree panel: choose the idea to research (node id or index; only available ones). Progress of every node is kept. Closes the panel. */
  chooseResearch(id: number, node: string | number) {
    const p = this.player(id); if (!p || !this.rsMode || p.rsUi !== 1 || p.pn) return false;
    const nid = typeof node === 'number' ? rNodes(this.cfg)[node]?.id : node;
    if (!nid || !nodeAvailable(this.cfg, this.rs, nid)) return false;
    const nd = rNode(this.cfg, nid);
    if (nd?.kind === 'battery' && !this.rs.bp) { // 29.11.2026 Myzellenbatterie: its Myzel is paid once when it is started
      const c = this.cfg.mycel?.battery?.cost ?? 0; if (this.mycStock + 1e-6 < c) return false;
      this.mycStock = Math.max(0, this.mycStock - c); this.rs.bp = true;
    }
    this.rs.cur = nid; this.rs.ready = (this.rs.work[nid] ?? 0) >= this.rsCostOf(nid);
    p.rsUi = 0; p.rsLock |= 1; p.rsFert = false;
    this.emit({ k: 'rsChoose', p: p.id, n: rIndex(this.cfg, nid) });
    return true;
  }
  /** pickup popup "Fertigstellen": unlocks the finished idea. Field -> this player places it right away (phase 'lvl', place());
   *  weapon -> every player learns it with research.weaponShots shots of ammo; Forschungstempo -> +1 level. Then the panel opens (next idea). */
  finishIdea(id: number) {
    const p = this.player(id), st = this.rs; if (!p || !this.rsMode || p.rsUi !== 2 || !st.ready || !st.cur) return false;
    const node = rNode(this.cfg, st.cur); if (!node) return false;
    const R = this.cfg.research!, idx = rIndex(this.cfg, node.id);
    st.cur = null; st.ready = false; st.work[node.id] = 0;
    st.n += nodeCount(this.cfg, node);
    if (node.kind === 'speed') st.speedLv++;
    else if (node.kind === 'battery') { st.bp = false; this.mycPend++; this.mycBy = p.id; } // 29.11.2026 Myzellenbatterie -> place it (field or chest)
    else if (!st.done.includes(node.id)) st.done.push(node.id);
    p.rsUi = node.kind === 'battery' ? 0 : 1;
    if (node.kind === 'weapon' && node.ref) for (const q of this.players) this.giveWeapon(q, node.ref as SkillId, R.weaponShots ?? 10);
    if (node.kind === 'upgrade' && node.ref) this.rsUpgrade(node.ref); // 26.11.2026 weapon upgrade for the whole team
    if (isPlaceNode(node) && node.ref) this.rsPend.push(node.ref as FruitType); // 29.11.2026 built later with the Bauen button
    this.emit({ k: 'rsDone', p: p.id, n: idx }); // 26.11.2026 no extra sound here: the button already plays ui.ideaClaim
    return true;
  }
  /** 29.11.2026 a researched field / building is complete: unlocked without the pickup popup, then waits to be built (rsPend) */
  private autoFinish(node: ResearchNode) {
    const st = this.rs, b = this.benchCircle();
    st.cur = null; st.ready = false; st.work[node.id] = 0; st.n += nodeCount(this.cfg, node);
    if (!st.done.includes(node.id)) st.done.push(node.id);
    if (node.ref) this.rsPend.push(node.ref as FruitType);
    this.emit({ k: 'rsDone', p: -1, n: rIndex(this.cfg, node.id) });
    if (b) this.sfx('research.pickup', b.x, b.z);
  }
  /** 29.11.2026 how far from the player a field can be built (m, from the slot centre) */
  buildReach() { return this.cfg.research?.buildReach ?? hexR(this.cfg) * 2.6; }
  /** 29.11.2026 Bauen: the next researched field goes onto this slot (the ghost the player walked to); false = not there */
  buildAt(id: number, slot: number) {
    const p = this.player(id), t = this.rsPend[0], s = this.slots[slot];
    if (!p || !p.alive || !t || !s || this.phase !== 'play' || !this.slotOK(t, slot)) return false;
    if (hypot(p.x - s.x, p.z - s.z) > this.buildReach() + .5) return false; // a little slack for a guest's lag
    this.placeField(slot, t); this.rsPend.shift();
    this.emit({ k: 'rsPlaced', p: p.id, s: slot }); this.sfx('research.place', s.x, s.z);
    return true;
  }
  /** 26.11.2026 a researched weapon upgrade: every player gets it (the techtree is shared); Mehlsack HP raises the stacks already standing */
  private rsUpgrade(key: string) {
    if (key.startsWith('fld_')) { const t = key.slice(4) as FruitType; this.fieldLv[t] = (this.fieldLv[t] ?? 0) + 1; this.emit({ k: 'fieldUp', t: FRUITS.indexOf(t), lv: this.fieldLv[t] }); return; } // 26.11.2026 Feld-Upgrade (team-wide)
    for (const q of this.players) this.applyOffer(q, key);
    if (key === 'sack_hp') { const S = this.cfg.skills.sack; for (const k of this.sacks) { k.maxHp += S.hpStep; k.hp += S.hpStep; } }
    if (key === 'wall_hp') { const W = this.cfg.skills.wall; for (const w of this.walls) { w.maxHp += W.hpStep ?? 0; w.hp += W.hpStep ?? 0; } }
  }
  /** 26.11.2026 a researched field goes into the place mode for this player (phase 'lvl', everyone else waits) */
  private rsStartPlace(p: Player, t: FruitType) {
    if (!this.placeSlots(t).length) return false;
    p.placing = t; p.placeMode = 'any'; p.rsPlace = true; p.rsUi = 0;
    this.rsLvl = true; this.phase = 'lvl';
    for (const q of this.players) { q.offers = null; q.picked = q !== p; q.intent = { ...emptyIntent(), tapSeq: q.lastTap, cycle: q.lastCycle, berry: q.lastBerry }; for (const k of SKILLS) q.skills[k].firing = false; q.benchWork = false; q.chestWork = false; q.compWork = false; q.shWork = 0; }
    return true;
  }
  /** 26.11.2026 a player drops out (connection lost, left, game loaded): research UI closed; a field he was placing is not lost,
   *  it waits at the bench (rsPend) and goes into the place mode for the next player who walks into the Werkbank */
  rsDrop(id: number) {
    const p = this.player(id); if (!p || !this.rsMode) return;
    if (p.rsUi) this.closeResearch(id);
    p.benchWork = false; p.rsLock |= 3; // a figure left standing at the bench (waiting for a reconnect) does not take it again
    p.chestWork = false; p.compWork = false; p.shWork = 0; p.rsFert = false;
    if (p.rsPlace && p.placing) { this.rsPend.push(p.placing); p.rsPlace = false; p.placing = null; p.picked = true; if (this.phase === 'lvl') this.checkAllPicked(); }
    if (p.mycPlace) { p.mycPlace = false; p.picked = true; if (this.phase === 'lvl') this.checkAllPicked(); } // 26.11.2026 the Myzelle stays in mycPend
  }
  /** close the panel / popup (a popup closed without "Fertigstellen" keeps the idea ready at the bench); walk away to open it again */
  closeResearch(id: number) {
    const p = this.player(id); if (!p || !p.rsUi) return;
    p.rsLock |= p.rsUi === 2 ? 3 : 1; p.rsUi = 0; p.rsFert = false; p.pn = undefined; p.pnS = -1; this.emit({ k: 'rsClose', p: p.id });
  }
  /** open the techtree panel from anywhere (e.g. a HUD button), to look or to switch the idea */
  openResearch(id: number) {
    const p = this.player(id); if (!p || !this.rsMode || p.rsUi || p.rsPlace || this.phase !== 'play') return;
    p.rsUi = 1; p.pn = undefined; this.emit({ k: 'rsPanel', p: p.id });
  }
  /** cheat: research everything (fields go onto the nearest free slots, weapons to every player) */
  private researchAll() {
    const st = this.rs, A = this.cfg.cheats?.ammo ?? 100;
    for (const t of this.cfg.research?.trees ?? []) { if (!st.trees.includes(t.id)) st.trees.push(t.id); if (fertMode(this.cfg) && fertRecipe(this.cfg, t.id).length && fertLv(st, t.id) < 1) st.fert[t.id] = 1; } // 26.11.2026 all trees found, 27.11.2026 their fertilizer made
    for (const n of rNodes(this.cfg)) {
      if (isRepeat(n) || nodeDone(this.cfg, st, n.id)) continue;
      st.done.push(n.id); st.n += nodeCount(this.cfg, n); st.work[n.id] = 0; if (st.cur === n.id) { st.cur = null; st.ready = false; }
      if (n.kind === 'weapon' && n.ref) for (const q of this.players) { this.giveWeapon(q, n.ref as SkillId, 0); q.ammo[ammoPool(n.ref as SkillId)] = Math.max(q.ammo[ammoPool(n.ref as SkillId)], A); }
      if (n.kind === 'upgrade' && n.ref) this.rsUpgrade(n.ref);
      if (isPlaceNode(n) && n.ref) { const t = n.ref as FruitType, sl = this.placeSlots(t).sort((a, b) => hypot(this.slots[a].x, this.slots[a].z) - hypot(this.slots[b].x, this.slots[b].z))[0]; if (sl !== undefined) this.placeField(sl, t); }
    }
  }
  private cheatResearch(what: string, d: number) {
    const st = this.rs;
    if (what === 'speed') { st.speedLv = Math.max(0, st.speedLv + d); return; }
    if (d <= 0) return;
    if (what === 'all') { this.researchAll(); return; }
    if (what === 'next') { // the current idea (or the first available one) complete at once
      if (!st.cur) st.cur = rNodes(this.cfg).find(n => !isRepeat(n) && nodeAvailable(this.cfg, st, n.id))?.id ?? null;
      if (st.cur) { st.work[st.cur] = this.rsCostOf(st.cur); st.ready = true; }
    }
  }

  // ---------- 25.11.2026 Steinkohle (wall posts) ----------
  /** s between two posts: skills.wall.cooldown, or 0 = auto: linkDist x linkShare / sprint speed, so even sprinting leaves no gap */
  wallCd() {
    const W = this.cfg.skills.wall, P = this.cfg.player; if (!W) return 1;
    if (W.cooldown > 0) return W.cooldown;
    return Math.max(.03, W.linkDist * (W.linkShare ?? .9) / (P.speed * (P.sprint?.speed ?? 1)));
  }
  /** where this player's next post would go (just behind him), null if not allowed there: on a tile (field, chest, bench) or within minGap of a post */
  wallSpot(p: Player): [number, number] | null {
    const W = this.cfg.skills.wall, it = p.intent, ml = hypot(it.mx, it.mz);
    const dx = ml > .05 ? it.mx / ml : Math.sin(p.face), dz = ml > .05 ? it.mz / ml : Math.cos(p.face);
    const [x, z] = this.clampArena(p.x - dx * W.behind, p.z - dz * W.behind);
    const sl = slotAt(this.cfg, this.slots, x, z);
    if (sl >= 0) { const s = this.slots[sl], f = this.fieldAt(sl); if (s.chest || s.bench || (f && f.alive)) return null; }
    let near = false; this.wallsNear(x, z, W.minGap, w => { if (hypot(w.x - x, w.z - z) < W.minGap) near = true; });
    return near ? null : [x, z];
  }
  layWall(p: Player) {
    const at = this.wallSpot(p); if (!at) return;
    const W = this.cfg.skills.wall, hp = W.hp + (W.hpStep ?? 0) * p.skills.wall.lvDmg, w: WallPiece = { id: this.nid++, x: at[0], z: at[1], hp, maxHp: hp }; // 26.11.2026 + Techtree HP upgrade
    this.walls.push(w); this.wallDirty = true;
    while (this.walls.length > W.max) this.removeWall(this.walls[0], false); // the oldest one goes
    this.emit({ k: 'wallPut', p: p.id, i: w.id, x: r2(w.x), z: r2(w.z) }); this.sfx('weapons.wall', w.x, w.z);
  }
  /** post gone: broken by animals (wallBreak) or removed (oldest of too many / a tile built on it: wallGone) */
  removeWall(w: WallPiece, broken: boolean) {
    const i = this.walls.indexOf(w); if (i < 0) return;
    this.walls.splice(i, 1); this.wallDirty = true;
    this.emit({ k: broken ? 'wallBreak' : 'wallGone', i: w.id, x: r2(w.x), z: r2(w.z) });
    if (broken) { this.burst(w.x, .3, w.z, 0x3a3a3a, 16, 2, .14, .6, { g: 4 }); this.sfx('weapons.wallBreak', w.x, w.z); }
  }
  hurtWall(w: WallPiece, dmg: number) {
    w.hp -= dmg; this.num(w.x, w.z, dmg, 'f'); this.emit({ k: 'wallHit', i: w.id });
    if (w.hp <= 0) this.removeWall(w, true);
  }
  /** bounding box of all posts [minX, minZ, maxX, maxZ] (rebuilt with the grid) */
  private wallBox = [1e9, 1e9, -1e9, -1e9];
  private wallKey = (ix: number, iz: number) => (ix + 512) * 1024 + (iz + 512);
  /** spatial hash (1 m cells) + links (posts within linkDist), rebuilt only when posts come or go */
  private wallBuild() {
    if (!this.wallDirty && this.wallGrid instanceof Map) return;
    this.wallDirty = false; this.wallGrid = new Map(); this.wallLinks = new Map();
    const B = this.wallBox; B[0] = B[1] = 1e9; B[2] = B[3] = -1e9;
    for (const w of this.walls) { B[0] = Math.min(B[0], w.x); B[1] = Math.min(B[1], w.z); B[2] = Math.max(B[2], w.x); B[3] = Math.max(B[3], w.z); }
    for (const w of this.walls) { const k = this.wallKey(Math.floor(w.x), Math.floor(w.z)); const c = this.wallGrid.get(k); if (c) c.push(w); else this.wallGrid.set(k, [w]); }
    const L = this.cfg.skills.wall.linkDist;
    for (const w of this.walls) { const ln: WallPiece[] = []; this.wallsNear(w.x, w.z, L, o => { if (o !== w && hypot(o.x - w.x, o.z - w.z) <= L) ln.push(o); }); this.wallLinks.set(w.id, ln); }
  }
  /** every post whose cell touches the square x +- r, z +- r */
  wallsNear(x: number, z: number, r: number, cb: (w: WallPiece) => void) {
    if (!this.walls.length) return; this.wallBuild();
    const B = this.wallBox; if (x + r < B[0] - 1 || x - r > B[2] + 1 || z + r < B[1] - 1 || z - r > B[3] + 1) return; // 26.11.2026 far from every post: no cell lookups
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), z0 = Math.floor(z - r), z1 = Math.floor(z + r);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const c = this.wallGrid.get(this.wallKey(ix, iz)); if (c) for (const w of c) cb(w); }
  }
  /** walking direction past the posts ahead: once a post blocks the way, the animal keeps to one side (tangential) until the way is free */
  private wallAvoid(e: Enemy, vx: number, vz: number, d: number): [number, number] {
    const R = this.cfg.skills.wall.radius, look = Math.min(d, e.r + R + 1), clear = e.r + R + .05;
    let hit = false, sideSum = 0, nearest = 1e9;
    this.wallsNear(e.x + vx * look * .5, e.z + vz * look * .5, look * .5 + R + e.r, w => {
      const ox = w.x - e.x, oz = w.z - e.z, ahead = ox * vx + oz * vz; if (ahead < -R * .5 || ahead > look + R) return;
      const side = -ox * vz + oz * vx; if (Math.abs(side) > clear) return;
      hit = true; sideSum += side; nearest = Math.min(nearest, ahead);
    });
    if (!hit) { e.wSide = 0; return [vx, vz]; }
    if (!e.wSide) e.wSide = sideSum > .05 ? -1 : sideSum < -.05 ? 1 : (e.id % 2 ? 1 : -1); // obstacle on the left -> go right and the other way round
    const k = clamp(1 - nearest / Math.max(.1, look), .35, 1), nx = -vz * e.wSide, nz = vx * e.wSide;
    const ax = vx * (1 - k) + nx * k * 1.3, az = vz * (1 - k) + nz * k * 1.3, l = hypot(ax, az) || 1;
    return [ax / l, az / l];
  }
  /** posts and the links between them are solid for animals (toads hop over); stuck at it for stuckTime s, or the post right between it and a
   *  close target (blockRange) -> it attacks that post (wallAttack) */
  private wallCollide(e: Enemy, dt: number) {
    e.wTouch = 0;
    if (e.type === 'toad' || this.inTree(e)) return;
    const W = this.cfg.skills.wall, R = W.radius, Rs = R * .8;
    let touch: WallPiece | null = null, td = 1e9;
    this.wallsNear(e.x, e.z, e.r + R + W.linkDist, w => {
      const dx = e.x - w.x, dz = e.z - w.z, dd = hypot(dx, dz), m = e.r + R;
      if (dd < m) { if (dd > 1e-3) { e.x = w.x + dx * m / dd; e.z = w.z + dz * m / dd; } else e.x = w.x + m; if (dd < td) { td = dd; touch = w; } }
      for (const o of this.wallLinks.get(w.id) ?? []) {
        if (o.id < w.id) continue; // every link once
        const sx = o.x - w.x, sz = o.z - w.z, L2 = sx * sx + sz * sz || 1, t = clamp(((e.x - w.x) * sx + (e.z - w.z) * sz) / L2, 0, 1);
        const cx = w.x + sx * t, cz = w.z + sz * t, ex = e.x - cx, ez = e.z - cz, de = hypot(ex, ez), m2 = e.r + Rs;
        if (de < m2 && de > 1e-3) { e.x = cx + ex * m2 / de; e.z = cz + ez * m2 / de; const nw = t < .5 ? w : o, nd = hypot(e.x - nw.x, e.z - nw.z); if (nd < td) { td = nd; touch = nw; } }
      }
    });
    const tw = touch as WallPiece | null;
    if (!tw) { e.wT = Math.max(0, (e.wT ?? 0) - dt); if (!e.wT) e.wD = undefined; return; }
    e.wTouch = tw.id;
    if (e.wAtk || e.leave > 0 || e.fleeing) return;
    const tp = this.targetPos(e.target); if (!tp) return;
    const dT = dist(e, tp);
    if (e.wD === undefined || dT < e.wD - .3) { e.wD = dT; e.wT = 0; } else e.wT = (e.wT ?? 0) + dt;
    const ux = tp.x - e.x, uz = tp.z - e.z, ul = hypot(ux, uz) || 1, ox = tw.x - e.x, oz = tw.z - e.z, ahead = (ox * ux + oz * uz) / ul;
    const inWay = dT < W.blockRange && ahead > 0 && ahead < dT && Math.abs(-ox * uz / ul + oz * ux / ul) < R + e.r;
    if ((e.wT ?? 0) >= W.stuckTime || inWay) { e.wAtk = tw.id; e.atkT = Math.min(e.atkT, .3); }
  }
  /** hacks at the post until it breaks (melee damage like on fields); false = nothing (left) to attack */
  private wallAttack(e: Enemy, dt: number) {
    const W = this.cfg.skills.wall, E = this.cfg.enemies, w = this.walls.find(x => x.id === e.wAtk);
    if (!w || e.leave > 0 || e.fleeing || e.type === 'toad' || hypot(w.x - e.x, w.z - e.z) > e.r + W.radius + .4) { e.wAtk = 0; e.wT = 0; e.wD = undefined; return false; }
    e.face = Math.atan2(w.x - e.x, w.z - e.z); e.atkT -= dt;
    if (e.atkT <= 0) { e.atkT = E.meleeInterval; e.lunge = .2; this.sfx(e.type + '.fieldAttack', e.x, e.z); this.hurtWall(w, E.meleeDamage * e.dmgMul); }
    return true;
  }

  // ---------- 26.11.2026 Mehlsäcke (stacks of three flour sacks on free tile edges) ----------
  /** a slot with something on it: field / building (also wilted), chest, Werkbank */
  builtSlot = (i: number) => !!this.slots[i] && (!!this.slots[i].chest || !!this.slots[i].bench || this.fields.some(f => f.slot === i));
  private sackKeys() { return new Set(this.sacks.map(k => k.key)); }
  /** the free edge this player would put sacks on now (in front of him, within skills.sack.reach), null = none */
  sackEdge(p: Player): Edge | null {
    if (this.sacks.length >= (this.cfg.skills.sack?.max ?? 200)) return null;
    return sackSpot(this.cfg, this.slots, this.builtSlot, this.sackKeys(), p.x, p.z, Math.sin(p.face), Math.cos(p.face));
  }
  /** stats of the team's sacks (upgrades are shared, the best player's levels count) */
  sackStats() {
    const S = this.cfg.skills.sack, lv = (k: 'lvDmg' | 'lvRange') => Math.max(0, ...this.players.map(p => p.skills.sack?.[k] ?? 0));
    return { hp: S.hp + S.hpStep * lv('lvDmg'), repair: S.repairStep * lv('lvRange') / 60 };
  }
  laySack(p: Player) {
    const e = this.sackEdge(p); if (!e) return;
    const hp = this.sackStats().hp;
    const k: SackStack = { id: this.nid++, a: e.a, b: e.b, key: edgeKey(e.mx, e.mz), x1: e.x1, z1: e.z1, x2: e.x2, z2: e.z2, mx: e.mx, mz: e.mz, ang: e.ang, hp, maxHp: hp };
    this.sacks.push(k);
    this.emit({ k: 'sackPut', p: p.id, i: k.id, x: r2(k.mx), z: r2(k.mz) }); this.sfx('weapons.sack', k.mx, k.mz);
    this.burst(k.mx, .3, k.mz, 0xf4eee0, 14, 1.4, .12, .6, { g: 2 });
  }
  removeSack(k: SackStack, broken: boolean) {
    const i = this.sacks.indexOf(k); if (i < 0) return;
    this.sacks.splice(i, 1);
    this.emit({ k: broken ? 'sackBreak' : 'sackGone', i: k.id, x: r2(k.mx), z: r2(k.mz) });
    if (broken) { this.burst(k.mx, .4, k.mz, 0xf6f1e6, 30, 2.4, .2, .9, { g: 1 }); this.sfx('weapons.sackBreak', k.mx, k.mz); }
  }
  hurtSack(k: SackStack, dmg: number) {
    k.hp -= dmg; this.num(k.mx, k.mz, dmg, 'f'); this.emit({ k: 'sackHit', i: k.id });
    if (k.hp <= 0) this.removeSack(k, true);
  }
  /** self repair (Techtree upgrade): HP per minute */
  private tickSacks(dt: number) {
    const r = this.sackStats().repair; if (r <= 0) return;
    for (const k of this.sacks) if (k.hp < k.maxHp) k.hp = Math.min(k.maxHp, k.hp + r * dt);
  }
  /** blocked by sacks: everyone but hopping toads (and squirrels in their tree); animals running off with loot or leaving get through */
  private sackSolid(e: Enemy) { return e.type !== 'toad' && !this.inTree(e) && !e.fleeing && !(e.leave > 0); }
  /** walking direction along the sacks ahead (like wallAvoid): once a stack blocks the way, the animal follows it to one side */
  private sackAvoid(e: Enemy, vx: number, vz: number, d: number): [number, number] {
    const T = this.cfg.skills.sack.thick, look = Math.min(d, e.r + T + 1);
    let hit: SackStack | null = null, nearest = 1e9;
    for (const k of this.sacks) {
      if (Math.abs(k.mx - e.x) > look + 1.6 || Math.abs(k.mz - e.z) > look + 1.6) continue;
      for (let s = .25; s <= 1.001; s += .25) { // a few points along the way ahead
        const px = e.x + vx * look * s, pz = e.z + vz * look * s, [dd] = segDist(px, pz, k.x1, k.z1, k.x2, k.z2);
        if (dd < e.r + T) { if (look * s < nearest) { nearest = look * s; hit = k; } break; }
      }
    }
    if (!hit) { e.sSide = 0; return [vx, vz]; }
    const sx = hit.x2 - hit.x1, sz = hit.z2 - hit.z1, sl = hypot(sx, sz) || 1, ux = sx / sl, uz = sz / sl;
    if (!e.sSide) { const dot = ux * vx + uz * vz; e.sSide = dot > .05 ? 1 : dot < -.05 ? -1 : (e.id % 2 ? 1 : -1); }
    const k = clamp(1 - nearest / Math.max(.1, look), .4, 1), ax = vx * (1 - k) + ux * e.sSide * k * 1.3, az = vz * (1 - k) + uz * e.sSide * k * 1.3, l = hypot(ax, az) || 1;
    return [ax / l, az / l];
  }
  /** the stacks are solid lines; stuck at one for stuckTime s, or it lies between the animal and a close target -> gnaw at it */
  private sackCollide(e: Enemy, dt: number) {
    if (!this.sackSolid(e)) return;
    const S = this.cfg.skills.sack, T = S.thick;
    let touch: SackStack | null = null, td = 1e9;
    for (const k of this.sacks) {
      if (Math.abs(k.mx - e.x) > 1.6 || Math.abs(k.mz - e.z) > 1.6) continue;
      const [dd, cx, cz] = segDist(e.x, e.z, k.x1, k.z1, k.x2, k.z2), m = e.r + T;
      if (dd < m) {
        if (dd > 1e-3) { e.x = cx + (e.x - cx) * m / dd; e.z = cz + (e.z - cz) * m / dd; }
        else { const nx = -(k.z2 - k.z1), nz = k.x2 - k.x1, nl = hypot(nx, nz) || 1; e.x = cx + nx / nl * m; e.z = cz + nz / nl * m; }
        if (dd < td) { td = dd; touch = k; }
      }
    }
    const tk = touch as SackStack | null;
    if (!tk) { e.sT = Math.max(0, (e.sT ?? 0) - dt); if (!e.sT) e.sD = undefined; return; }
    if (e.sAtk || e.wAtk) return;
    const tp = this.targetPos(e.target); if (!tp) return;
    const dT = dist(e, tp);
    if (e.sD === undefined || dT < e.sD - .3) { e.sD = dT; e.sT = 0; } else e.sT = (e.sT ?? 0) + dt;
    // the stack between the animal and its close target: the line animal -> target crosses the sack line
    const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    const inWay = dT < S.blockRange && cross(e.x, e.z, tp.x, tp.z, tk.x1, tk.z1) * cross(e.x, e.z, tp.x, tp.z, tk.x2, tk.z2) <= 0 && cross(tk.x1, tk.z1, tk.x2, tk.z2, e.x, e.z) * cross(tk.x1, tk.z1, tk.x2, tk.z2, tp.x, tp.z) <= 0;
    if ((e.sT ?? 0) >= S.stuckTime || inWay) { e.sAtk = tk.id; e.atkT = Math.min(e.atkT, .3); }
  }
  /** gnaws at the stack until it breaks (melee damage like on fields); false = nothing (left) to gnaw at */
  private sackAttack(e: Enemy, dt: number) {
    const S = this.cfg.skills.sack, E = this.cfg.enemies, k = this.sacks.find(x => x.id === e.sAtk);
    if (!k || !this.sackSolid(e) || segDist(e.x, e.z, k.x1, k.z1, k.x2, k.z2)[0] > e.r + S.thick + .4) { e.sAtk = 0; e.sT = 0; e.sD = undefined; return false; }
    const [, cx, cz] = segDist(e.x, e.z, k.x1, k.z1, k.x2, k.z2);
    e.face = Math.atan2(cx - e.x, cz - e.z); e.atkT -= dt;
    if (e.atkT <= 0) { e.atkT = E.meleeInterval; e.lunge = .2; this.sfx(e.type + '.fieldAttack', e.x, e.z); this.hurtSack(k, E.meleeDamage * e.dmgMul); }
    return true;
  }

  // ---------- snapshot ----------
  snapshot(): Snap {
    const ev = this.events; this.events = [];
    const me: Record<number, Priv> = {};
    for (const p of this.players) {
      const st = SKILLS.map(id => this.stats(id, p.skills[id]));
      me[p.id] = {
        am: SKILLS.map(id => Math.floor(p.ammo[ammoPool(id)] + 1e-6)) /* 25.11.2026: shared pools (Weizen-Schrotflinte = wheat, Steinkohle = cabbage) */, ln: SKILLS.map(id => p.skills[id].learned ? 1 : 0),
        nd: st.map(s => s.need), co: st.map(s => s.cost), rg: st.map(s => r2(s.range)), cs: st.map(s => r2(s.cd / s.shots)), cd: SKILLS.map((id, i) => r2(p.skills[id].cdT / st[i].cd)),
        ac: WEAPONS.indexOf(p.active), sl: p.slots.map(w => SKILLS.indexOf(w)), gs: this.slotGroups(p).map(w => w ? SKILLS.indexOf(w) : -1), pa: WEAPONS.indexOf(p.prim), sa: WEAPONS.indexOf(p.sec), rk: r2(Math.max(0, p.rakeCd / this.rakeStats(p).cd)), rr: r2(this.rakeStats(p).range),
        of: p.offers, pk: p.picked ? 1 : 0, pc: p.placing ? FRUITS.indexOf(p.placing) : -1, pm: p.placeMode === 'any' ? 2 : p.placeMode === 'stack' ? 1 : 0, iv: FRUITS.map(t => Math.floor(p.inv[t] || 0)), nu: p.nuts,
        id: p.ideas, sh: p.shop, so: p.shopOpen ? 1 : 0, rc: this.rerollCost(p), rn: p.rerolls, ps: p.placing && p.placeMode === 'any' ? this.placeSlots(p.placing) : undefined,
        cb: SKILLS.map(id => p.skills[id].combo ? COMBOS.indexOf(p.skills[id].combo as ComboId) : -1),
        ro: this.rsMode ? p.rsUi : undefined, rf: p.rsFert && p.rsUi === 1 ? 1 : undefined,
        pn: p.pn && p.rsUi === 1 ? PANELS.indexOf(p.pn) + 1 : undefined, pS: p.pn === 'seed' && p.rsUi === 1 ? p.pnS : undefined, // 29.11.2026 building window
      };
      if (p.mycPlace) { const P = me[p.id]; P.my = 1; P.pc = FRUITS.indexOf(this.cfg.arena.startField?.type ?? 'pea'); P.pm = 2; P.ps = this.mycSlots(); } // 26.11.2026 placing a Myzelle: top-down view, crop fields with room
    }
    return {
      ch: this.chestOn ? this.enemies.filter(e => !e.dead && e.cs >= 0 && !e.fleeing && hypot(e.x - this.thiefPos(e.cs)[0], e.z - this.thiefPos(e.cs)[1]) < .2).length : undefined,
      mc: this.merchant ? [r2(this.merchant.x), r2(this.merchant.z), r2(this.merchant.face), this.merchant.st, r2(this.merchant.t), this.merchant.st === 1 ? r2(Math.max(0, this.waveT)) : 0] : undefined,
      t: r2(this.time), ph: this.phase, ts: r2(this.ramp), wv: this.wave, wn: this.cfg.waves.total, dh: r2(this.dayHour()), dc: this.cycleLen(), wp: this.wavePause ? 1 : 0, wt: r2(Math.max(0, this.wavePause ? this.waveT : this.waveEndAt - this.time)), won: this.won ? 1 : 0, lr: this.lvRound, lv: this.level, xp: Math.floor(this.xp), nx: this.need(this.level), ki: this.kills, cx: this.collectedXP, n: this.n, wb: r2(this.wellBonus()), wo: this.wellOpen ? 1 : 0, jc: this.cfg.juice ? BERRIES.flatMap(b => [Math.round(this.juice[b].w / this.cfg.juice!.fill * 1000) / 1000, this.juice[b].lv]) : undefined,
      pl: this.players.map(p => ({
        id: p.id, c: p.color, be: BERRIES.indexOf(p.berry), x: r2(p.x), z: r2(p.z), f: r2(p.face), hp: Math.ceil(p.hp), mhp: this.maxHp, sa: r2(p.sta), sx: p.staX ? 1 : 0, sh: Math.ceil(p.sh), ms: this.cfg.player.shield?.hp ?? 0, al: p.alive ? 1 : 0, st: p.stun > 0 ? 1 : 0,
        sw: p.swing > 0 ? r2(1 - p.swing / this.rakeTime(p)) : 0, sd: r2(p.swingDir), wk: r2(p.walk), rs: Math.ceil(p.respawnT), po: p.poison.length, fl: p.flash > 0 ? 1 : 0, ti: p.tillT > 0 ? r2(1 - p.tillT / (this.rakeTime(p) * 1.6)) : 0, rr: r2(this.rakeStats(p).range), ra: r2(this.rakeStats(p).dia),
        ...(() => { const fs = this.stats('chili', p.skills.chili); return { xb: (p.xbT > 0 || p.active === 'asp') && !p.skills.asp.combo ? 1 : 0, fo: p.flOn > 0 ? 1 : 0, fa: r2(p.flAng), fc: fs.cone, fw: fs.sweep, fr: r2(fs.range) } as const; })(),
        lw: this.equipped(p, 'lemon') && !p.skills.lemon.combo ? 1 : 0, aw: p.active === 'rake' || p.skills[p.active].combo ? 0 : WEAPONS.indexOf(p.active),
        ch: p.chW ? r2(this.chargeK(p)) : -1, // charging a throw
        ht: p.skills.wheat.heat ? r2(p.skills.wheat.heat) + (p.skills.wheat.hot ? 2 : 0) : undefined, // Körner-MP heat
        sp: p.spinT > 0 ? r2(1 - p.spinT / Math.max(.05, p.spinD)) : 0, sk: p.spinK === 'pan' ? 1 : 0, // Mehlsack / Bratpfanne spin progress 0..1
        // combo weapon in the hand: active weapon is a combo, or a combo fired just now
        cw: (() => { const ac = p.active !== 'rake' ? p.skills[p.active].combo : ''; const c = p.cwT > 0 && p.cwId ? p.cwId : ac; return c ? COMBOS.indexOf(c as ComboId) : -1; })(),
        // rake in the hand: active weapon is the rake and no other weapon fired just now, or a rake stroke is running
        dk: p.dk > 0 ? r2(p.dk) : undefined,
        rh: p.swing > 0 || (p.active === 'rake' && p.handT <= 0) ? 1 : 0,
        it: (p.thorn ?? 0) > 0 && p.alive ? 1 : undefined, // 29.11.2026 caught in thorns (earth boss)
        iz: (p.frz ?? 0) > 0 && p.alive ? r2(p.frz! / Math.max(.05, p.frzMax ?? 1)) : undefined, // 29.11.2026 frozen solid, share left
        bw: p.benchWork ? 1 : p.chestWork ? 2 : p.compWork ? 3 : undefined, pk: p.shWork ? 1 : undefined, ws: p.compWork && (p.wkS ?? -1) >= 0 ? p.wkS : undefined, // 28.11.2026 picking a mushroom (bends down) // 25.11.2026 hammering at the Werkbank, 26.11.2026 2 = at the chest
      })),
      // 29.11.2026 climbing up: [id, 0..1, ...]; open rifts: [id, x, z, angle, size, open 0..1]
      er: this.enemies.some(e => e.rise !== undefined) ? this.enemies.flatMap(e => e.rise !== undefined ? [e.id, r2(clamp(1 - e.rise / (this.cfg.chasms?.emerge?.rise || 1), 0, 1))] : []) : undefined,
      rq: this.rifts.length ? this.rifts.map(R => [R.id, r2(R.x), r2(R.z), r2(R.a), r2(R.size), r2(this.riftOpenF(R))]) : undefined,
      en: this.enemies.map(e => {
        let fl = 0, aux = 0, aux2 = 0;
        if (e.stun > 0) fl |= EF.stun; if (e.bleed > 0) fl |= EF.bleed; if (e.burn > 0) fl |= EF.burn; if (e.flash > 0) fl |= EF.flash;
        if (this.airborne(e)) fl |= EF.air; if (e.fleeing) fl |= EF.flee; if (e.lunge > 0) fl |= EF.lunge; if (e.leave > 0) { fl |= EF.leave; fl &= ~EF.flee; } if (e.elite) fl |= EF.elite;
        if (e.boss?.kind === 'frost') { // 29.11.2026 frost boss: 0 walk, 1 windup, 3 spin, 4 hail, 5 ice charge, 6 ram, 7 thaw; aux2 = progress of windup / charge
          const F = this.cfg.enemies.boss.frost!, S = e.boss; fl |= EF.boss;
          aux = ({ walk: 0, wind: 1, spin: 3, hail: 4, icec: 5, ram: 6, thaw: 7 } as Record<string, number>)[S.st] ?? 0;
          aux2 = S.st === 'wind' ? r2(clamp(1 - S.t / F.windup, 0, 1)) : S.st === 'icec' ? r2(clamp(1 - S.t / F.ice.charge, 0, 1)) : 0;
        } else if (e.boss?.kind === 'earth') { // 29.11.2026 earth boss: 0 walk, 1 windup (2 = tipping over before a roll), 3 rift, 4 summon, 6 roll, 7 rest
          const F = this.cfg.enemies.boss.earth!, S = e.boss; fl |= EF.boss;
          aux = S.st === 'wind' ? (S.atk === 2 ? 2 : 1) : ({ walk: 0, rift: 3, summon: 4, roll: 6, rest: 7 } as Record<string, number>)[S.st] ?? 0;
          aux2 = S.st === 'wind' ? r2(clamp(1 - S.t / (S.atk === 2 ? F.roll.tip : F.windup), 0, 1)) : 0;
        } else if (e.boss) { fl |= EF.boss; aux = e.boss.st === 'collect' ? 0 : e.boss.st === 'charge' ? 1 : 2; aux2 = e.boss.st === 'charge' ? r2(1 - e.boss.t / this.cfg.enemies.boss.chargeTime) : e.boss.atk; }
        if (e.hurtOnce || (e.shieldMax && e.shield < e.shieldMax)) fl |= EF.bar; if (e.shock > 0) fl |= EF.shock; if (e.pois > 0) { fl |= EF.poison; if (e.poisY) fl |= EF.sulfur; } if (e.frz > 0) fl |= EF.frozen; if (e.thorn > 0) fl |= EF.thorn;
        if (e.type === 'toad') { aux = r2(e.hop % 1); if (e.tongueT > 0) { fl |= EF.tongue; aux2 = r2(Math.sin(clamp(e.tongueT / .35, 0, 1) * Math.PI) * e.tongueLen); } }
        if (e.sg !== undefined && !e.boss) aux = r2(e.sg % 1); // 29.11.2026 not for the Erdpilz boss (aux = attack state)
        if (e.type === 'hedgehog') aux = r2(e.puff / (this.cfg.enemies.hedgehog.puffEvery || 2));
        if (e.type === 'squirrel') { aux = e.state === 'climb' ? 1 : 0; aux2 = r2(e.y); }
        if (e.type === 'sheep') { if (e.state === 'windup') { fl |= EF.windup; aux = r2(1 - e.st / this.cfg.enemies.sheep.windup!); aux2 = r2(Math.atan2(e.cdx, e.cdz)); } if (e.state === 'charge') fl |= EF.charge; }
        return [e.id, ENEMIES.indexOf(e.type), r2(e.x), r2(e.z), r2(e.face), r2(e.hp / e.maxHp), e.shieldMax ? r2(e.shield / e.shieldMax) : -1, fl, e.carry.map(f => FRUITS.indexOf(f.type)).join(','), aux, aux2] as ESnap;
      }),
      fr: this.fruits.filter(f => f.state !== 'carried').map(f => f.sk !== undefined ? (f.jb !== undefined ? [f.id, FRUITS.indexOf(f.type), f.tier, r2(f.x), r2(f.y), r2(f.z), 1, f.jb] : [f.id, FRUITS.indexOf(f.type), f.tier, r2(f.x), r2(f.y), r2(f.z), 1]) : [f.id, FRUITS.indexOf(f.type), f.tier, r2(f.x), r2(f.y), r2(f.z)]),
      eg: this.baits.filter(b => b.delay <= 0).map(b => [b.id, r2(b.x + (b.sx - b.x) * (1 - Math.min(1, b.t / b.fl))), r2(b.y), r2(b.z + (b.sz - b.z) * (1 - Math.min(1, b.t / b.fl))), b.t >= b.fl ? 1 : 0, r2(Math.max(0, b.left) / b.total), r2(b.out), r2(b.r), b.eaters]),
      pj: this.projs.map(p => [p.id, PK.indexOf(p.kind), r2(p.x), r2(p.y), r2(p.z), r2(Math.atan2(p.dx, p.dz)), r2(p.kind === 'asp' ? p.w / this.cfg.skills.asp.width : p.kind === 'ball' ? p.w / this.cfg.skills.lemon.ballRadius : p.kind === 'cran' || p.kind === 'wshot' ? 1 : p.kind === 'pea' ? p.w / this.cfg.skills.pea.width : p.kind === 'lance' || p.kind === 'rocket' ? p.w * 2 : p.w / .3)]),
      cl: this.clouds.map(c => [c.id, r2(c.x), r2(c.z), r2(c.r), r2(c.age), c.life, c.ign, r2(c.ix), r2(c.iz)]),
      bo: this.bombs.map(b => [b.id, r2(b.x), r2(b.y), r2(b.z), b.mini ? 1 : 0, b.t >= b.flight ? 1 : 0, BK.indexOf(b.kind), r2(clamp((b.t - b.flight) / Math.max(.01, b.fuse - b.flight), 0, 1)), b.gen, b.mine ? 1 : 0, ...(b.mine ? [r2(b.fuse - b.t)] : [])] as unknown as BSnap), // mines: [10] = s until it rots away
      mi: this.mines.map(m => { const f = m.fl && m.fl > 0 && m.ft ? 1 - m.fl / m.ft : 1; const x = m.sx !== undefined && f < 1 ? m.sx + (m.x - m.sx) * f : m.x, z = m.sz !== undefined && f < 1 ? m.sz + (m.z - m.sz) * f : m.z;
        return [m.id, r2(x), r2(z), r2(clamp(1 - m.t / (m.r ? this.CB.list.cabboom.berryDelay : this.cfg.skills.cran.splashDelay), 0, 1)), f < 1 ? r2(.3 + Math.sin(f * Math.PI) * 1.1) : 0, m.fire ? 1 : 0] as MSnap; }),
      sn: this.snodes.map(n => [n.id, r2(n.x), r2(n.z), r2(n.ticks / n.tot)]),
      br: FRUITS.map(t => Math.round(this.baseRate(t) * 1000) / 1000),
      fi: this.fields.map(f => {
        const B = isBuilding(f.type) ? this.cfg.buildings[f.type] : null;
        const pr = B ? (B.interval ? 1 - f.t / B.interval : f.work > 0 ? 1 - f.work / (B.time ?? 1) : 0) : 1 - f.t / this.cfg.plants[f.type]!.interval;
        const fl = (f.broken ? 1 : 0) | (B && !f.broken && (B.interval || f.work > 0) ? 2 : 0);
        const st = B ? Object.entries(f.inb).filter(([, n]) => n! > 0).map(([k, n]) => FRUITS.indexOf(k as FruitType) + ':' + n).join(',') : '';
        return [f.slot, FRUITS.indexOf(f.type), r2(f.hp / f.maxHp), f.alive ? 1 : 0, r2(f.shake), f.rarity, f.prog, f.edge, r2(clamp(pr, 0, 1)), f.tilledT > 0 ? 1 : 0, Math.round(this.rate(f) * 1000) / 1000, fl, st, B || !this.cycle || this.isForest(f) ? 0 : r2(f.cyc === 0 ? Math.min(1, f.ct / (this.plantsPer * this.strokesOf(f.type))) : 1 + Math.min(1, f.ct / this.cycOf(f).grow)), f.myc ?? 0] as FiSnap; // [14] 26.11.2026 Myzellen
      }),
      pu: this.pools.map(p => [p.id, r2(p.x), r2(p.z), r2(p.r), r2(Math.max(0, p.t / p.dur)), p.fire ? 1 : 0]),
      bb: this.berryBombs.map(b => { const fl = b.flight > 0 ? Math.min(1, b.t / b.flight) : 1, armed = b.t >= b.flight; const x = armed ? b.x : b.fx + (b.x - b.fx) * fl, z = armed ? b.z : b.fz + (b.z - b.fz) * fl, y = b.rain ? Math.max(0, 7 * (1 - b.t / b.fuse)) + .15 : armed ? .15 : .6 + Math.sin(fl * Math.PI) * 1.2; return [b.id, r2(x), r2(y), r2(z), armed ? 1 : 0, r2(clamp(armed ? (b.t - b.flight) / b.fuse : fl, 0, 1)), b.frost ? 2 : b.rain ? 1 : 0, r2(b.r)]; }),
      fa: this.frostArrows.length ? this.frostArrows.map(a => [a.id, r2(a.x), r2(a.z), r2(Math.atan2(a.dx, a.dz))]) : undefined, // 29.11.2026 frost boss: ice arrows
      ic: this.ice > 0 ? r2(this.ice) : undefined, // 29.11.2026 frozen ground 0..1
      eq: this.earthRifts.length ? this.earthRifts.map(r => [r.id, r2(r.x0), r2(r.z0), r2(Math.atan2(r.dx, r.dz)), r2(r.head), r2(r.len), r.t < 0 ? -1 : r2(r.t)]) : undefined, // 29.11.2026 earth boss rifts
      bs: (() => { const b = this.enemies.find(e => e.boss); return b ? r2(b.hp / b.maxHp) : -1; })(),
      me, ev,
      ...(this.rsMode ? this.rsSnap() : {}),
      ...(this.bMode ? this.bSnap() : {}), // 29.11.2026 Gebäude-Techtree
    };
  }
  /** 25.11.2026 research + Steinkohle part of the snapshot (see Snap rs / rd / rp / bn / wl) */
  private rsSnap(): Pick<Snap, 'rs' | 'rd' | 'rp' | 'bn' | 'bq' | 'bp' | 'wl' | 'sk' | 'rt' | 'cv' | 'cb' | 'xo' | 'fu' | 'mp' | 'sh' | 'sm' | 'fe' | 'my' | 'md' | 'mz'> {
    const ns = rNodes(this.cfg), st = this.rs, c = this.rsCost(), T = this.cfg.research?.trees ?? [], FM = fertMode(this.cfg), sd = FM ? fertTarget(this.cfg, st) : seedTarget(this.cfg, st);
    const M = this.cfg.mushrooms;
    return {
      rs: [rIndex(this.cfg, st.cur), st.ready ? 1 : 0, st.speedLv, st.n, Math.round(c * 1000) / 1000, this.players.find(p => p.rsUi === 2)?.id ?? -1,
        sd ? T.findIndex(t => t.id === sd) : -1, sd ? Math.round(Math.min(1, st.sw / (FM ? fertCost(this.cfg, st, sd) : seedCost(this.cfg, st))) * 1000) / 1000 : 0, st.bp ? 1 : 0], // [8] 29.11.2026 Myzellenbatterie paid // 26.11.2026 [6] tree of the next seed search, [7] its progress
      rt: st.trees.map(id => T.findIndex(t => t.id === id)).filter(i => i >= 0), // 26.11.2026 trees found
      cb: this.chestAtk && this.chestBat ? 1 : undefined, // 29.11.2026 Myzellenbatterie in the chest
      cv: this.chestAtk ? [Math.ceil(this.chestHp), Math.round(this.chestMax), this.chestLv, this.cfg.chest!.upgrade && this.cfg.chest!.work ? Math.round(Math.min(1, this.chestUp / this.chestUpCost()) * 1000) / 1000 : -1] : undefined, // 26.11.2026 chest HP, 27.11.2026 + level, Ausbau progress
      sh: M ? this.shrooms.map(m => m.pk ? [m.id, m.k, r2(m.x), r2(m.z), r2(m.t0), r2(Math.min(1, m.pk / Math.max(.05, M.time ?? 1)))] : [m.id, m.k, r2(m.x), r2(m.z), r2(m.t0)]) : undefined, /* 28.11.2026 6th: picked 0..1 */ sm: M ? this.shStock.slice() : undefined, fe: FM ? T.map(t => fertLv(st, t.id)) : undefined, // 27.11.2026 Wildpilze, stock, Dünger
      xo: this.xorbs.map(o => [o.id, r2(o.x), r2(o.y), r2(o.z)]), // 26.11.2026 Myzel-XP orbs
      fu: FRUITS.map(t => this.fieldLv[t] ?? 0), mp: this.mycPend,
      ...(this.cfg.mycel?.perXp ? { my: Math.floor(this.mycStock + 1e-6), md: Math.round(this.mycDrain() * 100) / 100, mz: this.mycOn ? undefined : 1 } : {}), // 29.11.2026 Myzel stock, drain/s, empty
      rd: ns.map(n => nodeDone(this.cfg, st, n.id) ? 1 : 0),
      rp: ns.map(n => Math.round(Math.min(1, (st.work[n.id] ?? 0) / this.rsCostOf(n.id)) * 1000) / 1000),
      bn: this.benchSlot,
      ...(this.rsPend.length ? { bq: this.rsPend.map(t => FRUITS.indexOf(t)), bp: this.placeSlots(this.rsPend[0]) } : {}), // 29.11.2026 fields to build, slots the first one fits
      wl: this.walls.map(w => [w.id, r2(w.x), r2(w.z), Math.ceil(w.hp), w.maxHp]),
      sk: this.sacks.map(k => [k.id, r2(k.mx), r2(k.mz), r2(k.ang), Math.ceil(k.hp), k.maxHp]),
    };
  }
  slotPos() { return this.slots; }
}
