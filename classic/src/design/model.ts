/**
 * 01.12.2026 Game-Design-Seite (design.html): alle Formeln, mit denen die Seite rechnet.
 * Jede Funktion bildet eine Stelle aus src/sim/sim.ts nach (Kommentar nennt sie). Gerechnet wird nur mit den Werten der
 * balancing.yaml (bzw. den auf der Seite veränderten), damit die Diagramme immer zum Spiel passen.
 * Wo die Sim würfelt, rechnet die Seite mit Erwartungswerten oder einer kleinen Monte-Carlo-Schätzung (fester Seed).
 */
export type Cfg = any;

export const ENEMY_NAMES: Record<string, string> = {
  raccoon: 'Umärmling', panda: 'Hexenringler', toad: 'Hüpfbovist', sheep: 'Rammporling',
  hedgehog: 'Igelstäubling', squirrel: 'Hüpfmorchel', stump: 'Stelzstumpf',
};
export const ENEMY_ORDER = ['raccoon', 'panda', 'toad', 'hedgehog', 'sheep', 'stump'];

export interface Opts { players: number; killShare: number; early: boolean }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const coopF = (cfg: Cfg, o: Opts, exp: number | undefined) => Math.pow(o.players, exp ?? 0);

// ---------------- Wellen (sim.ts startWave / earlyF / waveScale / nightMul) ----------------
export function earlyF(cfg: Cfg, k: 'size' | 'hp' | 'damage', w: number) {
  const E = cfg.waves.early; if (!E || !E[k] || w < 1) return 1;
  const f = clamp(1 - (w - 1) / Math.max(1, E.until - 1), 0, 1); return 1 + (E[k] - 1) * f;
}
export function cycleLen(cfg: Cfg) { const D = cfg.dayNight; return D ? D.dayWaves + D.nightWaves : 0; }
export function isNight(cfg: Cfg, w: number) { const D = cfg.dayNight; return !!D && w >= 1 && (w - 1) % cycleLen(cfg) >= D.dayWaves; }
export function nightMul(cfg: Cfg, w: number) { const N = cfg.dayNight?.night; return isNight(cfg, w) && N ? N : { size: 1, hp: 1, damage: 1 }; }
export function waveScale(cfg: Cfg, w: number) {
  const S = cfg.enemies.scaling, k = Math.max(0, w - 1);
  const c = (x?: { growth: number; linear: number }) => x ? Math.pow(x.growth, k) + x.linear * k : 1;
  return { hp: c(S?.hp) * earlyF(cfg, 'hp', w), damage: c(S?.damage) * earlyF(cfg, 'damage', w), hpRaw: c(S?.hp), dmgRaw: c(S?.damage) };
}
/** Spawn-Fenster (erste bis Schlussgruppe), ganze Kampfdauer, Pause */
export function waveTimes(cfg: Cfg, w: number) {
  const W = cfg.waves, D = W.durationStart + W.durationPerWave * (w - 1);
  return { spawn: D, fight: D + (W.countdownAfter ?? 20), pause: W.pauseStart + (W.pausePerWave ?? 0) * (w - 1), gap: Math.max(W.gapMin, W.gapStart - W.gapPerWave * (w - 1)) };
}
export function groupBase(cfg: Cfg, o: Opts, w: number) {
  const W = cfg.waves;
  return Math.min(W.sizeMax, W.sizeStart + W.sizePerWave * (w - 1)) * coopF(cfg, o, cfg.coop.enemyCountExponent) * nightMul(cfg, w).size * (W.countMultiplier ?? 1) * earlyF(cfg, 'size', w);
}
export function eliteChance(cfg: Cfg, w: number) {
  const EL = cfg.enemies.elite; return w >= EL.fromWave ? Math.min(EL.chanceMax, EL.chanceStart + EL.chancePerWave * (w - EL.fromWave)) : 0;
}

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export interface WaveStat {
  w: number; night: boolean; boss: string | null;
  spawn: number; fight: number; pause: number; gap: number; groups: number; base: number;
  count: number; byType: Record<string, number>; elites: number;
  hp: Record<string, number>; hpTotal: number; xpKill: Record<string, number>; xpTotal: number;
  dmgMul: number; hpMul: number; tStart: number;
}

