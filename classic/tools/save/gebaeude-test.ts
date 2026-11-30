// 29.11.2026 (Basti) Gebäude-Techtree: Thinktank (meditieren), Truhe durchwühlen, Pilzkomposter -> Soil -> leeres Beet -> Samen,
// Saftpresse (Debuff auf eine Waffe, Intervall 8 / n s), Myzellenmanufaktur. Headless checks incl. save/load and the co-op wire.
// Usage (in classic/):
//   npx esbuild tools/save/gebaeude-test.ts --bundle --platform=node --format=cjs --outfile=/tmp/geb.cjs && node /tmp/geb.cjs
import * as fs from 'fs';
import YAML from 'yaml';
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
import { Sim } from '../../src/sim/sim';
import { saveGame, loadGame } from '../../src/save';
import { nodeAvailable, nodeDone, rIndex, rNodes } from '../../src/sim/research';
import { sharedQ } from '../../src/net/sync';
import { FRUITS, SKILLS } from '../../src/config';

let seed = 7; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const cfg = YAML.parse(fs.readFileSync('Game Design & Balancing/balancing.yaml', 'utf8'));
cfg.waves.firstWave = 1e5; // no animals: this is about the rules
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a: number, b: number, e = .05) => Math.abs(a - b) < e;
const S: any = new Sim(cfg); const p = S.addPlayer(0, 0); S.update(.1);
const it = (fire: string | null) => S.setIntent(p.id, { mx: 0, mz: 0, ax: 0, az: 1, aim: false, fire, tapSeq: p.lastTap, tapW: null, cycle: p.lastCycle });
const stay = (x: number, z: number, s: number, fire: string | null = null) => { for (let i = 0; i < s * 30; i++) { p.x = x; p.z = z; it(fire); S.update(1 / 30); } };

// start: Thinktank, no production buildings, only the building tree
ok(S.bMode && S.benchSlot >= 0 && !S.fields.some((f: any) => ['compost', 'press', 'myco', 'mill', 'well'].includes(f.type)), 'Start: Thinktank, keine Produktionsgebäude');
const av = rNodes(cfg).filter(n => nodeAvailable(cfg, S.rs, n.id)).map(n => n.id);
ok(av.length === 1 && av[0] === 'g_compost', `wählbar am Anfang nur der Pilzkomposter (${av.join(', ')})`);
ok(!nodeAvailable(cfg, S.rs, 'g_press') && !nodeAvailable(cfg, S.rs, 'g_myco'), 'Saftpresse / Manufaktur erst danach');

// chest: rummaging gives fruit / seeds (2 s each)
const R = cfg.chest.rummage; const k0 = S.known.length, a0 = SKILLS.reduce((a, k) => a + p.ammo[k], 0);
let loot = 0; const ev = S.emit.bind(S); S.emit = (e: any) => { if (e.k === 'loot') loot++; ev(e); };
stay(.6, .6, R.time * 10 + .5, 'rake'); S.emit = ev;
const sd = Object.values(S.seeds as Record<string, number>).reduce((a, b) => a + b, 0), a1 = SKILLS.reduce((a, k) => a + p.ammo[k], 0) + Object.values(p.inv as Record<string, number>).reduce((a: number, b: any) => a + (b || 0), 0);
ok(loot >= 9 && loot <= 11, `20 s Durchwühlen: ${loot} Funde (Soll ~10)`);
ok(a1 > a0 || sd > 0, `Früchte (+${(a1 - a0).toFixed(0)}) / Samen (${sd}) bekommen, bekannt ${k0} -> ${S.known.length}`);

