import YAML from 'yaml';

/** fruit weapons (id = ammo fruit); blue = Blaubeer-Schrotflinte (22.11.2026, start weapon) */
/** 25.11.2026 Werkbank-Techtree: pea = Erbsenpistole (start weapon), wshot = Weizen-Schrotflinte (wheat ammo), wall = Steinkohle (cabbage ammo) */
export type SkillId = 'asp' | 'cran' | 'cab' | 'lemon' | 'chili' | 'blue' | 'flour' | 'pan' | 'black' | 'wheat' | 'sling' | 'pea' | 'wshot' | 'wall' | 'sack'; // 26.11.2026 sack = Mehlsäcke (barrier at field edges, flour ammo)
export type Weapon = 'rake' | SkillId;
/** crops (fields), buildings (processing tiles) and products: every tile type and every item that can lie on the ground */
export type CropType = 'blue' | 'black' | 'asp' | 'cran' | 'cab' | 'lemon' | 'chili' | 'nut' | 'wheat' | 'pea'; // 25.11.2026 pea = Erbsenfeld
export type BuildingType = 'well' | 'mill' | 'press' | 'bakery' | 'hens' | 'kitchen' | 'compost' | 'myco' | 'soil'; // 29.11.2026 myco = Myzellenmanufaktur, soil = leeres Beet aus dem Pilzkomposter (Samen pflanzen) // 27.11.2026 compost = Kompostierer (mushrooms -> fertilizer, makes nothing that lies around) // 23.11.2026 Kuh + Käserei vorerst ausgebaut (Basti)
export type ProductType = 'flour' | 'water' | 'egg' | 'juice' | 'bread' | 'fegg'; // Milch + Käse vorerst ausgebaut
export type FruitType = CropType | BuildingType | ProductType;
export type EnemyType = 'raccoon' | 'panda' | 'toad' | 'sheep' | 'hedgehog' | 'squirrel' | 'stump';
export const SKILLS: SkillId[] = ['asp', 'cran', 'cab', 'lemon', 'chili', 'blue', 'flour', 'pan', 'black', 'wheat', 'sling', 'pea', 'wshot', 'wall', 'sack']; // 24.11.2026 sling = Eierschleuder, 25.11.2026 pea/wshot/wall (appended: snapshot indices)
/** 23.11.2026: one shotgun (skill 'blue', the start weapon) fires whichever berry is selected; the berries are only its ammo
 *  (cran and black are no weapons of their own any more): blue = freeze, black = thorn bind, cran = bleeding */
export type Berry = 'blue' | 'black' | 'cran';
/** 29.11.2026 (Basti) Saftpresse: debuff a juice gives a weapon */
export type JuiceFx = 'thorns' | 'frost' | 'bleed' | 'shock' | 'burn' | 'poison';
export const JUICE_FX: JuiceFx[] = ['thorns', 'frost', 'bleed', 'shock', 'burn', 'poison'];
export const BERRIES: Berry[] = ['blue', 'black', 'cran'];
export const isBerry = (t: string): t is Berry => t === 'blue' || t === 'black' || t === 'cran';
/** shotguns share the pellet code: cranberries bleed + pop when missed, blueberries freeze */
export const isGun = (id: string): id is 'cran' | 'blue' | 'wshot' => id === 'cran' || id === 'blue' || id === 'wshot'; // 25.11.2026 + Weizen-Schrotflinte (grains, no berry debuffs)
export const WEAPONS: Weapon[] = ['rake', 'blue', 'asp', 'cran', 'cab', 'lemon', 'chili', 'flour', 'pan', 'wheat', 'sling', 'pea', 'wshot', 'wall', 'sack']; // appended only (snapshot / intent indices)
/** 25.11.2026: weapons that share the ammo pool of another weapon (p.ammo key): Weizen-Schrotflinte shoots the wheat of the MP, Steinkohle uses cabbage */
export const AMMO_POOL: Partial<Record<SkillId, SkillId>> = { wshot: 'wheat', wall: 'cab' };
export const ammoPool = (id: SkillId): SkillId => AMMO_POOL[id] ?? id;
export const BUILDINGS: BuildingType[] = ['well', 'mill', 'press', 'bakery', 'hens', 'kitchen', 'compost', 'myco', 'soil']; // compost appended 27.11.2026, myco + soil 29.11.2026
export const PRODUCTS: ProductType[] = ['flour', 'water', 'egg', 'juice', 'bread', 'fegg'];
export const FRUITS: FruitType[] = ['blue', 'black', 'asp', 'cran', 'cab', 'lemon', 'chili', 'nut', 'wheat', 'well', 'mill', 'press', 'bakery', 'hens', 'kitchen', ...PRODUCTS, 'pea', 'compost', 'myco', 'soil']; // pea appended 25.11.2026 (snapshot indices), myco + soil 29.11.2026
/** 27.11.2026 Wildpilze: ten kinds growing at the edge of the area (index = snapshot index; rarity and spawn weight in balancing mushrooms.kinds) */
export const MUSHROOMS = ['champ', 'stein', 'pfiff', 'flieg', 'tint', 'lila', 'glimm', 'krake', 'schleim', 'stern'] as const;
export type MushId = typeof MUSHROOMS[number];
export type MushRarity = 'common' | 'uncommon' | 'rare' | 'epic';
export const MUSH_RARITIES: MushRarity[] = ['common', 'uncommon', 'rare', 'epic'];
export const isBuilding = (t: FruitType | null | undefined): t is BuildingType => !!t && (BUILDINGS as string[]).includes(t);
/** one building: source (interval: makes one item every x s by itself) or processor (needs/needsAny -> makes, time s) */
export interface BuildingCfg { minLevel?: number; makes: ProductType | 'compost' | 'myco' | 'soil'; interval?: number; needs?: Partial<Record<FruitType, number>>; needsAny?: FruitType[]; count?: number; time?: number; /** items per finished batch (Spiegeleierei: 3) */ amount?: number; /** hens: eggs are stacked into a square pyramid of so many layers next to the coop (instead of lying scattered) */ stack?: number; buffer?: number; hp?: number; /** Brunnen (23.11.2026): production bonus of every crop field per well level 1/2/3 (best well counts) */ cropBonus?: number[] }
/** item on the ground: xp when picked up (x xp.gain), heal = player HP, ammo = goes into the player's bag (feed buildings) */
export interface ItemCfg { xp?: number; heal?: number }
/** fruit that is ammo for a weapon (nut and blueberry are not) */
export const isWeaponFruit = (t: FruitType): t is Exclude<SkillId, 'pan' | 'sling' | 'wshot' | 'wall' | 'sack'> => t !== 'flour' && (SKILLS as string[]).includes(t);
/** Mehlsack (23.11.2026): flour from the mill is its ammo once the sack is learned */
export const FLOUR_SACK = 'flour' as const;
/** weapons whose ammo is a product (not a fruit of their own): Mehlsack = flour (mill), Spiegeleischleuder = fried eggs (Spiegeleierei) */
export const AMMO_OF: Partial<Record<SkillId, FruitType>> = { flour: 'flour', pan: 'fegg', sling: 'egg', sack: 'flour' };
export const SOURCE_OF: Partial<Record<SkillId, BuildingType>> = { flour: 'mill', pan: 'kitchen', sling: 'hens', sack: 'mill' };
/** combo weapons: two fruit weapons merged into one (main weapon keeps its slot, the sub weapon's slot gets free) */
export type ComboId = 'jam' | 'cole' | 'sour' | 'lance' | 'cabboom' | 'shock' | 'hot' | 'rocket' | 'kimchi' | 'chilight';
export const COMBOS: ComboId[] = ['jam', 'cole', 'sour', 'lance', 'cabboom', 'shock', 'hot', 'rocket', 'kimchi', 'chilight'];
/** one combo weapon: main/sub weapon, ammo (main fruit; sub fruit converts at subAmmo), keep = special upgrades that still apply
 *  (as "<skill>_<key>", all others turn into convertDamage), the rest are weapon-specific numbers */