/** Gegnerplan je Welle: Monte-Carlo über startWave + planGroup + pickType (Gruppen, Rudelgrößen, Tier-Mix) */
export function waves(cfg: Cfg, o: Opts, samples = 160): WaveStat[] {
  const W = cfg.waves, E = cfg.enemies, total = W.total ?? 48, out: WaveStat[] = [];
  const types = Object.keys(W.types).filter(t => E[t] && !(W.types[t].needs && !(cfg.plants?.[W.types[t].needs] && !cfg.plants[W.types[t].needs].disabled)));
  const B = E.boss, bossWaves: number[] = B.waves ?? [];
  let tCum = W.firstWave ?? 0;
  for (let w = 1; w <= total; w++) {
    const r = rng(1000 + w), rand = (a: number, b: number) => a + (b - a) * r();
    const T = waveTimes(cfg, w), base = groupBase(cfg, o, w);
    const table: [string, number][] = [];
    for (const t of types) { const X = W.types[t]; if (w >= X.from) table.push([t, X.weight]); else if (X.early && o.early && w >= 2) table.push([t, X.early]); }
    const tot = table.reduce((a, x) => a + x[1], 0);
    const pick = () => { if (!table.length) return 'raccoon'; let q = r() * tot; for (const [t, wt] of table) { q -= wt; if (q <= 0) return t; } return table[table.length - 1][0]; };
    const by: Record<string, number> = {}; let groupsSum = 0;
    for (let s = 0; s < samples; s++) {
      const round = (v: number) => Math.max(1, Math.floor(v) + (r() < v % 1 ? 1 : 0));
      let sizes: number[] = [], t = 0;
      while (t < T.spawn - T.gap * .5) { const x = t / T.spawn; sizes.push(round(base * (W.rampFrom + (W.rampTo - W.rampFrom) * x))); t += T.gap * rand(1 - W.gapJitter, 1 + W.gapJitter); }
      sizes.push(round(base * W.finalMultiplier));
      if (w === 1) {
        let left = Math.round(W.firstWaveEnemies * coopF(cfg, o, cfg.coop.enemyCountExponent) * (W.countMultiplier ?? 1) * earlyF(cfg, 'size', w));
        const n = Math.min(sizes.length, left); sizes = sizes.slice(sizes.length - n).map((_, i) => { const g = i === n - 1 ? left : 1; left -= g; return g; });
      }
      groupsSum += sizes.length;
      for (const size of sizes) {
        for (let i = 0; i < size;) {
          const type = w === 1 ? 'raccoon' : pick(), G = W.types[type]?.group;
          const n = G ? Math.max(1, Math.min(Math.floor(rand(G[0], G[1] + .999)), w === 1 ? size - i : 99)) : 1;
          by[type] = (by[type] ?? 0) + n; i += n;
        }
      }
    }
    for (const k in by) by[k] /= samples;
    const count = Object.values(by).reduce((a, b) => a + b, 0);
    const G = waveScale(cfg, w), N = nightMul(cfg, w), hpC = coopF(cfg, o, cfg.coop.enemyHpExponent), ch = eliteChance(cfg, w);
    const hp: Record<string, number> = {}, xpKill: Record<string, number> = {};
    let hpTotal = 0, xpTotal = 0, elites = 0;
    for (const t of ENEMY_ORDER) {
      if (!E[t]) continue;
      hp[t] = (E[t].hp + (E[t].shield ?? 0)) * hpC * N.hp * G.hp;
      xpKill[t] = xpPerKill(cfg, o, w, t, false);
      const n = by[t] ?? 0, ech = E[t].heavy ? 0 : ch;
      elites += n * ech;
      hpTotal += n * hp[t] * (1 - ech + ech * E.elite.hp);
      xpTotal += n * xpKill[t] * (1 - ech + ech * E.elite.xpMultiplier);
    }
    const bi = bossWaves.indexOf(w), bossKind = bi >= 0 ? (B.kinds ?? [])[bi] ?? 'berry' : null;
    if (bossKind) { hpTotal += bossHp(cfg, o, bi); xpTotal += (cfg.xp.orbs?.boss ?? 0) * coopF(cfg, o, cfg.coop.xpValueExponent); }
    out.push({ w, night: isNight(cfg, w), boss: bossKind, ...T, groups: groupsSum / samples, base, count, byType: by, elites, hp, hpTotal, xpKill, xpTotal, dmgMul: G.damage * N.damage, hpMul: G.hp * N.hp, tStart: tCum });
    tCum += T.fight + T.pause;
  }
  return out;
}