// Thinktank: choose the Pilzkomposter, meditate, finish, build it with the Bauen button
const b = S.benchCircle(); S.openResearch(p.id); ok(S.chooseResearch(p.id, rIndex(cfg, 'g_compost')), 'Pilzkomposter gewählt');
let tm = 0; stay(b.x + 1.2, b.z, 1, 'rake'); ok(p.benchWork, 'am Thinktank halten: meditiert');
for (; tm < 300 && S.rsPend[0] !== 'compost'; tm++) stay(b.x + 1.2, b.z, 1, 'rake');
ok(S.rsPend[0] === 'compost', `nach ${tm + 1} s Meditation: Pilzkomposter wartet auf Bauen`);
const freeSlot = (t: string) => S.slots.findIndex((s: any, i: number) => S.slotOK(t, i) && Math.hypot(s.x, s.z) < 6);
let sl = freeSlot('compost'); p.x = S.slots[sl].x; p.z = S.slots[sl].z; ok(S.buildAt(p.id, sl) && S.compostField()?.slot === sl, `Pilzkomposter gebaut (Slot ${sl})`);
ok(nodeAvailable(cfg, S.rs, 'g_press'), 'jetzt wählbar: Saftpresse');

// Pilzkomposter: mushrooms (points by rarity) -> Soil -> empty bed
const cf = S.compostField(); const cost = S.soilCost();
S.shStock[0] = cost - 1; ok(S.openPanel(p.id, 'comp') && !S.orderSoil(p.id), `zu wenig Pilzpunkte (${S.soilHave()}/${cost})`);
S.shStock[0] = cost + 2; ok(S.orderSoil(p.id) && S.soilPaid && S.shStock[0] === 2 && p.rsUi === 0, `Soil bezahlt (${cost} Punkte), Fenster zu`);
stay(cf.x + .9, cf.z, cfg.compost.soil.time - 1, 'rake'); ok(S.soilPaid && p.compWork && p.wkS === cf.slot, 'am Komposter halten: arbeitet');
stay(cf.x + .9, cf.z, 1.5, 'rake'); ok(!S.soilPaid && S.rsPend[0] === 'soil' && S.soilCost() === cost + (cfg.compost.soil.step ?? 0), `Soil fertig, nächstes kostet ${S.soilCost()}`);
sl = freeSlot('soil'); p.x = S.slots[sl].x; p.z = S.slots[sl].z; ok(S.buildAt(p.id, sl) && S.fieldAt(sl)?.type === 'soil', 'leeres Beet gesetzt');
S.seeds.lemon = 1; ok(S.openPanel(p.id, 'seed', sl) && p.pn === 'seed', 'Samen-Fenster am leeren Beet');
ok(S.plantSeed(p.id, sl, FRUITS.indexOf('lemon')) && S.fieldAt(sl)?.type === 'lemon' && S.seeds.lemon === 0 && p.rsUi === 0, 'Zitrone gepflanzt');

// Saftpresse: research it fast, juice on the pea pistol
S.rs.done.push('g_press'); const ps = freeSlot('press'); S.placeField(ps, 'press'); const pf = S.bldField('press');
S.known.push('black'); p.ammo.black = 20;
ok(S.openPanel(p.id, 'press') && !S.orderJuice(p.id, FRUITS.indexOf('chili'), SKILLS.indexOf('pea')), 'unbekannte Frucht: geht nicht');
ok(S.orderJuice(p.id, FRUITS.indexOf('black'), SKILLS.indexOf('pea')) && p.ammo.black === 20 - cfg.juice.cost, `Brombeersaft bezahlt (${cfg.juice.cost})`);
stay(pf.x + .9, pf.z, cfg.juice.time + .5, 'rake'); ok(S.wJuice.pea?.f === 'black' && S.wJuice.pea.n === 1 && near(S.juiceIv('pea'), 8), 'Erbsenpistole: Dornen alle 8 s');
const ivs = [8]; for (let n = 2; n <= 6; n++) { S.openPanel(p.id, 'press'); p.ammo.black = 20; S.orderJuice(p.id, FRUITS.indexOf('black'), SKILLS.indexOf('pea')); stay(pf.x + .9, pf.z, cfg.juice.time + .5, 'rake'); ivs.push(Math.round(S.juiceIv('pea') * 100) / 100); }
ok(JSON.stringify(ivs) === JSON.stringify([8, 4, 2.67, 2, 1.6, 1.33]), `mehrfach gepresst: ${ivs.join(' -> ')} s`);
S.known.push('chili'); p.ammo.chili = 20; S.openPanel(p.id, 'press'); S.orderJuice(p.id, FRUITS.indexOf('chili'), SKILLS.indexOf('pea')); stay(pf.x + .9, pf.z, cfg.juice.time + .5, 'rake');
ok(S.wJuice.pea?.f === 'chili' && S.wJuice.pea.n === 1, 'anderer Saft ersetzt den alten (Brennen, wieder 8 s)');
// the debuff on hits: at most once per interval
const fake: any = { id: 999, x: 3, z: 3, dead: false, boss: false, burn: 0, hp: 100, maxHp: 100 }; let fx = 0; S.emit = (e: any) => { if (e.k === 'juiceFx') fx++; ev(e); };
S.ignite = () => {}; S.juiceHit(p.id, 'pea', fake, 5); S.juiceHit(p.id, 'pea', fake, 5); ok(fx === 1, 'zwei Treffer direkt hintereinander: 1 Debuff');
S.time += 8.1; S.juiceHit(p.id, 'pea', fake, 5); S.emit = ev; ok(fx === 2, 'nach 8 s: der nächste');

