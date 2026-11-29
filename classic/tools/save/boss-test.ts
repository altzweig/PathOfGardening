// 29.11.2026 (Basti) Bosse in Welle 10 + 20: Frost-Umärmling (Pfeilkreis, Frostklumpen, Eisboden + Rammen) und Erdpilz (Erdriss + Tentakel,
// Helfer, Baumstamm-Rollen). Headless checks of the rules (no fields / buildings hurt, walls yes, chest only while nobody is alive).
// Usage (in classic/):
//   npx esbuild tools/save/boss-test.ts --bundle --platform=node --format=cjs --outfile=/tmp/boss.cjs && node /tmp/boss.cjs
import * as fs from 'fs';
import YAML from 'yaml';
import { Sim } from '../../src/sim/sim';
import { sharedQ } from '../../src/net/sync';

let seed = 11; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const cfg = YAML.parse(fs.readFileSync('Game Design & Balancing/balancing.yaml', 'utf8'));
cfg.waves.firstWave = 1e5; // no waves: only the boss
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const dt = 1 / 30;
function setup() {
  const S: any = new Sim(cfg); const p = S.addPlayer(0, 0); S.update(.1); S.wave = 10;
  const it = (mx = 0, mz = 0) => S.setIntent(p.id, { mx, mz, ax: 0, az: 1, aim: false, fire: null, tapSeq: p.lastTap, tapW: null, cycle: p.lastCycle });
  return { S, p, it };
}
// ---- frost boss ----
{
  const { S, p, it } = setup(); S.spawnBoss(0); const b = S.enemies.find((e: any) => e.boss);
  ok(b && b.boss.kind === 'frost' && b.type === 'raccoon', 'Boss 1 = Umärmling (raccoon) mit Frost-Muster');
  b.x = 0; b.z = 4; p.x = 0; p.z = 0;
  const fhp0 = S.fields.reduce((a: number, f: any) => a + f.hp, 0);
  const seen = new Set<string>(); let frozen = 0, maxArrows = 0, iceT = 0, kb = false, slide = 0;
  for (let i = 0; i < 40 / dt; i++) {
    it(1, 0); S.update(dt);
    for (const e of S.events) seen.add(e.k); S.events.length = 0;
    if ((p.frz ?? 0) > 0) frozen++; maxArrows = Math.max(maxArrows, S.frostArrows.length);
    if (S.iceOn) { iceT += dt; if (Math.hypot(p.vx ?? 0, p.vz ?? 0) > .1) slide++; } if (p.kb) kb = true;
    if (!p.alive) { p.alive = true; p.hp = 100; } p.hp = Math.max(p.hp, 60); // keep it alive
    if (Math.hypot(p.x, p.z) > 6) { p.x = 0; p.z = 0; }
  }
  ok(seen.has('frostHit') || seen.has('frostBoom'), 'Pfeile / Klumpen treffen');
  ok(maxArrows >= 1 && maxArrows <= 24, `Pfeilkreis: höchstens 24 Pfeile (${maxArrows})`);
  ok(frozen > 0, `Spieler wird eingefroren (${(frozen * dt).toFixed(1)} s)`);
  ok(iceT > 2, `Eisboden lief ${iceT.toFixed(1)} s`); ok(slide > 0, 'Spieler rutscht auf Eis'); ok(kb, 'Rammen gibt Rückstoß');
  ok(Math.abs(S.fields.reduce((a: number, f: any) => a + f.hp, 0) - fhp0) < 1e-6, 'Felder/Gebäude unversehrt');
  const q = sharedQ(S.snapshot()); ok(!!q, 'Snapshot lässt sich kodieren');
  // nobody alive: the boss goes for the chest
  const c0 = S.chestHp; p.alive = false; p.respawnT = 1e9; for (let i = 0; i < 20 / dt; i++) { S.update(dt); S.events.length = 0; }
  ok(S.chestHp < c0, `Spieler tot: Boss greift die Truhe an (${Math.round(c0)} -> ${Math.round(S.chestHp)})`);
}
{ // with the player alive the chest stays whole; walls break
  const { S, p, it } = setup(); S.spawnBoss(0); const b = S.enemies.find((e: any) => e.boss); b.x = 0; b.z = 5; p.x = 3; p.z = 3;
  S.walls.push({ id: 9999, x: 1.5, z: 4.2, hp: 60, maxHp: 60 }); S.wallDirty = true;
  const c0 = S.chestHp; for (let i = 0; i < 30 / dt; i++) { it(); S.update(dt); S.events.length = 0; p.hp = 100; p.alive = true; p.x = 3; p.z = 3; }
  ok(S.chestHp === c0, 'Spieler lebt: Truhe bleibt heil');
  ok(!S.walls.some((w: any) => w.id === 9999), 'Boss-Attacke zerstört die Mauer');
}
// ---- earth boss ----
{
  const { S, p, it } = setup(); S.wave = 20; S.spawnBoss(1); const b = S.enemies.find((e: any) => e.boss);
  ok(b && b.boss.kind === 'earth' && b.type === 'stump', 'Boss 2 = Stelzstumpf (Erdpilz)');
  b.x = 0; b.z = 6; p.x = 0; p.z = 0;
  const fhp0 = S.fields.reduce((a: number, f: any) => a + f.hp, 0);
  const seen = new Set<string>(); let rifts = 0, thorn = 0, minions = 0, rolls = 0, stunned = 0;
  for (let i = 0; i < 60 / dt; i++) {
    it(); S.update(dt);
    for (const e of S.events) seen.add(e.k); S.events.length = 0;
    rifts = Math.max(rifts, S.earthRifts.length); if ((p.thorn ?? 0) > 0) thorn++; if (p.stun > 0) stunned++;
    minions = Math.max(minions, S.enemies.filter((e: any) => e.minion && !e.dead).length); if (b.boss.st === 'roll') rolls++;
    if (!p.alive) { p.alive = true; } p.hp = 100; if (Math.hypot(p.x, p.z) > 6) { p.x = 0; p.z = 0; }
  }
  ok(rifts > 0 && seen.has('tentacles'), 'Erdriss + Tentakel'); ok(thorn > 0, `Dornen auf dem Spieler (${(thorn * dt).toFixed(1)} s)`);
  ok(minions >= 8 && minions <= 16, `Helfer aus dem Boden (${minions})`); ok(rolls > 0, 'rollt als Baumstamm'); ok(stunned > 0, 'Rollen betäubt');
  ok(Math.abs(S.fields.reduce((a: number, f: any) => a + f.hp, 0) - fhp0) < 1e-6, 'Felder/Gebäude unversehrt');
  ok(!!sharedQ(S.snapshot()), 'Snapshot lässt sich kodieren');
}
// ---- boss waves ----
{
  const { S } = setup(); S.startWave(10); ok(S.enemies.some((e: any) => e.boss?.kind === 'frost'), 'Welle 10 bringt den Frostboss');
  const T = setup(); T.S.startWave(20); ok(T.S.enemies.some((e: any) => e.boss?.kind === 'earth'), 'Welle 20 bringt den Erdpilz');
  const U = setup(); U.S.startWave(9); ok(!U.S.enemies.some((e: any) => e.boss), 'Welle 9 ohne Boss');
}
console.log(fails ? `${fails} FEHLER` : 'alles ok'); process.exit(fails ? 1 : 0);