/** Myzel-XP eines besiegten Gegners (sim.ts dropOrbs) */
export function xpPerKill(cfg: Cfg, o: Opts, w: number, type: string, elite: boolean) {
  const O = cfg.xp.orbs, E = cfg.enemies, S = E.xpScale; if (!O) return 0;
  const k = Math.max(0, w - 1), mul = S ? (S.base ?? 1) * Math.pow(S.growth, k) + (S.linear ?? 0) * k : 1;
  return O.perKill * mul / Math.max(.01, S?.base ?? 1) * (elite ? E.elite.xpMultiplier : 1) * (E[type]?.xpMul ?? 1) * coopF(cfg, o, cfg.coop.xpValueExponent);
}
/** Boss-Leben (sim.ts spawnBoss): Umärmling-Leben x hpEnemies x Wellenfaktor (ohne Nachtfaktor) x Koop */
export function bossHp(cfg: Cfg, o: Opts, i: number) {
  const B = cfg.enemies.boss, kind = (B.kinds ?? [])[i], F = kind ? B[kind] : undefined, w = (B.waves ?? [])[i] ?? 1;
  return cfg.enemies.raccoon.hp * (F?.hpEnemies ?? B.hpEnemies) * waveScale(cfg, w).hp * coopF(cfg, o, cfg.coop.enemyHpExponent);
}

// ---------------- Spieler, XP, Level, Myzel ----------------
/** XP für Stufe L -> L+1 (sim.ts need) */
export function need(cfg: Cfg, o: Opts, L: number) { const X = cfg.xp; return Math.round((X.base * Math.pow(X.growth, L - 1) + X.linear * (L - 1)) * coopF(cfg, o, cfg.coop.xpNeedExponent)); }
export function maxHp(cfg: Cfg, L: number) { return cfg.player.hp + (cfg.xp.hpPerLevel ?? 0) * Math.max(0, L - 1); }
export function mycPerXp(cfg: Cfg, L: number) { const M = cfg.mycel; if (!M?.perXp) return 0; return M.perXp * (1 + (M.levelStep ? Math.floor((L - 1) / M.levelStep) : 0)); }

export interface LevelRow { w: number; xp: number; level: number; lvFrac: number; myzel: number; myzelPerS: number; cells: number; hpMax: number }
/** Level nach jeder Welle, wenn killShare der Gegner besiegt wird (alle Kugeln eingesammelt); Myzel je Welle */
export function levels(cfg: Cfg, o: Opts, ws: WaveStat[]): LevelRow[] {
  let L = 1, xp = 0; const out: LevelRow[] = [];
  for (const s of ws) {
    let gain = s.xpTotal * o.killShare, myz = 0;
    // in kleinen Häppchen, damit das Level innerhalb der Welle mitwächst (Myzel je XP hängt am Level)
    const steps = 20;
    for (let i = 0; i < steps; i++) {
      const g = gain / steps; xp += g; myz += g * mycPerXp(cfg, L);
      while (xp >= need(cfg, o, L)) { xp -= need(cfg, o, L); L++; }
    }
    const perS = myz / (s.fight + s.pause);
    out.push({ w: s.w, xp: gain, level: L, lvFrac: L + xp / need(cfg, o, L), myzel: myz, myzelPerS: perS, cells: cfg.mycel?.drain ? perS / cfg.mycel.drain : 0, hpMax: maxHp(cfg, L) });
  }
  return out;
}

