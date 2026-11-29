// 29.11.2026 Myzel-Ertrag je Level (Basti: "Verbrauch so hoch, dass man mit dem Ertrag zu Beginn 1 Feld auf Stufe 1 und pro 5 Level 1 mehr unterhalten kann").
// Der Bot spielt ohne Batterien (BOT_BAT=0), gemessen wird das eingesammelte Myzel je Sekunde, getrennt nach Team-Level (Mittel über alle Läufe, Kampf + Pausen).
// npx esbuild tools/balance/mycel-income.ts --bundle --platform=node --format=cjs --outfile=/tmp/mycinc.cjs && BOT_BAT=0 node /tmp/mycinc.cjs '{"runs":12}'
import * as fs from 'fs'; import YAML from 'yaml'; import { Sim } from '../../src/sim/sim'; import { runBot } from './bot';
const job = JSON.parse(process.argv[2] || '{}'), runs = job.runs ?? 12;
const base = YAML.parse(fs.readFileSync('Game Design & Balancing/balancing.yaml', 'utf8'));
const set = (o: any, path: string, v: any) => { const ks = path.split('.'); let c = o; for (const k of ks.slice(0, -1)) c = c[k] ??= {}; c[ks.at(-1)!] = v; };
const rng = (a: number) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const P: any = Sim.prototype, up = P.update;
let cur: { lv: number; t: number; my: number; w: number } | null = null; const acc: Record<number, { t: number; my: number; runs: number; wave: number[] }> = {};
let lastLv = 0, lastT = 0, lastMy = 0, lastW = 0;
P.update = function (dt: number) {
  up.call(this, dt);
  const lv = this.level, my = this.mycStock + (this._drained ?? 0);
  const a = acc[lastLv] ??= { t: 0, my: 0, runs: 0, wave: [] };
  a.t += this.time - lastT; a.my += my - lastMy;
  if (lv !== lastLv) { (acc[lv] ??= { t: 0, my: 0, runs: 0, wave: [] }).runs++; acc[lv].wave.push(this.wave); }
  lastLv = lv; lastT = this.time; lastMy = my; lastW = this.wave; void cur; void lastW;
};
const res: any[] = [];
for (let i = 0; i < runs; i++) {
  Math.random = rng((job.seed ?? 1) + i);
  const cfg = structuredClone(base); for (const [k, v] of Object.entries(job.overrides || {})) set(cfg, k, v);
  lastLv = 1; lastT = 0; lastMy = 0; (acc[1] ??= { t: 0, my: 0, runs: 0, wave: [] }).runs++; acc[1].wave.push(1);
  res.push(runBot(cfg, { weapons: 2, maxTime: job.maxTime ?? 3 * 3600 }));
}
const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
console.log('Läufe', runs, 'Welle Median', med(res.map(r => r.wave)), 'Level Median', med(res.map(r => r.level)));
console.log('Lv  Läufe  Welle  s/Lv   Myzel/s  (Myzel/s ÷ drain = Felder Stufe 1)');
const drain = base.mycel?.drain ?? 1;
for (const L of Object.keys(acc).map(Number).sort((a, b) => a - b)) { const a = acc[L]; if (!a.t) continue; const r = a.my / a.t; console.log(String(L).padStart(2), String(a.runs).padStart(6), String(med(a.wave)).padStart(6), (a.t / a.runs).toFixed(0).padStart(6), r.toFixed(3).padStart(9), (r / drain).toFixed(2).padStart(7)); }
