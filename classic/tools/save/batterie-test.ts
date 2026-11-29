// 29.11.2026 Werkbank-Auswahl nur per Fenster, Kompostierer von Anfang an, Myzel als Ressource, Myzellenbatterie (Feld oder Truhe),
// Level-up ohne Myzelle: headless checks incl. save/load and the co-op wire format (proto round trip of the new snapshot keys).
// Usage (in classic/):
//   npx esbuild tools/save/batterie-test.ts --bundle --platform=node --format=cjs --outfile=/tmp/bat.cjs && node /tmp/bat.cjs
import * as fs from 'fs';
import YAML from 'yaml';
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
import { Sim } from '../../src/sim/sim';
import { saveGame, loadGame } from '../../src/save';
import { nodeDone, rIndex, rsFromSnap } from '../../src/sim/research';
import { sharedQ } from '../../src/net/sync';

let seed = 5; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const cfg = YAML.parse(fs.readFileSync('Game Design & Balancing/balancing.yaml', 'utf8'));
// 29.11.2026 this test checks the old Werkbank / Dünger flow: switch the Gebäude-Techtree off again (research.show, compost.mode, startBuildings)
delete cfg.research.show; cfg.research.tank = false; cfg.compost.mode = 'fert'; cfg.research.startBuildings ??= [{ type: 'compost', slot: [-1, 0] }]; cfg.research.bench.slot = [0, -1];
cfg.waves.firstWave = 1e5; // no animals: this is about the rules
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a: number, b: number, e = .05) => Math.abs(a - b) < e;
const S: any = new Sim(cfg); const p = S.addPlayer(0, 0); S.update(.1);
const it = (fire: string | null) => S.setIntent(p.id, { mx: 0, mz: 0, ax: 0, az: 1, aim: false, fire, tapSeq: p.lastTap, tapW: null, cycle: p.lastCycle });
const stay = (x: number, z: number, s: number, fire: string | null = null) => { for (let i = 0; i < s * 30; i++) { p.x = x; p.z = z; it(fire); S.update(1 / 30); } };
const M = cfg.mycel, B = M.battery;

// Kompostierer from the start, on its slot; the first tree to open is the wheat (Weizendünger)
const SB = cfg.research.startBuildings[0], cs = S.slots.findIndex((s: any) => s.q === SB.slot[0] && s.r === SB.slot[1]);
ok(S.compostField()?.slot === cs && nodeDone(cfg, S.rs, 'b_compost'), `Kompostierer steht von Anfang an (Slot ${cs})`);

// walking into the bench / the composter opens nothing (choosing only in the panel)
const b = S.benchCircle(); stay(b.x + b.r + .1, b.z, 1); ok(p.rsUi === 0, 'Werkbank anlaufen: kein Fenster');
const cf = S.compostField(); stay(cf.x + .3, cf.z, 1); ok(p.rsUi === 0, 'Kompostierer anlaufen: kein Fenster');

// Myzellenbatterie: needs the Myzel, paid once when started
const bi = rIndex(cfg, 'bat');
S.openResearch(p.id); ok(p.rsUi === 1, 'Fenster per Knopf offen');
S.mycStock = B.cost - 1; ok(!S.chooseResearch(p.id, bi) && S.mycStock === B.cost - 1, `zu wenig Myzel (${B.cost - 1}/${B.cost}): nicht wählbar`);
S.mycStock = B.cost + 10; ok(S.chooseResearch(p.id, bi) && S.rs.cur === 'bat' && S.rs.bp && near(S.mycStock, 10), `gewählt, ${B.cost} Myzel bezahlt (Rest ${S.mycStock})`);
let sn = S.snapshot(); ok(sn.rs[0] === bi && sn.rs[8] === 1 && rsFromSnap(cfg, sn).bp === true && sn.my === 10, 'Snapshot: Batterie in Arbeit, bezahlt, Vorrat');
S.openResearch(p.id); S.chooseResearch(p.id, rIndex(cfg, 'u_pea_dmg.1')); S.openResearch(p.id); ok(S.chooseResearch(p.id, bi) && near(S.mycStock, 10), 'wechseln und zurück: nicht doppelt bezahlt');
stay(b.x + 1.2, b.z, B.time - 1, 'rake'); ok(!S.rs.ready && p.benchWork, `Hämmern läuft (${S.rs.work.bat.toFixed(1)} / ${B.time} s)`);
stay(b.x + 1.2, b.z, 1.5, 'rake'); ok(S.rs.ready, 'Batterie fertig');
stay(b.x + 3, b.z, .5); stay(b.x + b.r + .1, b.z, .3); ok(p.rsUi === 2, 'Werkbank anlaufen: Abhol-Popup');
ok(S.finishIdea(p.id) && S.mycPend === 1 && !S.rs.bp && !S.rs.done.includes('bat') && p.rsUi === 0, 'Fertigstellen: eine Myzelle zum Setzen, Batterie wieder herstellbar');
S.update(1 / 30); sn = S.snapshot();
const chest = S.chestSlot();
ok(S.phase === 'lvl' && sn.me[p.id].my === 1 && sn.me[p.id].ps.includes(chest), `Platzier-Ansicht: ${sn.me[p.id].ps.length} Plätze, Truhe dabei`);
S.place(p.id, chest); S.update(1 / 30); ok(S.chestBat && S.phase === 'play' && S.snapshot().cb === 1, 'Batterie in der Truhe');
S.cheat(p.id, 'mycel.add', 1); S.update(1 / 30); sn = S.snapshot();
ok(!sn.me[p.id].ps.includes(chest), 'zweite Batterie: Truhe ist voll');
const pea = S.fields.find((f: any) => f.type === 'pea'); S.place(p.id, pea.slot); S.update(1 / 30); ok(pea.myc === 1 && S.phase === 'play', 'zweite Batterie ins Erbsenfeld (Stufe 1)');