// ---------------- Gegnerschaden am Spieler (sim.ts hurtPlayer, dmgMul) ----------------
export function enemyHits(cfg: Cfg, o: Opts, w: number) {
  const E = cfg.enemies, G = waveScale(cfg, w), N = nightMul(cfg, w), k = G.damage * N.damage * (cfg.player.damageTaken ?? 1) * coopF(cfg, o, cfg.coop.enemyDamageExponent);
  return {
    melee: E.meleeDamage * k, ram: (E.sheep?.ramDamage ?? 0) * k, puff: (E.hedgehog?.puffDamage ?? 0) * k,
    stomp: (E.stump?.meleeDamage ?? 0) * k, poison: (E.toad?.poisonDamage ?? 0) * (E.toad?.poisonTicks ?? 0) * k, eliteMelee: E.meleeDamage * k * E.elite.damage,
  };
}

// ---------------- Waffen (sim.ts baseStats + Waffenwerte aus skills) ----------------
export interface WeaponRow {
  id: string; name: string; field: string | null; avail: 'start' | 'field' | 'off';
  perShot: number; cd: number; ammo: number; range: number; note: string; dps: number; ammoPerS: number; dmgPerAmmo: number; hitsPer: number;
}
export function weapons(cfg: Cfg, hit: number, lv = { dmg: 0, cd: 0 }): WeaponRow[] {
  const S = cfg.skills, U = cfg.upgrades, N = cfg.names?.skills ?? {}, FW = cfg.fieldWeapons ?? {};
  const fieldOf: Record<string, string> = {}; for (const [f, ws] of Object.entries(FW)) for (const id of ws as string[]) fieldOf[id] = f;
  const dm = 1 + U.damagePerLevel * lv.dmg, cm = Math.pow(1 - U.cooldownPerLevel, lv.cd);
  const rows: WeaponRow[] = [];
  const add = (id: string, perShot: number, cd: number, ammo: number, range: number, note: string, hitsPer = 1) => {
    const avail = id === 'pea' || id === 'rake' ? 'start' : fieldOf[id] ? 'field' : 'off';
    const d = perShot * hit, dps = cd > 0 ? d / cd : 0;
    rows.push({ id, name: id === 'rake' ? (N.rake ?? 'Harke') : N[id] ?? id, field: fieldOf[id] ?? null, avail, perShot, cd, ammo, range, note, dps, ammoPerS: cd > 0 ? ammo / cd : 0, dmgPerAmmo: ammo > 0 ? d / ammo : Infinity, hitsPer });
  };
  const R = cfg.rake; add('rake', R.damage * dm, R.cooldown * cm, 0, R.range, `${R.stun} s Betäubung, ${R.knockback} m Rückstoß, keine Munition`);
  const P = S.pea; if (P) add('pea', P.damage * dm, P.cooldown * cm, P.ammoPerShot, P.range, `durchschlägt ${P.pierce} Gegner mit ${Math.round(P.pierceFactor * 100)} % Schaden`, 1 + P.pierce * P.pierceFactor);
  const WS = S.wshot; if (WS) add('wshot', WS.damage * WS.pellets * dm, WS.cooldown * cm, WS.ammoPerShot, WS.range, `${WS.pellets} Körner im ${WS.cone}°-Kegel (alle treffen = Annahme)`);
  const A = S.asp; if (A) add('asp', A.damage * A.burstShots * dm, A.cooldown * cm, A.ammoPerShot * A.burstShots, A.range, `Salve aus ${A.burstShots} Bolzen, durchbohrt ${A.pierce} mit ${Math.round(A.pierceFactor * 100)} %`, 1 + A.pierce * A.pierceFactor);
  const C = S.cab; if (C) add('cab', C.damage * (1 + C.poisonTickDamage * C.poisonDuration / C.poisonTick) * dm, C.cooldown * cm, C.ammoPerShot, C.radius, `Mine, Fläche ${C.radius} m, inkl. Gift ${Math.round(C.poisonTickDamage * C.poisonDuration / C.poisonTick * 100)} % über ${C.poisonDuration} s, ${Math.round(C.poisonSlow * 100)} % langsamer`, 3);
  const L = S.lemon; if (L) add('lemon', L.damage * dm, L.cooldown * cm, L.ammoPerShot, L.range, `+ ${L.chains} Kettenziele à ${Math.round(L.chainDamage * 100)} %, Kugel tickt im Flug`, 1 + L.chains * L.chainDamage);
  const H = S.chili; if (H) add('chili', (H.damage + H.burnDamage * H.burnStacks * H.cooldown / H.burnTick) * dm, H.cooldown * cm, H.ammoPerShot, H.range, `inkl. ${H.burnStacks} Brand-Stapel (Dauerfeuer), Kegel ${H.cone}°`);
  const WH = S.wheat; if (WH) add('wheat', WH.damage * dm, WH.cooldown * cm, WH.ammoPerShot, WH.range, `streut nach ${WH.heatTime} s Dauerfeuer bis ${WH.spreadMax}°`);
  const BL = S.blue; if (BL) add('blue', BL.damage * BL.pellets * dm, BL.cooldown * cm, BL.ammoPerShot, BL.range, `${BL.pellets} Beeren, Freeze ${BL.freeze} s`);
  const SL = S.sling; if (SL) add('sling', SL.damage * dm, SL.cooldown * cm, SL.ammoPerShot, SL.range, `Explosion ${SL.radius} m + Gift`, 2);
  const FL = S.flour; if (FL) add('flour', (FL.damage + FL.burnDps * FL.burnTime) * dm, FL.cooldown * cm, FL.ammoPerShot, FL.range, `Mehlwolke, muss entzündet werden`, 3);
  return rows;
}

