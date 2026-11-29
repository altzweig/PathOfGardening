// Koop-Test Werkbank-Techtree (26.11.2026): host Sim + one guest over the real co-op sync (src/net/sync.ts + proto.ts),
// simulated network (ping, jitter, loss). The guest walks to the Werkbank, opens the panel, chooses an idea (as the
// ToHost rsChoose/rsOpen/rsFinish messages do via Host.onResearch), hammers until it is done, picks it up and places
// the field; then builds a Steinkohle wall. Checks after every step that the guest's decoded snapshot shows the same
// research state (rs, rd, rp, bn), its own hammering (pl.bw), its own UI (me.ro) and the posts (wl) as the host.
// 26.11.2026 Einzelbäume: also Mehlsäcke (sk) laid by both players, upgrades and a field built over a sack edge.
// Usage (in classic/):
//   npx esbuild tools/coop/research-net.ts --bundle --platform=node --format=cjs --outfile=tools/coop/research-net.cjs
//   node tools/coop/research-net.cjs [ping ms] [loss %]
import * as fs from 'fs';
import YAML from 'yaml';
import { Sim } from '../../src/sim/sim';
import { GuestSync, HostPeer, MV, guestQ, netCfg, sharedQ } from '../../src/net/sync';
import { emptyIntent, Intent, Snap } from '../../src/sim/snap';
import { rIndex } from '../../src/sim/research';

const PING = +(process.argv[2] ?? 120), LOSS = +(process.argv[3] ?? 5) / 100;
let seed = 11; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const cfg = YAML.parse(fs.readFileSync('Game Design & Balancing/balancing.yaml', 'utf8'));
cfg.waves.firstWave = 1e5; // no enemies: this is about the research sync
const NC = netCfg(cfg), DT = 1 / NC.simHz;
let now = 0; const wire: { at: number; to: (b: Uint8Array) => void; b: Uint8Array }[] = [];
const delay = () => PING / 2000 + Math.random() * .02;
const unrel = (to: (b: Uint8Array) => void) => (b: Uint8Array) => { if (Math.random() < LOSS) return; wire.push({ at: now + delay(), to, b }); };
const rel = (to: (b: Uint8Array) => void) => { let last = 0; return (b: Uint8Array) => { const at = Math.max(last, now + delay()); last = at; wire.push({ at, to, b }); }; };
const deliver = () => { wire.sort((a, b) => a.at - b.at); while (wire.length && wire[0].at <= now) { const p = wire.shift()!; p.to(p.b); } };

const sim = new Sim(cfg); sim.addPlayer(0, 0); const GID = 1; sim.addPlayer(GID, 1);
let g!: GuestSync; const h = new HostPeer(GID, NC, { u: unrel(b => g.onMessage(b)), r: rel(b => g.onMessage(b)) });
g = new GuestSync(cfg, NC, GID, unrel(b => h.onMessage(b)), () => now);
let it: Intent = emptyIntent(), tick = 0, acc = 0, guestSnap: Snap | null = null, hostSnap: Snap | null = null;
const evSeen = new Set<string>();
function step(n = 1) {
  for (let i = 0; i < n; i++) {
    const hi = h.nextIntent(); if (hi) sim.setIntent(GID, hi);
    sim.update(DT); tick++; now += DT;
    const s = sim.snapshot(); hostSnap = s; if (s.ev.length) h.queueEvents(tick, s.ev);
    acc += DT; if (acc >= 1 / NC.sendHz - 1e-9) { acc -= 1 / NC.sendHz; const p = sim.player(GID)!;
      const mv: MV = [p.x, p.z, p.face, p.walk, p.sta, p.staT, p.staX ? 1 : 0, p.sprint ? 1 : 0, sim.stunF(p), p.kb ? 1 : 0, p.alive ? 1 : 0];
      h.sendSnap(tick, guestQ(sharedQ(s), s.me, GID, mv)); }
    deliver(); g.tick(it, g.renderTick); const gs = g.sample(); if (gs) { guestSnap = gs; for (const e of gs.ev) evSeen.add(e.k); }
  }
}
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const settle = () => step(Math.ceil(.6 * NC.simHz)); // > ping + interpolation delay
const gp = () => guestSnap!.pl.find(p => p.id === GID)!;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** sack rows: the edge angle goes over the wire in 256 steps (1.4 deg) */
const sameSk = (a?: number[][], b?: number[][]) => !!a && !!b && a.length === b.length && a.every((r, i) => r.every((v, j) => j === 3 ? Math.abs(Math.atan2(Math.sin(v - b[i][j]), Math.cos(v - b[i][j]))) < .03 : v === b[i][j]));