// drain: Myzel/s per Myzelle; empty = no auto harvest
S.mycStock = 50; const m0 = S.mycStock; stay(6, 6, 4); ok(near(m0 - S.mycStock, 4 * M.drain, .1) && S.snapshot().md === M.drain, `Verbrauch ${((m0 - S.mycStock) / 4).toFixed(2)}/s (Soll ${M.drain})`);
S.mycStock = 0; pea.cyc = 0; pea.ct = 0; pea.at = 0; let zaps = 0; const ev = S.emit.bind(S); S.emit = (e: any) => { if (e.k === 'myz') zaps++; ev(e); };
stay(6, 6, 40); ok(zaps === 0 && pea.cyc === 0 && S.snapshot().mz === 1, 'kein Myzel: keine Autoernte, Snapshot mz = 1');
S.mycStock = 500; stay(6, 6, 40); S.emit = ev; ok(zaps > 0, `mit Myzel wieder Autoernte (${zaps} Blitze)`);

// level-up: no Myzelle any more, Myzel per XP grows every levelStep levels
const lv0 = S.level; S.cheat(p.id, 'level', 1); S.cheat(p.id, 'level', 1); S.cheat(p.id, 'level', 1); S.update(1 / 30);
ok(S.level === lv0 + 3 && S.mycPend === 0 && S.phase === 'play', 'Level-up: keine Myzelle');
S.level = 1; ok(S.mycPerXp() === M.perXp, `Myzel je XP Level 1: ${S.mycPerXp()}`);
S.level = 1 + M.levelStep; ok(S.mycPerXp() === 2 * M.perXp, `Level ${S.level}: ${S.mycPerXp()}`);
S.level = 1 + 2 * M.levelStep; ok(S.mycPerXp() === 3 * M.perXp, `Level ${S.level}: ${S.mycPerXp()}`);
S.level = lv0 + 3;
const my1 = S.mycStock; S.dropOrbs({ x: 1, z: 1, boss: false, elite: false, type: 'raccoon' }); stay(1, 1, 3); ok(S.mycStock > my1 - 3 * M.drain, `Kugeln geben Myzel (${my1.toFixed(1)} -> ${S.mycStock.toFixed(1)})`);

// co-op wire: the new keys travel as scalars
const q = sharedQ(S.snapshot()) as any; ok(q.sc.my === Math.floor(S.mycStock + 1e-6) && q.sc.md === M.drain && q.sc.cb === 1, `Koop-Snapshot: my ${q.sc.my}, md ${q.sc.md}, cb ${q.sc.cb}`);

// save / load
S.mycStock = 77.5; S.openResearch(p.id); S.mycStock += B.cost; S.chooseResearch(p.id, bi); S.update(0);
ok(saveGame('b', 0, S, { name: 'T' } as any), 'gespeichert');
const L: any = loadGame('b', cfg)!.sim;
ok(near(L.mycStock, S.mycStock, .01) && L.rs.bp === true && L.rs.cur === 'bat' && L.chestBat === true && L.fields.find((f: any) => f.slot === pea.slot).myc === 1 && L.compostField()?.slot === cs, 'Myzel, bezahlte Batterie, Truhen-Batterie, Feld-Myzelle, Kompostierer geladen');
// an old save without the composter gets it
const O: any = new Sim(cfg); O.addPlayer(0, 0); O.fields = O.fields.filter((f: any) => f.type !== 'compost'); O.update(0); saveGame('o', 0, O, { name: 'T' } as any);
const LO: any = loadGame('o', cfg)!.sim; ok(LO.compostField()?.slot === cs, 'alter Stand ohne Kompostierer: steht nach dem Laden');

console.log(fails ? `${fails} FEHLER` : 'alles ok'); process.exit(fails ? 1 : 0);