// ---------------- Felder und Ernte (sim.ts cycOf / tillGrow / autoHarvest / baseRate) ----------------
export interface CropRow { id: string; name: string; grow: number; harvest: number; cycle: number; yieldPer: number; perMin: number; autoCycle: number; autoPerMin: number; ammoFor: string | null; shotsPerMin: number; myzPerFruit: number }
export function crops(cfg: Cfg, o: Opts, fieldLv: number, fert: number, myc: number): CropRow[] {
  const C = cfg.fields.cycle, F = Math.pow(cfg.fields.upgrade?.factor ?? 1, Math.min(cfg.fields.upgrade?.max ?? 0, fieldLv)), n = C.plants;
  const rakeCd = cfg.rake.cooldown, out: CropRow[] = [], names = cfg.names?.plants ?? {}, FW = cfg.fieldWeapons ?? {};
  const M = cfg.mycel;
  for (const [id, P] of Object.entries<any>(cfg.plants)) {
    if (P.disabled || cfg.forest?.types?.includes(id)) continue;
    const grow = (P.grow ?? C.grow) * F, strokes = P.strokes ?? 1, harvest = n * strokes * rakeCd * F;
    const dbl = cfg.compost?.yield ? cfg.compost.yield * fert : 0;
    let per = (P.amount || 1) * (1 + dbl);
    if (id === 'pea' || id === 'blue' || id === 'black' || id === 'cran') per += Math.pow(o.players, cfg.coop.xpYieldExponent ?? 0) - 1;
    const yieldPer = per * n, cycle = grow + harvest;
    const autoH = myc > 0 && M ? M.times[Math.min(myc, M.times.length) - 1] * F : 0, autoCycle = autoH ? grow + autoH : 0;
    const w = (FW[id] ?? [])[0] ?? null, ap = w ? cfg.skills[w]?.ammoPerShot ?? 1 : 1;
    out.push({ id, name: names[id] ?? id, grow, harvest, cycle, yieldPer, perMin: yieldPer / cycle * 60, autoCycle, autoPerMin: autoCycle ? yieldPer / autoCycle * 60 : 0, ammoFor: w, shotsPerMin: yieldPer / cycle * 60 / ap, myzPerFruit: autoCycle && M ? myc * M.drain * autoCycle / yieldPer : 0 });
  }
  return out;
}