step(30); settle();
const bench = sim.benchCircle()!;
ok(!!guestSnap && guestSnap.bn === hostSnap!.bn && (guestSnap.bn ?? -1) >= 0, `Werkbank-Slot bn beim Gast ${guestSnap?.bn} = Host ${hostSnap?.bn}`);
ok(same(guestSnap!.rd, hostSnap!.rd), 'rd (erforscht) gleich');
// walk into the bench: the panel opens by itself (nothing chosen yet) -> me.ro = 1, world paused (only player with UI? host has none -> not paused)
const walkTo = (x: number, z: number, stop: number, maxT = 15) => { for (let t = 0; t < maxT * NC.simHz; t++) { const p = sim.player(GID)!; const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < stop) break; it = { ...it, mx: dx / d, mz: dz / d }; step(); } it = { ...it, mx: 0, mz: 0 }; };
walkTo(bench.x, bench.z, .2, 6); settle();
const own = g.ownPos(it, 0, 0)!, hp = sim.player(GID)!;
ok(Math.hypot(own.x - bench.x, own.z - bench.z) >= bench.r - .02, `Vorhersage: Gast läuft nicht in die Werkbank (Abstand ${Math.hypot(own.x - bench.x, own.z - bench.z).toFixed(2)} m, Radius ${bench.r}), Host-Abweichung ${Math.hypot(own.x - hp.x, own.z - hp.z).toFixed(3)} m, Korrekturen ${g.stats.corrections}, gesprungen ${g.stats.snapsTo}`);
ok(guestSnap!.me[GID]?.ro === 0, '29.11.2026: gegen die Werkbank laufen öffnet nichts mehr (Auswahl nur per Fenster)');
sim.openResearch(GID); settle(); // ToHost rsOpen (bulb button / key)
ok(guestSnap!.me[GID]?.ro === 1, `Panel offen beim Gast (m.ro = ${guestSnap!.me[GID]?.ro})`);
// rsChoose (Host.onResearch -> sim.chooseResearch)
sim.rs.trees.push('wheat'); // 26.11.2026 trees start locked (seed search)
const node = rIndex(cfg, 'f_wheat'); sim.chooseResearch(GID, node); settle();
ok(guestSnap!.rs?.[0] === node && guestSnap!.me[GID]?.ro === 0, `Gast sieht gewählte Idee (rs[0] = ${guestSnap!.rs?.[0]}), Panel zu`);
// hammer: hold the action at the bench
it = { ...it, fire: 'rake' }; step(NC.simHz * 3); settle();
ok(gp().bw === 1, `Hammer beim Gast (pl.bw = ${gp().bw})`);
ok((guestSnap!.rp?.[node] ?? 0) > 0 && Math.abs((guestSnap!.rp![node]) - (hostSnap!.rp![node])) < .05, `Fortschritt beim Gast rp = ${guestSnap!.rp?.[node]} (Host ${hostSnap!.rp?.[node]})`);
for (let t = 0; t < 200 * NC.simHz && !sim.rsPend.length; t++) step();
it = { ...it, fire: null }; settle();
// 29.11.2026 a researched field finishes on its own: no popup, no pause, it waits for the Bauen button (bq / bp)
ok(guestSnap!.ph === 'play' && guestSnap!.me[GID]?.ro === 0 && guestSnap!.rs?.[0] === -1 && same(guestSnap!.rd, hostSnap!.rd), `Feld fertig ohne Popup (ph ${guestSnap!.ph}, ro ${guestSnap!.me[GID]?.ro})`);
ok(guestSnap!.bq?.length === 1 && (guestSnap!.bp?.length ?? 0) > 0 && same(guestSnap!.bp, hostSnap!.bp), `Bauen-Knopf beim Gast: ${guestSnap!.bq} (${guestSnap!.bp?.length} Plätze)`);
// connection lost: the field stays (it is the team's)
sim.rsDrop(GID); step(3);
ok(sim.phase === 'play' && sim.rsPend.length === 1, `Verbindungsabbruch: Feld wartet weiter (rsPend ${sim.rsPend})`);
// too far away: refused; walk next to a fitting slot: built (ToHost rsBuild -> sim.buildAt)
const bs = guestSnap!.bp!.map(i => (sim as any).slots[i]).sort((a: any, b: any) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
const tgt = bs[0], ti = (sim as any).slots.indexOf(tgt);
walkTo(tgt.x - 7, tgt.z, .3);
ok(Math.hypot(sim.player(GID)!.x - tgt.x, sim.player(GID)!.z - tgt.z) > 4 && !sim.buildAt(GID, ti), 'zu weit weg: nicht gebaut');
walkTo(tgt.x + .5, tgt.z, .2); settle();
const fi1 = sim.fields.length;
ok(sim.buildAt(GID, ti), 'neben dem Platz: gebaut'); settle();
ok(guestSnap!.ph === 'play' && !guestSnap!.bq && guestSnap!.fi.length === fi1 + 1 && guestSnap!.fi.length === hostSnap!.fi.length, `Feld steht beim Gast (Felder ${guestSnap!.fi.length}), Knopf weg`);
// Steinkohle: give the wall, sprint a line
sim.cheat(GID, 'research.all', 1); settle();
ok(same(guestSnap!.rd, hostSnap!.rd) && gp().aw !== undefined, `Alles erforscht: rd gleich (${guestSnap!.rd?.filter(Boolean).length} Knoten)`);
const p = sim.player(GID)!; p.ammo[('cab') as 'cab'] = 999;
walkTo(-6, -6, .3); it = { ...it, fire: 'wall', mx: 1, mz: 0, sprint: true }; step(NC.simHz * 2); it = { ...it, fire: null, mx: 0, mz: 0, sprint: false }; settle();
ok((hostSnap!.wl?.length ?? 0) > 3 && same(guestSnap!.wl, hostSnap!.wl), `Mauer beim Gast: ${guestSnap!.wl?.length} Pfosten (Host ${hostSnap!.wl?.length}), gleich`);
sim.walls[0].hp = 7; step(2); settle();
ok(same(guestSnap!.wl, hostSnap!.wl), 'Mauer-Schaden kommt an (hp)');
// 26.11.2026 Mehlsäcke: the guest lays stacks at the garden border (fire 'sack' while walking round), host and guest see the same
p.ammo.sack = 999;
const fi0 = sim.fields[0], sl0 = (sim as any).slots[fi0.slot];
for (let k = 0; k < 6; k++) { const a = -Math.PI / 2 + k * Math.PI / 3 + Math.PI / 6; walkTo(sl0.x + Math.cos(a) * 1.0, sl0.z + Math.sin(a) * 1.0, .15); p.face = Math.atan2(Math.cos(a), Math.sin(a)); it = { ...it, fire: 'sack', mx: 0, mz: 0 }; step(NC.simHz * .5); it = { ...it, fire: null }; }
settle();
ok((hostSnap!.sk?.length ?? 0) > 0 && sameSk(guestSnap!.sk, hostSnap!.sk), `Mehlsäcke beim Gast: ${guestSnap!.sk?.length} Stapel (Host ${hostSnap!.sk?.length}), gleich`);
if (sim.sacks.length) { sim.sacks[0].hp = 12; step(2); settle(); ok(sameSk(guestSnap!.sk, hostSnap!.sk), 'Mehlsack-Schaden kommt an (hp)'); }
// 27.11.2026 Wildpilze, Dünger, Truhen-Ausbau: the guest picks a mushroom, composts (bw 3) and builds up the chest; both see the same sh / sm / fe / cv
{
  const S = sim as any; S.shrooms.length = 0; while (S.shrooms.length < 3) S.spawnShroom(); step(2); settle();
  const shKey = (r?: number[][]) => JSON.stringify((r ?? []).map(x => [x[0], x[1], Math.round(x[2] * 10), Math.round(x[3] * 10)]));
  ok(guestSnap!.sh?.length === 3 && shKey(guestSnap!.sh) === shKey(hostSnap!.sh), `Pilze beim Gast: ${guestSnap!.sh?.length} (Host ${hostSnap!.sh?.length}), gleich`);
  const m = S.shrooms[0], d = Math.hypot(m.x, m.z); walkTo(m.x * (1 - 1.2 / d), m.z * (1 - 1.2 / d), .15, 12); sim.closeResearch(GID); it = { ...it, fire: 'rake', mx: 0, mz: 0 }; step(NC.simHz * 1.5); /* 28.11.2026 held 1 s from 1.2 m (the bench panel that opened on the way closed first: picking needs a free view) */ it = { ...it, fire: null }; settle();
  ok(S.shStock[m.k] === 1 && same(guestSnap!.sm, hostSnap!.sm) && evSeen.has('shPick'), `Gast erntet einen Pilz: Vorrat ${guestSnap!.sm} (Ereignis shPick ${evSeen.has('shPick')})`);
  S.rs.done.push('b_compost'); S.placeField(S.placeSlots('compost')[0], 'compost'); const cf = S.compostField(); S.shStock = S.shStock.map(() => 9);
  const ci = cfg.research.trees.findIndex((t: any) => t.id === 'cab'); p.rsLock = 4; const f0 = S.rs.fert.cab ?? 0, ft = cfg.compost.times[Math.min(f0, cfg.compost.times.length - 1)];
  ok(sim.chooseSeed(GID, ci), 'Gast wählt Kohl-Dünger (rsSeed)');
  walkTo(cf.x + 1.2, cf.z, .15, 12); it = { ...it, fire: 'rake', mx: 0, mz: 0 }; step(NC.simHz * 3); settle();
  ok(gp().bw === 3 && guestSnap!.rs?.[6] === ci && (guestSnap!.rs?.[7] ?? 0) > .1, `Gast kompostiert (bw ${gp().bw}, Fortschritt ${guestSnap!.rs?.[7]})`);
  step(NC.simHz * (ft - 2)); it = { ...it, fire: null }; settle();
  ok(S.rs.fert.cab === f0 + 1 && same(guestSnap!.fe, hostSnap!.fe) && evSeen.has('fert'), `Dünger beim Gast: ${guestSnap!.fe}`);
  walkTo(0, 1, .1, 12); sim.closeResearch(GID); // (a panel that opened on the way past the bench / composter)
  // 29.11.2026 no work at the chest any more; a Myzellenbatterie inside (cheat for now) repairs it, the guest sees cb + the HP
  it = { ...it, fire: 'rake', mx: 0, mz: 0 }; step(NC.simHz * 3); it = { ...it, fire: null }; settle();
  ok(S.chestLv === 0 && gp().bw !== 2, `keine Arbeit an der Truhe (bw ${gp().bw})`);
  S.chestHp = S.chestMax - 20; S.cheat(GID, 'chest.bat', 1); step(NC.simHz * 2); settle();
  ok(guestSnap!.cb === 1 && (guestSnap!.cv?.[0] ?? 0) > S.chestMax - 20, `Batterie + Reparatur beim Gast: cb ${guestSnap!.cb}, ${guestSnap!.cv}`);
}
ok(g.stats.hashBad === 0, `Hash-Prüfung: ${g.stats.hashOk} gleich, ${g.stats.hashBad} abweichend; Ereignisse beim Gast: ${[...evSeen].filter(k => k.startsWith('rs') || k.startsWith('wall') || k.startsWith('sack')).join(' ')}`);
console.log(`Bytes an den Gast: ${((h.bytesU + h.bytesR) / now / 1024).toFixed(2)} KB/s über ${now.toFixed(0)} s`);
process.exit(fails ? 1 : 0);