export interface ComboCfg { main: SkillId; sub: SkillId; subAmmo: number; ammoPerShot: number; cooldown: number; damage: number; keep?: string[]; [k: string]: any }
export const ENEMIES: EnemyType[] = ['raccoon', 'panda', 'toad', 'sheep', 'hedgehog', 'squirrel', 'stump'];
/** 29.11.2026 Stelzstumpf: speed multiplier over one surge (u = 0..1): the roots reach forward (barely moves), then all push at once.
 *  rest = share of the speed while reaching; the average over a whole surge is 1. Shared by the simulation and the preview. */
export function surgeF(u: number, rest = .12) {
  const push = u > .5 ? Math.sin((u - .5) / .5 * Math.PI) : 0, mean = rest + (1 - rest) * .5 * 2 / Math.PI * 2;
  return (rest + (1 - rest) * 2 * push) / mean;
}

interface Lim { step: number; max?: number; maxLevel?: number }
export interface EnemyCfg {
  hp: number; speed: number; radius: number;
  /** 29.11.2026 Stelzstumpf: moves in surges of surge.period s (surge.rest = share of the speed while the roots reach forward);
   *  heavy = no knockback, never elite; own melee (damage / interval s), slam hurts every player within slamRadius m (+ slamStun s) */
  surge?: { period: number; rest?: number }; heavy?: boolean; meleeDamage?: number; meleeInterval?: number; fieldDamage?: number; slamRadius?: number; slamStun?: number; xpMul?: number;
  steals?: FruitType[]; carryMax?: number; fleeSpeed?: number;
  hopPeriod?: number; airShare?: number; tongueCooldown?: number; tongueRange?: number; poisonTicks?: number; poisonInterval?: number; poisonDamage?: number;
  shield?: number; shieldRegen?: number; chargeRange?: number; windup?: number; chargeSpeed?: number; chargeTime?: number;
  ramDamage?: number; ramStun?: number; knockback?: number; rest?: number; maxAlive?: number;
  /** steals: fruit it picks up (carries away); prefers: those first; eats: fruit it eats on the spot */
  prefers?: FruitType[]; eats?: FruitType[];
  /** never attacks players or fields, wanders around looking for fruit */
  peaceful?: boolean; wanderSpeed?: number;
  /** flees (with whatever it carries) once its HP drops below this share */
  fleeBelow?: number;
  /** fields it attacks first */
  prefersFields?: FruitType[];
  /** damage sources (weapon fruit) it takes enemies.resistance less damage from */
  resist?: FruitType[];
  /** hedgehog: puffs up every puffEvery s (puffUp s fast, then contracts for the rest), puffScale bigger, hurting everything within puffRadius */
  puffEvery?: number; puffUp?: number; puffScale?: number; puffDamage?: number; puffRadius?: number;
  /** squirrel: spawn arc opposite its tree (deg), s climbing into the crown, crown height (m), s it waits for nuts at the tree,
   *  own aggro radius, hop height (m), zigzag angle (deg) */
  spawnArc?: number; climbTime?: number; crownHeight?: number; patience?: number; aggroRadius?: number; hopHeight?: number; zigzag?: number;
  /** 25.11.2026 Gruppenverhalten: m/s on aggro and fleeing (raccoon); goes for the chest (panda); attacks only prefersFields (toad, sheep);
   *  damage factors by source fruit (+ 'poison' for poison ticks); crawl speed share under thorns (toad, no hopping);
   *  sheep: sight range m + half cone deg (aggro only in line of sight), share of berry/grain hits bouncing off, bite damage on fields */
  aggroSpeed?: number; chest?: boolean; onlyFields?: boolean; dmgTaken?: Partial<Record<string, number>>; thornCrawl?: number;
  sightRange?: number; sightCone?: number; deflect?: number; deflectKinds?: string[]; grazeDamage?: number;
  /** formation of the pack: snake (raccoon: amplitude m, wavelength m), ring (panda: radius m), lanes (toad: lane width m) */
  formation?: { kind: 'snake' | 'ring' | 'lanes' | 'loose'; size?: number; wave?: number; stagger?: number };
}
/** 25.11.2026 Werkbank-Techtree: one node of the tree. kind field: ref = FruitType of the field; weapon: ref = SkillId; speed: Forschungstempo (repeatable).
 *  needs: all of these must be researched (AND); start: researched from the beginning; segment / row / col: layout of the tree (row 0 = top row) */