// ---------------- Wildpilze, Pilzkomposter, Soil (sim.ts tickShrooms / Soil-Kosten) ----------------
export function mushroomMix(cfg: Cfg) {
  const M = cfg.mushrooms, kinds = Object.entries<any>(M.kinds), tot = kinds.reduce((a, [, k]) => a + (M.weights[k.rarity] ?? 0), 0);
  const byR: Record<string, number> = {};
  for (const [, k] of kinds) byR[k.rarity] = (byR[k.rarity] ?? 0) + (M.weights[k.rarity] ?? 0) / tot;
  const pts = cfg.compost?.soil?.points ?? {};
  const avgPts = Object.entries(byR).reduce((a, [r, s]) => a + s * (pts[r] ?? 0), 0);
  return { byR, avgPts, kinds: kinds.map(([id, k]) => ({ id, rarity: k.rarity, share: (M.weights[k.rarity] ?? 0) / tot, name: cfg.names?.mushrooms?.[id] ?? id })) };
}
/** Pilze am Rand über die Zeit, wenn niemand pflückt (Start, Takt, Höchstzahl, Verwelken) */
export function mushroomsStanding(cfg: Cfg, minutes: number) {
  const M = cfg.mushrooms, out: [number, number][] = []; let ages: number[] = Array(M.start).fill(0), next = M.interval;
  for (let t = 0; t <= minutes * 60; t++) {
    ages = ages.map(a => a + 1).filter(a => a <= M.life);
    next -= 1; if (next <= 0) { next += M.interval; if (ages.length >= M.max) { const i = ages.indexOf(Math.max(...ages)); ages[i] = Math.max(ages[i], M.life - 2.5); } else ages.push(0); }
    if (t % 5 === 0) out.push([t / 60, ages.length]);
  }
  return out;
}
/** n-tes Soil: kumulierte Pilzpunkte und Zeit, wenn jeder Pilz gepflückt wird (ein neuer alle interval s) */
export function soilTimeline(cfg: Cfg, count: number) {
  const S = cfg.compost?.soil; if (!S) return [];
  const mix = mushroomMix(cfg), ptsPerS = mix.avgPts / cfg.mushrooms.interval, startPts = cfg.mushrooms.start * mix.avgPts;
  const out: { n: number; cost: number; cum: number; t: number }[] = []; let cum = 0;
  for (let n = 1; n <= count; n++) { const cost = S.cost + S.step * (n - 1); cum += cost; out.push({ n, cost, cum, t: Math.max(0, cum - startPts) / ptsPerS + S.time * n + cfg.mushrooms.time * cum / Math.max(.1, mix.avgPts) }); }
  return out;
}

// ---------------- Truhe durchwühlen ----------------
export function rummage(cfg: Cfg) {
  const R = cfg.chest?.rummage; if (!R) return null;
  const W = R.weights, tot = (W.known ?? 0) + (W.fresh ?? 0) + (W.three ?? 0) + (W.seed ?? 0), perMin = 60 / R.time;
  const fruits = ((W.known ?? 0) + (W.fresh ?? 0) + 3 * (W.three ?? 0)) / tot, seed = (W.seed ?? 0) / tot;
  return { perMin, fruitsPerMin: perMin * fruits, seedsPerMin: perMin * seed, seedKinds: R.seeds.length, allSeedsMin: R.seeds.length / (perMin * seed), fruitKinds: R.fruits.length };
}
