// 29.11.2026 Schluchten: headless check. Enemies of every kind start all around the garden (also inside the cracks) and must
// reach the garden without ever standing in a crack; a player walking into a crack is held at the edge.
// npx esbuild tools/balance/chasm-test.ts --bundle --platform=node --format=cjs --outfile=/tmp/chasm.cjs && node /tmp/chasm.cjs
import * as fs from 'fs'; import YAML from 'yaml';
const store = new Map<string, string>(); (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
import { Sim } from '../../src/sim/sim'; import { chasmLayout, inChasm } from '../../src/sim/chasms'; import { ENEMIES } from '../../src/config';
const cfg = YAML.parse(fs.readFileSync('Game Design & Balancing/balancing.yaml', 'utf8'));
const ok = (c: boolean, m: string) => { console.log((c ? 'ok   ' : 'FEHLER ') + m); if (!c) process.exitCode = 1; };
const S = chasmLayout(cfg);
ok(S.list.length === cfg.chasms.count, `${S.list.length} Schluchten, Anfang bei ${S.list.map(P => Math.hypot(P.spine[0], P.spine[1]).toFixed(1)).join(' / ')} m`);
const sim = new Sim(cfg); const p = sim.addPlayer(0, 0); (sim as any).waveT = 1e9;
// the player walks straight out along every crack's spine: never inside
let worst = 0;
for (const P of S.list) {
  p.x = P.spine[0] * .8; p.z = P.spine[1] * .8; const a = Math.atan2(P.spine[3] - P.spine[1], P.spine[2] - P.spine[0]);
  for (let i = 0; i < 200; i++) { p.intent.mx = Math.cos(a); p.intent.mz = Math.sin(a); (sim as any).updatePlayer(p, .05); if (inChasm(S, p.x, p.z, -.05)) worst++; }
}
p.intent.mx = p.intent.mz = 0; p.x = 0; p.z = 0;
ok(worst === 0, 'Spieler läuft nie in eine Schlucht (' + worst + ' Schritte drin)');
// enemies: every 4 degrees, each kind once, walk to the garden
let stuck = 0, inside = 0, n = 0;
for (const type of ENEMIES) {
  if (!cfg.enemies[type] || type === 'stump') continue;
  for (let d = 0; d < 360; d += 4) {
    sim.enemies.length = 0; sim.spawnEnemy(type as any, d * Math.PI / 180); const e = sim.enemies[0]; if (!e) continue; n++;
    let t = 0, minR = 1e9; for (; t < 40; t += .05) { sim.update(.05); minR = Math.min(minR, Math.hypot(e.x, e.z)); if (e.dead || minR < 9) break; if (inChasm(S, e.x, e.z, -.1) && !(sim as any).airborne(e)) inside++; }
    if (minR >= 9 && !e.dead) stuck++;
  }
}
ok(stuck === 0, `alle ${n} Gegner kommen bis in den Garten (${stuck} hängen fest)`);
ok(inside === 0, 'kein Gegner steht je in einer Schlucht (' + inside + ' Schritte)');
// 29.11.2026 emerging: a few waves, groups come up out of the Schluchten and out of rifts that open and close again
{
  const sim2 = new Sim(cfg); const q = sim2.addPlayer(0, 0); q.hp = 1e9; (sim2 as any).chestHp = 1e9;
  let rifts = 0, riftIds = new Set<number>(), rose = new Set<number>(), seen = new Set<number>(), badEnd = 0, maxOpen = 0;
  for (const w of [2, 6, 12]) {
    sim2.jumpToWave(w);
    for (let t = 0; t < 70; t += .05) {
      q.hp = 1e9; (sim2 as any).chestHp = 1e9; sim2.update(.05);
      for (const R of sim2.rifts) riftIds.add(R.id); maxOpen = Math.max(maxOpen, sim2.rifts.length);
      for (const e of sim2.enemies as any[]) {
        if (!seen.has(e.id)) { seen.add(e.id); if (e.rise !== undefined) rose.add(e.id); }
        if (e.rise === undefined && rose.has(e.id) && !e.air && inChasm(S, e.x, e.z, -.1)) badEnd++;
      }
    }
  }
  rifts = riftIds.size;
  ok(rose.size > seen.size * .8, `${rose.size} von ${seen.size} Gegnern steigen aus dem Boden empor`);
  ok(rifts > 0, `${rifts} Risse haben sich geöffnet (höchstens ${maxOpen} gleichzeitig)`);
  ok(badEnd === 0, 'nach dem Emporsteigen steht keiner in einer Schlucht (' + badEnd + ')');
  for (let t = 0; t < 120; t += .05) { q.hp = 1e9; (sim2 as any).chestHp = 1e9; sim2.update(.05); }
  ok(sim2.rifts.length === 0 || sim2.rifts.every(R => R.until < 1e8), 'Risse schließen sich wieder (' + sim2.rifts.length + ' offen nach 2 min)');
}