export interface ResearchNode { id: string; kind: 'field' | 'building' | 'weapon' | 'upgrade' | 'speed' | 'battery'; /** 26.11.2026 upgrade ref fld_<fruit> = field upgrade (cycle time) */ ref?: string; segment: number; row: number; col: number; needs?: string[]; start?: boolean;
  /** 26.11.2026 Einzelbäume: the tree (tab) the node belongs to (research.trees id); upgrade: count = how many in a row (expanded into a chain id.1 .. id.count),
   *  after expanding: lv = place in the chain (1..count), chain = id of the yaml entry */
  tree?: string; count?: number; lv?: number; chain?: string; /** 27.11.2026 own research time in s (instead of research.times of its kind) */ time?: number }
/** 26.11.2026 one small tree per fruit: tab icon = fruit (icon), opens with the segment */
export interface ResearchTree { /** 29.11.2026 name of its fertilizer (else plant name + "dünger") */ fert?: string; id: string; icon: string; segment: number }
/** segment rule: open once needFields fields and needWeapons weapons of the segments in `from` are researched (start nodes do not count) */
export interface ResearchSegment { id: number; needFields?: number; needWeapons?: number; from?: number[] }
export interface ResearchCfg {
  /** s of active work (1 worker) for the first idea; every researched idea +costGrowth (multiplicative); every Forschungstempo level +speedPerLevel speed */
  baseTime: number; costGrowth: number; speedPerLevel: number; /** Forschungstempo levels count as researched ideas for costGrowth */ speedCounts?: boolean;
  /** cost x players^coopExponent (0 = same cost in co-op) */ coopExponent?: number;
  /** shots of ammo the start weapons / a researched weapon bring along (x ammoPerShot) */ startShots?: number; weaponShots?: number;
  /** fruit the animals drop (was: the berry of the nearest shotgun) */ dropFruit?: FruitType;
  /** Werkbank: hex slot [q, r] next to the chest; solid circle radius m; "runs against it" = within touch m of its edge; works (hold the harvest action) within work m of its centre */
  bench: { slot: [number, number]; radius: number; touch: number; work: number };
  /** 29.11.2026 Bauen: max distance m from the player to the centre of the slot the ghost stands on */ buildReach?: number;
  /** 29.11.2026 buildings standing from the start (e.g. the Kompostierer) on a fixed hex slot [q, r] */ startBuildings?: { type: FruitType; slot: [number, number] }[];
  segments: ResearchSegment[]; nodes: ResearchNode[];
  /** 29.11.2026 (Basti) Gebäude-Techtree: only these trees are shown / can be researched (the others stay in the yaml, switched off) */ show?: string[];
  /** 29.11.2026 the bench is the Thinktank (rusty tank, the player meditates next to it) */ tank?: boolean;
  /** 26.11.2026 Einzelbäume: tabs (one tree per fruit) */ trees?: ResearchTree[];
  /** upgrade nodes: cost x upgradeCost x (1 + upgradeGrowth)^(place in chain - 1); a finished upgrade counts as upgradeCount ideas for costGrowth */
  upgradeCost?: number; upgradeGrowth?: number; upgradeCount?: number;
  /** 26.11.2026 (Basti) fixed research times in s (1 worker, before the level speed): weapon, field, building, weapon upgrade upgrade + upgradeStep x
   *  upgrades of that weapon already researched, field upgrade fieldUp + fieldUpStep x its level so far. Without: the old cost formula */
  times?: { weapon: number; field: number; building: number; upgrade: number; upgradeStep: number; fieldUp: number; fieldUpStep: number;
    /** 27.11.2026 (Basti) flattening curves in whole seconds: n-th weapon upgrade of one weapon / n-th level of a field (the last value repeats); replace upgrade + upgradeStep / fieldUp + fieldUpStep */
    upgradeList?: number[]; fieldUpList?: number[] };
  /** 26.11.2026 research speed +levelSpeed per character level above 1 (multiplies with Forschungstempo) */ levelSpeed?: number;
  /** 26.11.2026 Samen-Suche at the chest: every tree but the start tree starts locked; s of work = base + step x trees already found */
  seeds?: { base: number; step: number };
  /** buildings in research mode need other goods than in the xp flow (Bäckerei: only flour, no well) */ buildingNeeds?: Partial<Record<BuildingType, Partial<Record<FruitType, number>>>>;
}
export interface Balancing {
  /** 27.11.2026 Wildpilze: pop up in the ring [r0, r1] m around the centre, one every interval s up to max at once (start of them from the beginning),
   *  each stands life s; harvested with the rake (pick = m radius of a mushroom); weights = spawn weight per rarity (per kind) */
  mushrooms?: { ring: [number, number]; interval: number; max: number; start: number; life: number; pick: number; /** 28.11.2026 m from the player: a mushroom this near can be picked; s per mushroom */ reach?: number; time?: number; weights: Record<MushRarity, number>; kinds: Record<MushId, { rarity: MushRarity }> };
  /** 27.11.2026 Kompostierer: fertilizer per tree (recipes: mushrooms per level), made by working at the composter (work m from its centre; touch m: the panel opens),
   *  times[level] s of work (last value repeats), up to max levels, each level +yield harvest of that plant; level 1 opens the tree */
  compost?: { work: number; touch: number; times: number[]; max: number; yield: number; recipes: Record<string, Partial<Record<MushId, number>>>;
    /** 29.11.2026 (Basti) Pilzkomposter: mode soil = makes Soil (an empty bed) from mushrooms instead of fertilizer; soil.cost = mushroom points
     *  (points per rarity), +step per Soil made so far, time s of work */
    mode?: 'fert' | 'soil'; soil?: { cost: number; step?: number; points: Record<MushRarity, number>; time: number } };
  /** 25.11.2026: 'research' = Werkbank-Techtree (no level-up cards, no ideas, no merchant, start: pea field + Erbsenpistole + bench), 'xp' = the old flow */
  progression?: 'xp' | 'research';
  research?: ResearchCfg;
  /** Cheat-Optionen (24.11.2026): ammo a weapon unlocked by cheat starts with */
  cheats?: { ammo?: number };
  names: { /** notification when the merchant comes (24.11.2026) */ merchant?: string; skills: Record<Weapon, string>; plants: Partial<Record<FruitType, string>>; fields: Partial<Record<FruitType, string>>; items?: Partial<Record<FruitType, string>>; tea: string; care: string; hints?: Record<string, string>; effects?: Partial<Record<Weapon, string>>; combos?: Partial<Record<ComboId, string>>; comboFx?: Partial<Record<ComboId, string>>;
    /** 25.11.2026 Techtree-UI: names in the panel / pickup popup (title, speed, kind labels, button, level) */ research?: Partial<Record<'title' | 'speed' | 'field' | 'weapon' | 'finish' | 'level' | 'hp' | 'building' | 'upgrade' | 'repair' | 'cost' | 'seed' | 'mycel' | 'fert' | 'yield' | 'battery' | 'levelUp' | 'prod' | 'build' | 'craft' | 'unlock' | 'tank' | 'soil' | 'seeds' | 'plant' | 'compost' | 'press' | 'juice' | 'myco' | 'interval' | 'fruit', string>>; /** 27.11.2026 */ mushrooms?: Partial<Record<MushId, string>>; rarities?: Partial<Record<MushRarity, string>>; /** 26.11.2026 upgrade node names (offer key) */ upgrades?: Record<string, string> };
  player: { hp: number; speed: number; respawnBase: number; respawnPerDeath: number; pickupRadius: number; pickupPerTier: number; magnetRadius: number; magnetSpeed: number; /** s to draw the weapon from the back / put it back (24.11.2026) */ drawTime?: number;
    /** 24.11.2026 sprint (Shift) with stamina, energy shield before HP, enemy damage multiplier on players */
    sprint?: { speed: number; duration: number; regen: number; regenDelay: number; exhausted: number }; shield?: { hp: number; regen: number; regenDelay: number }; damageTaken?: number };
  /** Koop-Netcode (25.11.2026), see net/sync.ts NetCfg */
  net?: Partial<import('./net/sync').NetCfg>;
  coop: { maxPlayers: number; xpNeedExponent: number; enemyCountExponent: number; enemyHpExponent: number; xpYieldExponent: number; xpValueExponent: number; enemyDamageExponent: number; snapshotRate: number };
  xp: { base: number; growth: number; linear: number; gain?: number; fieldPerSecond?: number; /** XP per harvested plant and rake stroke (24.11.2026) */ perPlant?: number;
    /** 26.11.2026 research mode: XP only from Myzel-XP orbs of killed animals (perKill x enemyXpMul / xpScale.base, elites x elite.xpMultiplier, boss x boss),
     *  orbs fly to a player within magnet m; every level +hpPerLevel max HP, every mycelEvery levels one Myzelle */
    orbs?: { perKill: number; boss: number; magnet: number; speed: number; life: number; maxPer: number };
    hpPerLevel?: number; mycelEvery?: number };
  /** 26.11.2026 Myzellen: up to max in a crop field; a ripe field harvests itself plant by plant in times[n - 1] s (n = Myzellen), flash s of lightning before each fruit */
  mycel?: { max: number; times: number[]; flash: number;
    /** 29.11.2026 Myzellen as a team resource: perXp Myzel per XP of a Myzel orb, drain Myzel/s per Myzelle in a field (stage), battery = cost + research time at the Werkbank */
    perXp?: number; /** every levelStep team levels perXp counts once more (Lv 1-5 x1, 6-10 x2 ...) */ levelStep?: number; drain?: number; battery?: { cost: number; time: number } };
  /** 29.11.2026 level-up: choice between two options (effects defined later) */
  levelChoice?: { options: { key: string; title: string }[] };
  arena: { radius: number; fieldSize: number; fieldSlots: number; startFields: number; /** 23.11.2026: choose one of these start fields (instead of startFields blueberry fields) */ startChoice?: Berry[];
    /** 25.11.2026 research mode: the one start field and its hex slot [q, r] (neighbour of the chest) */ startField?: { type: FruitType; slot: [number, number] } };
  /** Lager-Truhe in the centre (23.11.2026): holds all resources of the players; raccoons steal from it (max thieves on a circle around it) */
  chest?: { radius: number; maxThieves: number; stealInterval: number; carryStart: number; carryPerWave: number; fleeSpeed: number; /** s a raccoon chases a player for its one attack before it goes to the chest (24.11.2026) */ attackFirst?: number;
    /** 26.11.2026 research mode: the animals want to destroy the chest (0 HP = lost). hp, regen HP/s by itself, heal HP/s per player working at it, work = m from the centre */
    hp?: number; regen?: number; heal?: number; work?: number;
    /** 27.11.2026 Ausbau: working at the whole chest fills a small bar (times[level] s, last value repeats); every fill +step x hp max HP (additive) */ upgrade?: { step: number; times: number[] };
    /** 29.11.2026 (Basti) Myzellenbatterie in the chest (sim chestBat): it repairs itself by regen HP/s; without one it is never repaired */ battery?: { regen: number };
    /** 29.11.2026 (Basti) Starttruhe durchwühlen: hold the action within work m for time s, then one find by weight (known fruit, new fruit,
     *  3 known fruits, new seed); fruits / seeds = the pools */
    rummage?: { time: number; work: number; weights: { known: number; fresh: number; three: number; seed: number }; fruits: FruitType[]; seeds: FruitType[] } };
  /** 29.11.2026 Schluchten: glowing cracks at the edge of the garden (layout: sim/chasms.ts, look: view/world.ts) */
  chasms?: import('./sim/chasms').ChasmCfg & { look?: ChasmLook };
  /** 29.11.2026 ground colours (painted ground + bed earth) */
  ground?: { saturation: number; brightness: number; tint: [number, number, number]; /** m: ground fades into the fog from .. to */ fog?: [number, number] };
  /** forest slots outside the garden (only nut trees grow there) */
  forest?: { slots: number; radius: number; angleOffset: number; types: FruitType[] };
  fields: { /** 25.11.2026: false = no building onto a field of the same type (no tile levels); unique = every field type only once */ stacking?: boolean; unique?: boolean; hp: number; rarityHp: number; healPerSecond: number; tillHealField: number; tillHealPlayer: number; tillDuration: number; tillStroke: number; rarityNames: string[]; rarityCost: number[]; rarityProduction: number; neighborBonus: number; /** crop cycle s: grows grow s, then ripe; harvest s of active raking, then grows again */ cycle?: { harvest: number; grow: number; rakeGrow?: number; /** plants per field, one harvested per rake stroke (24.11.2026) */ plants?: number };
    /** 26.11.2026 Feld-Upgrades (Techtree): every level x factor on grow and harvest time, up to max levels */ upgrade?: { factor: number; max: number } };
  fruit: { tierScale: number[]; tierValue: number[]; mergeCount: number; mergeCheck: number; mergeRadius?: number; cornerScatter: number };
  plants: Partial<Record<FruitType, { interval: number; /** crop cycle s of this plant (else fields.cycle) */ grow?: number; harvest?: number; /** rake strokes per plant (24.11.2026, default 1) */ strokes?: number; unlockAt?: number; amount?: number; minLevel?: number; dropRadius?: [number, number]; magnet?: boolean; disabled?: boolean }>>;
  buildings: Record<BuildingType, BuildingCfg>;
  items: Partial<Record<FruitType, ItemCfg>>;
  /** tile levels: same-type neighbour bonus, upgrade cost/bonus, interaction (feeding/repair) */
  tiles: { bonusBase: number; upgradeFirst: number; upgradeStep: number; upgradeStepGrowth: number; costFirst: number; costGrowth: number; hpPerLevel: number; rings: number; /** 23.11.2026: highest tile level (start level 1) */ maxLevel?: number; feedPerStroke: number; workPerStroke: number; repairPerStroke: number; buildingHp: number };
  rake: { damage: number; range: number; diameter: number; cooldown: number; pullTime: number; pushTime: number; stun: number; knockback: number };
  skills: {
    readySeconds: number;
    asp: { damage: number; range: number; cooldown: number; ammoPerShot: number; burstShots: number; burstGap: number; speed: number; pierce: number; pierceFactor: number; width: number };
    cran: { damage: number; range: number; cooldown: number; ammoPerShot: number; pellets: number; cone: number; spreadSigma: number; bleedDuration: number; bleedDps: number; /** s per bleeding tick (only while moving) */ bleedTick?: number; splashDelay: number; splashDamage: number; splashRadius: number };
    lemon: { damage: number; range: number; cooldown: number; ammoPerShot: number; speed: number; ballRadius: number; tickInterval: number; tickRadius: number; tickDamage: number; chainRadius: number; chainDamage: number; dropLoot: boolean; /** 26.11.2026 chain targets before any upgrade */ chains?: number };
    chili: { range: number; cooldown: number; ammoPerShot: number; damage: number; burnDamage: number; burnStacks: number; burnDuration: number; burnTick: number; spreadRadius: number; spreadShare: number; cone: number; sweep: number; sweepPeriod: number };
    blue: { damage: number; range: number; cooldown: number; ammoPerShot: number; pellets: number; cone: number; spreadSigma: number; freeze: number; /** physical damage x this against frozen animals */ frozenBonus?: number; /** 25.11.2026: berries it may fire (Beerengewehr: only blue) */ ammo?: Berry[] };
    /** 25.11.2026 Erbsenpistole: one big pea (26.11.2026: pierces); width = hit width m, speed m/s */
    pea: { damage: number; range: number; cooldown: number; ammoPerShot: number; speed: number; width: number; /** 26.11.2026 enemies a pea flies through, damage x pierceFactor after each */ pierce?: number; pierceFactor?: number };
    /** 25.11.2026 Weizen-Schrotflinte: grain shot cone like the berry shotgun (no debuffs), wheat ammo */
    wshot: { damage: number; range: number; cooldown: number; ammoPerShot: number; pellets: number; cone: number; spreadSigma: number };
    /** 25.11.2026 Steinkohle (wall posts, cabbage ammo): post radius m, HP, max posts (the oldest goes), posts within linkDist m are connected;
     *  cooldown 0 = auto: linkDist * linkShare / sprint speed (gapless at full sprint); no new post within minGap m of another; behind = m behind the player;
     *  enemies stuck for stuckTime s at a post (or with the post between them and a target closer than blockRange m) attack it */
    wall: { damage: number; range: number; cooldown: number; ammoPerShot: number; radius: number; hp: number; max: number; linkDist: number; linkShare: number; minGap: number; behind: number; stuckTime: number; blockRange: number; /** 26.11.2026 Techtree upgrade: +hpStep HP per level */ hpStep?: number };
    /** 26.11.2026 Mehlsäcke: three sacks stacked along one free edge of a tile (a field side long); ammoPerShot flour; hp per stack;
     *  hpStep / repairStep (HP per minute) / costStep per upgrade level; reach = m from the player to the edge; thick = m collision half width */
    sack: { damage: number; range: number; cooldown: number; ammoPerShot: number; hp: number; hpStep: number; repairStep: number; costStep: number; minCost: number; reach: number; thick: number; max: number; stuckTime: number; blockRange: number };
    /** Brombeere (shotgun ammo): Dornenfessel - duration s, slow, physical damage per s (tick s), one neighbour within radius m gets it too */
    black: { duration: number; slow: number; dps: number; tick: number; radius: number };
    /** Mehlsack: spin throw -> flour cloud (life s, last fade s); fire ignites it -> burn front sweeps outwards at frontSpeed m/s */
    flour: { damage: number; range: number; cooldown: number; ammoPerShot: number; spin: number; life: number; fade: number; frontSpeed: number; burnTime: number; burnDps: number; maxClouds: number; minLevel?: number };
    /** Spiegeleischleuder (23.11.2026): spin, then eggs fly throw m and lure every animal within range m (lure radius); eat s of eating per egg (shared by all eaters) */
    pan: { damage: number; range: number; cooldown: number; ammoPerShot: number; eggs: number; throw: number; spin: number; flight: number; eat: number; cdStep: number; rangeStep: number; eatStep: number; spread: number; spreadJitter: number; ring: [number, number]; maxLife: number; boss?: boolean };
    /** Körner-MP (23.11.2026): wooden SMG firing wheat grains; heats up (full after heatTime s of firing, then locked until cooled,
     *  coolTime s from full), spread grows with heat from spreadMin to spreadMax deg */
    wheat: { damage: number; range: number; cooldown: number; ammoPerShot: number; speed: number; heatTime: number; coolTime: number; coolDelay: number; spreadMin: number; spreadMax: number; /** m grain hit width (24.11.2026) */ width?: number };
    /** Eierschleuder (24.11.2026): wooden slingshot, raw eggs (hens) as ammo; the egg bursts where it lands (radius m, +radiusStep per
     *  upgrade) and gives everything hit the cabbage poison debuff (cab.poison*), sulphur yellow; range = max throw distance m */
    sling: { damage: number; range: number; radius: number; radiusStep: number; cooldown: number; ammoPerShot: number; aimCone?: number };
    cab: { /** 25.11.2026: radius m of the cabbage model: mines may touch (centres >= 2 x mineSize apart), never lie inside each other; onFields = may be laid on fields too */ mineSize?: number; onFields?: boolean; damage: number; radius: number; cooldown: number; ammoPerShot: number; chargeTime: number; throwMin: number; throwMax: number; mineSpacing: number; mineTrigger: number; maxMines: number; mineLife?: number; poisonDuration: number; poisonTick: number; poisonTickDamage: number; poisonSlow: number; gasRadius?: number; miniRadiusFactor: number; miniDamageFactor: number };
  };
  upgrades: {
    offersPerLevel: number; damagePerLevel: number; rangePerLevel: number; cooldownPerLevel: number;
    aspPierce: Lim; aspPierceBonus: Lim; aspSize: Lim; aspSalvo: { shots: number[] }; cranPellets: Lim; cranPierce: Lim; cranSplash: Lim; cabMini: Lim; cabGas: Lim; cabPoison: Lim; doubleHarvest: Lim; /** Körner-MP: +step x heatTime per level */ wheatDuration?: Lim;
    rakeDiameter: Lim; rakeSpeed?: Lim; rakeRange: Lim; rakeDamage: Lim; tillHeal: Lim & { weight: number };
    lemonTargets: Lim; lemonTransfer: Lim; lemonEfficiency: Lim;
    chiliSweep: { sweepStep: number; coneStep: number; circleSpeedBonus: number; circleConeStep: number; circleSpeedStep: number; maxCone: number };
    chiliTick: { factor: number; min: number };
    fieldCardsPerLevel: number; weaponCardsMax: number; newFieldTypeEvery: number; newFieldTypeChoices: number; firstUpgradeNewField?: boolean; secondUpgradeWeapon?: boolean; repeatWeight: number; learnWeight?: number; rakeWeight?: number; newOtherWeight?: number; herbalTea: { playerHeal: number; fieldHeal: number };
  };
  enemies: { /** 28.11.2026 what the enemies look like: 'fungi' = Pilzwesen (view/fungi.ts), 'animals' = the former animals */ look?: 'fungi' | 'animals'; /** 29.11.2026 extra Pilzwesen in an existing role: key -> share of that role's enemies (view/fungi.ts FUNGUS_ROLE) */ variants?: Record<string, number>;
    aggroRadius: number; maxAlive: number; meleeDamage: number; meleeInterval: number; xpDrop: number; resistance: number;
    /** 23.11.2026: XP of dropped berries x (base * growth^(w-1) + linear*(w-1)) */ xpScale?: { base?: number; growth: number; linear: number };
    /** per-wave growth of enemy HP / attack: growth^(w-1) + linear*(w-1) */
    scaling?: { hp: { growth: number; linear: number }; damage: { growth: number; linear: number } };
    elite: { fromWave: number; chanceStart: number; chancePerWave: number; chanceMax: number; scale: number; hp: number; damage: number; xpMultiplier: number };
    boss: { levels?: { first: number; every: number };
      /** 29.11.2026 (Basti) boss waves; boss n = role order[n] (spawn order of the Pilzwesen) with attack pattern kinds[n] */
      waves?: number[]; order?: string[]; kinds?: ('frost' | 'berry' | 'earth')[];
      /** 29.11.2026 earth boss (big brown Stelzstumpf) */
      earth?: { scale: number; hpEnemies: number; speed: number; meleeDamage: number; walkTime: number; windup: number; wallDamage: number;
        rift: { speed: number; length: number; width: number; dmgPct: number; tentacleDelay: number; tentacleTime: number; reach: number; tentaclePct: number; thorns: number; thornSlow: number; linger: number };
        summon: { spots: number; each: number; distance: number; spread: number; after: number; types?: string[] };
        roll: { tip: number; speed: number; length: number; dmgPct: number; stun: number; push?: number; rest: [number, number]; count: number } };
      /** 29.11.2026 frost boss (big ice blue Umärmling) */
      frost?: { scale: number; hpEnemies: number; speed: number; meleeDamage: number; walkTime: number; windup: number; dmgPct: number; freeze: number; wallDamage: number; waveScale?: number;
        spin: { turns: number; turnTime: number; step: number; speed: number; range: number; radius: number };
        hail: { volleys: number; every: number; count: [number, number]; area: number; radius: number; shadow: number };
        ice: { charge: number; ramSpeed: number; ramTime: number; knockback: number; dmgPct: number; after: number; grip: number; fadeIn: number; fadeOut: number; stun?: number; wallDamage?: number } }; /** 25.11.2026: bombs leave fields alone; dodges shots while collecting */ fieldDamage?: boolean; dodge?: { look: number; speed: number; time: number; cooldown: number }; phases?: number; phaseSpeedup?: number; every: number; scale: number; hpEnemies: number; hpGrowthPerWave: number; speed: number; meleeDamage: number; xpDrop: number; collectTime: number; chargeTime: number; berryBonus: number; bombDamage: number; bombRadius: number; bombFuse: number;
      trail: { count: number; interval: number; speedNear: number; speedFar: number; farDistance: number; turnRate: number };
      carousel: { duration: number; every: number; trails: number; count: number; spacing: number };
      rain: { count: number; interval: number; warn: number; radius: number; /** m bomb radius of the rain (default bombRadius) */ bombRadius?: number } } } & Record<EnemyType, EnemyCfg>;
  /** day-night cycle: dayWaves day waves, then nightWaves night waves (boss in the last one); night waves bigger/stronger */
  dayNight?: { dayWaves: number; nightWaves: number; night: { size: number; hp: number; damage: number } };
  /** visual parameters (flour cloud / fire carpet shader), no gameplay effect */
  fx?: { flour?: Partial<Record<'layers' | 'height' | 'noiseScale' | 'swirl' | 'density' | 'speckle' | 'speckleSize' | 'color', number>>; fire?: Partial<Record<'edgeWidth' | 'flameHeight' | 'flameSpeed' | 'intensity' | 'burnOut' | 'sparks' | 'haze' | 'hazeHeight', number>> };
  /** step-by-step hints from the start of a game (24.11.2026), see balancing.yaml */
  tutorial?: { harvest: string; attack: string; switch: string; secondary: string; hp: string; shield: string; xp: string; stamina: string; lvNew: string; lvBuild: string; lvNeighbour: string; lvWeapon: string; /** 26.11.2026 Werkbank-Techtree start (…Touch: phone wording) */ /** 28.11.2026 show don't tell: short words only, Weiter button, two picture cards */ next?: string; rsHold?: string; rsTap?: string; rsTapTouch?: string; rsChoose?: string; rsWork?: string; rsShroom?: string; rsTree?: string; /** 29.11.2026 */ rsOpen?: string; rsFert?: string; rsCompost?: string; rsField?: string;
    cards?: { bench?: { title?: string; idea?: string; hold?: string; get?: string }; soil?: { title?: string; pick?: string; compost?: string; fert?: string; tree?: string; open?: string } }; genus?: Record<string, 'm' | 'f' | 'n' | 'p'> };
  /** max weapons; primary / secondary: which group of the 10-slot bar a weapon goes to (24.11.2026) */
  weaponSlots?: { max: number; primary?: SkillId[]; secondary?: SkillId[] };
  /** 23.11.2026: tiles offered as hex fields on every level-up (besides the chosen start field); weights per type */
  fieldPool?: { types: FruitType[]; offers: number; weights?: Record<string, number> };
  /** 24.11.2026: field / building that must stand before a weapon is offered (Werkstatt) */
  weaponNeeds?: Partial<Record<SkillId, FruitType>>;
  /** 30.11.2026 (Basti) vorerst: field type -> weapons every player gets as soon as such a field stands */
  fieldWeapons?: Partial<Record<FruitType, SkillId[]>>;
  /** processing chains: every level-3 tile of "from" unlocks one tile of this type; stage 2 also needs a "nextTo" neighbour */
  chains?: Partial<Record<FruitType, { from: FruitType | FruitType[]; stage: number; nextTo?: FruitType }>>;
  /** Saftpresse (23.11.2026): juice XP = xpFactor x a crop field's XP rate; fill = s of active pressing per bar, step = debuff duration per fill */
  juice?: { xpFactor: number; fill: number; step: number; names?: Partial<Record<Berry, string>>;
    /** 29.11.2026 (Basti) Saftpresse neu (mode weapon): a juice costs `cost` fruits, `time` s of pressing; on a weapon it acts at most every interval / n s
     *  (n = juices of the same fruit on it); fruits = order in the window, effects = fruit -> debuff (power = share of the hit damage for damage effects) */
    mode?: 'xp' | 'weapon'; cost?: number; time?: number; interval?: number; fruits?: FruitType[];
    effects?: Partial<Record<FruitType, { fx: JuiceFx; power?: number }>>; fxNames?: Partial<Record<JuiceFx, string>> };
  /** Werkstatt at the chest between waves: ideas (1 per level-up) buy upgrades */
  werkstatt?: { slots: number; cost: number; goldenCost: number; golden: string[]; names?: Record<string, string>; maxBulbs?: number; /** weapons offered on the bench from the first Werkstatt on (first bench: as ideas of their own) */ firstLearn?: SkillId[] };
  /** 24.11.2026 Händler: comes every everyLevels levels (after the running wave) with his cart; reroll price rerollCost + rerollStep per reroll, ready for stay s, talk radius m */
  merchant?: { everyLevels: number; rerollCost?: number; rerollStep?: number; delay: number; stay: number; reveal: number; talkRadius: number; speed: number; leaveSpeed: number; spawnRadius: number; gap: number; turn: number; arc: number };
  /** combo weapons: offered once both weapons have unlockUpgrades upgrades each */
  combos?: { unlockUpgrades: number; convertDamage: number; shock: { duration: number; tick: number; radius: number }; list: Record<ComboId, ComboCfg> };
  transitions?: { slow: number; uiFade: number };
  hud: {
    hat: { colors: [number, string][]; crownShare: number; blinkBelow: number; pulseBelow: number; vignetteBelow: number; vignetteStrength: number };
    ammo: { showOnSwitch: number; lowSeconds: number; lowShow: number; fade: number };
  };
  waves: {
    /** 29.11.2026 harder start: factors for wave 1, fading out to 1 at wave until */ early?: { until: number; size?: number; hp?: number; damage?: number };
    total: number; firstWave: number; spawnRadius: number; firstWaveEnemies: number;
    durationStart: number; durationPerWave: number; pauseStart: number; pausePerWave: number; countdownAfter?: number; leaveTime?: number; leaveSpeed?: number; announce?: number; tickFrom?: number; redFrom?: number;
    gapStart: number; gapPerWave: number; gapMin: number; gapJitter: number;
    sizeStart: number; sizePerWave: number; sizeMax: number; rampFrom: number; rampTo: number; finalMultiplier: number;
    directionsStart: number; directionsMax: number; directionEveryWaves: number; directionSpread: number;
    staggerMin: number; staggerMax: number; warnTime: number; countMultiplier?: number;
    types: Record<EnemyType, { from: number; weight: number; early?: number; group?: [number, number]; needs?: FruitType }>;
  };
}

export async function loadBalancing(): Promise<Balancing> {
  const res = await fetch('./design/balancing.yaml', { cache: 'no-store' });
  if (!res.ok) throw new Error('balancing.yaml: HTTP ' + res.status);
  return YAML.parse(await res.text()) as Balancing;
}

/** Koop-Faktor: Spielerzahl ^ Exponent */
export const coopF = (n: number, exp: number) => Math.pow(Math.max(1, n), exp);

/** sound mapping (Game Design & Balancing/sounds.yaml); missing file = game stays silent for samples */
export async function loadSounds(): Promise<any> {
  try { const res = await fetch('./design/sounds.yaml', { cache: 'no-store' }); return res.ok ? YAML.parse(await res.text()) : null; } catch { return null; }
}

/** 29.11.2026 look of the Schluchten: glow colour gradient (stops 0..1), strengths, hairline cracks */
export interface ChasmLook {
  glow: [number, string][]; rock: string; rimGlow: number; rimWidth: number; floorGlow: number; shade: number; shadeWidth: number;
  hairlines: number; hairGlow: number; pulse: number; dayGlow: number;
}