// Myzellenmanufaktur
S.rs.done.push('g_myco'); S.placeField(freeSlot('myco'), 'myco'); const mf = S.bldField('myco'), B = cfg.mycel.battery;
S.mycStock = B.cost + 3; ok(S.openPanel(p.id, 'myco') && S.orderBattery(p.id) && near(S.mycStock, 3), 'Batterie bezahlt');
stay(mf.x + .9, mf.z, B.time + .5, 'rake'); ok(S.mycPend === 1 && !S.batPaid, 'Myzellenbatterie fertig');

// co-op wire: the new keys travel
const q = sharedQ(S.snapshot()) as any; ok(Array.isArray(q.sc.kn) && Array.isArray(q.sc.wj) && q.sc.wj.length === 3, `Koop-Snapshot: kn ${q.sc.kn?.length}, wj ${q.sc.wj}`);

// 30.11.2026 (Basti) Waffen kommen vorerst mit ihrem Feld (fieldWeapons): Zitrone gepflanzt -> Zitronenwerfer
ok(!p.skills.wshot.learned && !p.skills.cab.learned, 'ohne Weizen-/Kohlfeld keine Schrotflinte / Kohlmine');
S.update(.3); ok(p.skills.lemon.learned && p.slots.includes('lemon') && p.ammo.lemon > 0 && nodeDone(cfg, S.rs, 'w_lemon'), `Zitronenfeld -> Zitronenwerfer mit Munition (${p.ammo.lemon})`);
const wf = freeSlot('soil'); S.placeField(wf, 'wheat'); S.update(.3);
ok(p.skills.wshot.learned && !p.skills.wheat.learned, 'Weizenfeld -> Schrotflinte (keine Körner-MP, nicht in der Tabelle)');
const p2: any = S.addPlayer(1, 1); S.update(.3); ok(p2.skills.lemon.learned && p2.skills.wshot.learned, 'Mitspieler bekommt die Feldwaffen beim Beitreten');
const wsAmmo = p.ammo.wshot; S.update(.3); ok(p.ammo.wshot === wsAmmo, 'Munition nur einmal');
S.removePlayer?.(1);

// save / load
S.update(0); ok(saveGame('g', 0, S, { name: 'T' } as any), 'gespeichert');
const L: any = loadGame('g', cfg)!.sim;
ok(L.wJuice.pea?.f === 'chili' && L.soilN === 1 && L.known.includes('black') && L.fields.some((f: any) => f.type === 'lemon' && f.alive) && L.bldField('myco'), 'Saft, Soil-Zähler, bekannte Früchte, Beet, Manufaktur geladen');
ok(nodeDone(cfg, L.rs, 'g_compost'), 'Forschung geladen');
ok(L.players[0]?.skills.wshot.learned && L.players[0]?.skills.lemon.learned, 'Feldwaffen geladen');

console.log(fails ? `${fails} FEHLER` : 'alles ok'); process.exit(fails ? 1 : 0);
