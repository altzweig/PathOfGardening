/**
 * 01.12.2026 (Basti) Game-Design-Seite: alle Spielmechaniken des Classic-Spiels zum Nachlesen, Balancing-Kurven aus der
 * echten balancing.yaml (wird wie vom Spiel unter ./design/ geladen) und Stellschrauben zum Ausprobieren.
 * Änderungen bleiben auf der Seite (und im Link), ins Spiel geschrieben wird nichts.
 */
import YAML from 'yaml';
import './design.css';
import { barChart, fmt, lineChart, type Series } from './chart';
import * as M from './model';
import { BUILD } from '../offline';

type Cfg = any;
let base: Cfg, cfg: Cfg;
const opts: M.Opts = { players: 1, killShare: 1, early: false };
const view = { hit: .8, harvestShare: .25, fieldLv: 0, fert: 0, myc: 0, upDmg: 0, upCd: 0, level: 1, ttkType: 'raccoon' };

// ---------------- Pfade in der Konfiguration ("a.b.c", Liste per "nodes#id") ----------------
function walk(o: any, path: string, create = false): [any, string] | null {
  const parts = path.split('.'); let cur = o;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (p.includes('#')) { const [k, id] = p.split('#'); cur = (cur?.[k] ?? []).find((x: any) => x.id === id); }
    else { if (cur[p] === undefined && create) cur[p] = {}; cur = cur?.[p]; }
    if (cur == null) return null;
  }
  return [cur, parts[parts.length - 1]];
}
const getP = (o: any, p: string) => { const r = walk(o, p); return r ? r[0][r[1]] : undefined; };
const setP = (o: any, p: string, v: any) => { const r = walk(o, p, true); if (r) r[0][r[1]] = v; };

// ---------------- Änderungen merken (Link + Browser) ----------------
const changes = new Map<string, number>();
function saveChanges() {
  const obj = Object.fromEntries(changes), s = changes.size ? '#d=' + encodeURIComponent(JSON.stringify(obj)) : ' ';
  history.replaceState(null, '', location.pathname + location.search + s.trim());
  try { localStorage.setItem('pog.design.changes', JSON.stringify(obj)); } catch { /* privat */ }
}
function loadChanges() {
  let obj: Record<string, number> | null = null;
  const m = location.hash.match(/^#d=(.+)$/);
  try { if (m) obj = JSON.parse(decodeURIComponent(m[1])); else { const s = localStorage.getItem('pog.design.changes'); if (s) obj = JSON.parse(s); } } catch { obj = null; }
  for (const [k, v] of Object.entries(obj ?? {})) if (typeof v === 'number' && getP(base, k) !== undefined) { changes.set(k, v); setP(cfg, k, v); }
}

// ---------------- Stellschrauben ----------------
interface Knob { path: string; label: string; min: number; max: number; step: number; unit?: string }
const knobRefresh: (() => void)[] = [];
function knobs(sec: HTMLElement, title: string, list: Knob[]) {
  const box = document.createElement('details'); box.className = 'knobs'; if (innerWidth > 900) box.open = true;
  box.innerHTML = `<summary>${title}</summary><div class="kgrid"></div>`;
  const grid = box.querySelector('.kgrid')!;
  for (const k of list) {
    if (typeof getP(base, k.path) !== 'number') continue;
    const row = document.createElement('label'); row.className = 'knob';
    row.innerHTML = `<span class="kl">${k.label}<code>${k.path}</code></span><input type="range" min="${k.min}" max="${k.max}" step="${k.step}"><span class="kv"><input type="number" step="${k.step}" inputmode="decimal">${k.unit ? `<em>${k.unit}</em>` : ''}</span><button type="button" class="kr" title="Zurück auf den Spielwert">↺</button>`;
    const [rng, num] = row.querySelectorAll('input'), rst = row.querySelector('button')!;
    const sync = () => { const v = getP(cfg, k.path); rng.value = String(v); num.value = String(+(+v).toFixed(4)); row.classList.toggle('changed', changes.has(k.path)); rst.title = `Spielwert ${getP(base, k.path)}`; };
    const put = (v: number) => { if (!isFinite(v)) return; if (Math.abs(v - getP(base, k.path)) < 1e-9) changes.delete(k.path); else changes.set(k.path, v); setP(cfg, k.path, v); sync(); update(); };
    rng.addEventListener('input', () => put(+rng.value)); num.addEventListener('change', () => put(+num.value.replace(',', '.')));
    rst.addEventListener('click', ev => { ev.preventDefault(); put(getP(base, k.path)); });
    knobRefresh.push(sync); sync(); grid.appendChild(row);
  }
  sec.appendChild(box);
}
function localKnob(host: HTMLElement, label: string, get: () => number, set: (v: number) => void, min: number, max: number, step: number, f = (v: number) => fmt(v)) {
  const row = document.createElement('label'); row.className = 'lknob';
  row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><b></b>`;
  const r = row.querySelector('input')!, b = row.querySelector('b')!;
  const sync = () => { r.value = String(get()); b.textContent = f(get()); };
  r.addEventListener('input', () => { set(+r.value); sync(); update(); }); sync(); host.appendChild(row);
}

// ---------------- Seitengerüst ----------------
const $ = <T extends HTMLElement = HTMLElement>(s: string, p: ParentNode = document) => p.querySelector(s) as T;
const app = $('#app');
interface Sec { id: string; nav: string; el: HTMLElement; render: () => void }
const secs: Sec[] = [];
function section(id: string, nav: string, title: string, intro: string) {
  const el = document.createElement('section'); el.id = id;
  el.innerHTML = `<h2>${title}</h2>${intro ? `<p class="intro">${intro}</p>` : ''}`;
  app.appendChild(el); const s: Sec = { id, nav, el, render: () => {} }; secs.push(s); return s;
}
function block(parent: HTMLElement, cls: string, html = '') { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; parent.appendChild(d); return d; }
function card(parent: HTMLElement, title: string, note = '') {
  const c = block(parent, 'card', `<h3>${title}</h3>`); const body = block(c, 'cbody'); if (note) block(c, 'note', note); return body;
}

// ---------------- Farben (fest je Gegner / Waffe) ----------------
const EC: Record<string, string> = { raccoon: 'var(--s1)', panda: 'var(--s2)', toad: 'var(--s3)', hedgehog: 'var(--s4)', sheep: 'var(--s5)', stump: 'var(--s6)', squirrel: 'var(--s7)' };
const WC: Record<string, string> = { pea: 'var(--s6)', wshot: 'var(--s4)', asp: 'var(--s3)', cab: 'var(--s7)', lemon: 'var(--s1)', chili: 'var(--s8)', wheat: 'var(--s2)', blue: 'var(--s5)', rake: 'var(--ink2)', sling: 'var(--ink2)', flour: 'var(--ink2)' };
const name = (t: string) => M.ENEMY_NAMES[t] ?? t;
const n0 = (v: number) => fmt(v, 0), n1 = (v: number) => fmt(v, 1), n2 = (v: number) => fmt(v, 2);
const mmss = (s: number) => { const m = Math.floor(s / 60), r = Math.round(s % 60); return r === 60 ? `${m + 1}:00` : `${m}:${String(r).padStart(2, '0')}`; };
const hm = (s: number) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };

// ---------------- Berechnung (einmal pro Änderung) ----------------
let WS: M.WaveStat[] = [], LV: M.LevelRow[] = [], WP: M.WeaponRow[] = [];
const xsW = () => WS.map(s => s.w);
const nightBands = () => { const out: { from: number; to: number; label?: string }[] = []; let a = 0; WS.forEach((s, i) => { if (s.night && !a) a = s.w; if (a && (!s.night || i === WS.length - 1)) { out.push({ from: a - .5, to: (s.night ? s.w : s.w - 1) + .5, label: 'Nacht' }); a = 0; } }); return out; };
const bossMarks = () => WS.filter(s => s.boss).map(s => ({ x: s.w, label: s.boss === 'frost' ? 'Frost-Boss' : s.boss === 'earth' ? 'Erdpilz' : 'Boss' }));
const waveOpts = { xLabel: 'Welle', tipX: (x: number) => `Welle ${x}${WS[x - 1]?.night ? ' · Nacht' : ''}${WS[x - 1]?.boss ? ' · Boss' : ''}` };

function compute() {
  WS = M.waves(cfg, opts); LV = M.levels(cfg, opts, WS);
  WP = M.weapons(cfg, view.hit, { dmg: view.upDmg, cd: view.upCd });
}

let pending = false;
function update() {
  if (pending) return; pending = true;
  requestAnimationFrame(() => { pending = false; compute(); for (const s of secs) s.render(); renderChanges(); for (const f of knobRefresh) f(); });
}

// =====================================================================
//  Inhalte
// =====================================================================
function buildPage() {
  const C = () => cfg;

  // ---------- Kopf ----------
  const hero = block(app, 'hero', `<div class="eyebrow">PathOfGardening · Classic</div><h1>Game Design &amp; Balancing</h1>
    <p>Alle Mechaniken so, wie sie gerade im Spiel stecken. Jede Zahl kommt live aus der <code>balancing.yaml</code> dieses Builds, jede Kurve ist mit den Formeln aus dem Spielcode gerechnet. Mit den Stellschrauben (↺ setzt zurück) siehst du sofort, was eine Änderung bewirkt. Ins Spiel wird nichts geschrieben.</p>
    <div class="build">Build ${BUILD.build} · ${BUILD.date} · ${BUILD.sha}</div>`);
  const tiles = block(hero, 'tiles');
  const glob = block(app, 'globals');
  glob.innerHTML = `<div class="seg" role="group" aria-label="Spieler"><span>Spieler</span>${[1, 2, 3, 4].map(n => `<button type="button" data-p="${n}">${n}</button>`).join('')}</div>`;
  glob.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { opts.players = +b.dataset.p!; glob.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); update(); }));
  (glob.querySelector('button') as HTMLElement).classList.add('on');
  localKnob(glob, 'Besiegt', () => opts.killShare, v => opts.killShare = v, .3, 1, .05, v => `${Math.round(v * 100)} %`);
  localKnob(glob, 'Treffer', () => view.hit, v => view.hit = v, .3, 1, .05, v => `${Math.round(v * 100)} %`);
  const nav = block(glob, 'nav');

  const tileHtml = (k: string, v: string, s = '') => `<div class="tile"><span>${k}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
  const heroRender = () => {
    const tot = WS.reduce((a, s) => a + s.fight + s.pause, 0) + (C().waves.firstWave ?? 0), kills = WS.reduce((a, s) => a + s.count, 0), last = LV[LV.length - 1];
    tiles.innerHTML = tileHtml('Wellen bis zum Sieg', String(C().waves.total), `Bosse in Welle ${(C().enemies.boss.waves ?? []).join(' und ')}`)
      + tileHtml('Spielzeit bis zum Sieg', hm(tot), 'Kampf + Pausen') + tileHtml('Gegner insgesamt', n0(kills), `${opts.players} Spieler`)
      + tileHtml('Level nach Welle 48', n0(last?.level ?? 1), `bei ${Math.round(opts.killShare * 100)} % besiegt`);
  };

  // ---------- 1 Spielablauf ----------
  const s1 = section('ablauf', 'Ablauf', 'Spielablauf', '');
  const loopBox = block(s1.el, 'card wide');
  const mech1 = block(s1.el, 'mech');
  s1.render = () => {
    const c = C(), R = c.chest?.rummage, S = c.compost?.soil, J = c.juice, MY = c.mycel;
    loopBox.innerHTML = `<div class="loopwrap">${loopSvg()}</div>`;
    mech1.innerHTML = `
    <article><h4>Ziel und Verlieren</h4><p>Der Garten hält ${c.waves.total} Wellen durch, dann ist das Spiel gewonnen. Die Pilzwesen wollen die <b>Truhe</b> in der Mitte zerstören (${c.chest.hp} Leben). Truhe auf 0 = verloren. Felder gehen nie kaputt: bei 0 Leben welken sie und tragen nichts, Ertrag = Anteil ihrer Leben.</p></article>
    <article><h4>Start</h4><p>Truhe, ein Erbsenfeld (rechts der Truhe), der <b>Thinktank</b> (rostiger Panzer auf Platz ${c.research.bench.slot.join('/')}) und die <b>Erbsenpistole</b> mit ${c.research.startShots} Schuss (${c.research.startShots * c.skills.pea.ammoPerShot} Erbsen). Erste Welle nach ${c.waves.firstWave} s.</p></article>
    <article><h4>Ernten</h4><p>Ein Feld hat ${c.fields.cycle.plants} Pflanzen. Reif: jeder Harkenschlag (alle ${n2(c.rake.cooldown)} s) erntet eine Pflanze, danach wächst das Feld neu. Früchte sind Munition. Jede Feldart gibt es nur einmal.</p></article>
    <article><h4>Kämpfen</h4><p>Linksklick/Leertaste schießt (PC: Maus zielt, Handy: Schießknopf ziehen). Die Harke (${c.rake.damage} Schaden) betäubt kurz. Besiegte Gegner lassen ${c.enemies.xpDrop} Erbse und leuchtende <b>Myzel-Kugeln</b> fallen.</p></article>
    <article><h4>Myzel-Kugeln = XP + Myzel</h4><p>Jede Kugel gibt XP (Team-Level) und gleich viel Myzel × Stufenfaktor (alle ${MY?.levelStep} Level einmal mehr). Level: +${c.xp.hpPerLevel} max. Leben, +${Math.round((c.research.levelSpeed ?? 0) * 100)} % Forschungstempo. Beim Level-up Auswahl A/B (noch ohne Wirkung).</p></article>
    <article><h4>Truhe durchwühlen</h4><p>Aktion halten an der Truhe: alle ${R?.time} s ein Fund. ${R?.weights.known} % bekannte Frucht, ${R?.weights.fresh} % neue Frucht, ${R?.weights.three} % drei Früchte, ${R?.weights.seed} % ein neuer Samen. Samen gehören dem Team.</p></article>
    <article><h4>Thinktank (Forschung)</h4><p>Daneben meditieren (Aktion halten) treibt die Forschung. Derzeit nur Gebäude, in fester Reihenfolge: ${(c.research.nodes ?? []).filter((n: any) => n.tree === 'bau').map((n: any) => `${c.names.fields[n.ref] ?? n.ref} (${n.time} s)`).join(' → ')}.</p></article>
    <article><h4>Wildpilze → Soil → Samen</h4><p>Am Rand (${c.mushrooms.ring.join('–')} m) ploppen Pilze. Der Pilzkomposter macht aus Pilzpunkten ein leeres Beet (Soil: ${S?.cost} Punkte + ${S?.step} je weiteres, ${S?.time} s Arbeit). Dort pflanzt man einen Samen: ein neues Feld, und mit ihm kommt seine Waffe.</p></article>
    <article><h4>Feld bringt Waffe</h4><p>${Object.entries(c.fieldWeapons ?? {}).map(([f, w]) => `${c.names.fields[f]} → ${(w as string[]).map(x => c.names.skills[x]).join(', ')}`).join(' · ')}. Jede neue Waffe bringt ${c.research.weaponShots} Schuss mit.</p></article>
    <article><h4>Saftpresse</h4><p>${J?.cost} Früchte + ${J?.time} s Arbeit = ein Saft, der <b>einer Waffe</b> einen Debuff gibt: ${Object.entries(J?.effects ?? {}).map(([f, e]: any) => `${c.names.items[f]} ${J.fxNames[e.fx]}`).join(', ')}. Wirkt höchstens alle ${J?.interval} s, derselbe Saft n-mal: ${J?.interval}/n s.</p></article>
    <article><h4>Myzellenbatterie</h4><p>In der Myzellenmanufaktur: ${MY?.battery.cost} Myzel + ${MY?.battery.time} s Arbeit. Ins Feld gesetzt (max. ${MY?.max}) erntet es sich selbst und verbraucht ${MY?.drain} Myzel/s je Batterie. In der Truhe repariert sie ${c.chest.battery?.regen} Leben/s.</p></article>
    <article><h4>Spieler</h4><p>${c.player.hp} Leben + ${c.player.shield.hp} Schild (lädt ${c.player.shield.regen}/s nach ${c.player.shield.regenDelay} s ohne Treffer). ${c.player.speed} m/s, Sprint ×${c.player.sprint.speed} für ${c.player.sprint.duration} s. Gegnerschaden am Spieler ×${c.player.damageTaken}. Wiederbelebung nach ${c.player.respawnBase} s (+${c.player.respawnPerDeath} s je weiterem Tod).</p></article>`;
  };

  // ---------- 2 Balance auf einen Blick ----------
  const s2 = section('balance', 'Balance', 'Balance auf einen Blick', 'Die zentralen Kennzahlen: reicht die Feuerkraft, reicht die Munition, wie schnell wächst das Team? Modell: alle Gegner einer Welle müssen innerhalb ihrer Kampfzeit besiegt werden.');
  const g2 = block(s2.el, 'grid');
  const c2a = card(g2, 'Feuerkraft: Gegnerleben pro Sekunde', 'Bedarf = Summe aller Gegnerleben der Welle (inkl. Elite, Schild, Boss) ÷ Kampfzeit (Spawn-Fenster + Countdown). Waffen-DPS = Schaden je Schuss × Trefferquote ÷ Abklingzeit, Dauerfeuer, ein Ziel, × Spieler (jeder schießt mit allem gleichzeitig, also ein Bestwert). Liegt der Bedarf über der Waffe, kommen Gegner durch.');
  const c2b = card(g2, 'Munition: Erbsen pro Welle', 'Bedarf = Gegnerleben ÷ Schaden je Erbse (Erbsenpistole, Trefferquote). Angebot = Drops (1 Erbse je Gegner, Elite mehr) + Erbsenfeld, wenn man den eingestellten Anteil von Kampf + Pause erntet.');
  const lk2 = block(c2b.parentElement!, 'lk');
  localKnob(lk2, 'Anteil Zeit am Erbsenfeld', () => view.harvestShare, v => view.harvestShare = v, 0, 1, .05, v => `${Math.round(v * 100)} %`);
  const c2c = card(g2, 'Team-Level nach Welle', 'Modell: der eingestellte Anteil der Gegner wird besiegt, alle Myzel-Kugeln eingesammelt. Bosse in Welle 10 und 20 markiert.');
  const c2d = card(g2, 'Spieler: Treffer bis K.O.', 'Leben (mit Level-Bonus aus dem Level-Modell) + Schild ÷ Schaden eines Treffers. Nahkampf eines Umärmlings, Rammen eines Rammporlings, Stampfer eines Stelzstumpfs.');
  s2.render = () => {
    const pea = WP.find(w => w.id === 'pea')!, wsh = WP.find(w => w.id === 'wshot'), asp = WP.find(w => w.id === 'asp'), lem = WP.find(w => w.id === 'lemon');
    const need = WS.map(s => s.hpTotal * opts.killShare / s.fight);
    const P = opts.players, pp = P > 1 ? ` ×${P}` : '';
    const ser: Series[] = [{ name: 'Bedarf: Leben/s', color: 'var(--ink)', values: need, width: 2.5 }, { name: 'Erbsenpistole' + pp, color: WC.pea, values: WS.map(() => pea.dps * P), dash: true }];
    if (wsh) ser.push({ name: '+ Schrotflinte', color: WC.wshot, values: WS.map(() => (pea.dps + wsh.dps) * P), dash: true });
    if (wsh && lem) ser.push({ name: '+ Citrateaser', color: WC.lemon, values: WS.map(() => (pea.dps + wsh.dps + lem.dps) * P), dash: true });
    if (wsh && lem && asp) ser.push({ name: '+ Spargel-Armbrust', color: WC.asp, values: WS.map(() => (pea.dps + wsh.dps + lem.dps + asp.dps) * P), dash: true });
    lineChart(c2a, { xs: xsW(), series: ser, ...waveOpts, yFmt: n0, bands: nightBands(), marks: bossMarks() });
    const peaField = M.crops(cfg, opts, view.fieldLv, view.fert, 0).find(c => c.id === 'pea');
    const drops = WS.map(s => (s.count + s.elites * (cfg.enemies.elite.xpMultiplier - 1)) * cfg.enemies.xpDrop * opts.killShare);
    const field = WS.map(s => (peaField?.perMin ?? 0) / 60 * (s.fight + s.pause) * view.harvestShare);
    lineChart(c2b, { xs: xsW(), series: [
      { name: 'Bedarf (Erbsenpistole)', color: 'var(--ink)', values: WS.map(s => s.hpTotal * opts.killShare / pea.dmgPerAmmo), width: 2.5 },
      { name: 'Drops', color: WC.pea, values: drops, dash: true },
      { name: 'Drops + Erbsenfeld', color: 'var(--s3)', values: drops.map((d, i) => d + field[i]) },
    ], ...waveOpts, yFmt: n0, bands: nightBands(), marks: bossMarks() });
    lineChart(c2c, { xs: xsW(), series: [{ name: 'Team-Level', color: 'var(--s5)', values: LV.map(l => l.lvFrac) }], ...waveOpts, yFmt: n0, bands: nightBands(), marks: bossMarks() });
    const sh = cfg.player.shield?.hp ?? 0;
    const hits = (k: 'melee' | 'ram' | 'stomp') => WS.map((s, i) => (LV[Math.max(0, i - 1)]?.hpMax ?? cfg.player.hp) + sh).map((hp, i) => hp / M.enemyHits(cfg, opts, i + 1)[k]);
    lineChart(c2d, { xs: xsW(), series: [{ name: 'Umärmling-Nahkampf', color: EC.raccoon, values: hits('melee') }, { name: 'Rammporling rammt', color: EC.sheep, values: hits('ram') }, { name: 'Stelzstumpf stampft', color: EC.stump, values: hits('stomp') }], ...waveOpts, yFmt: n1, bands: nightBands(), marks: bossMarks() });
  };

  // ---------- 3 Wellen und Gegner ----------
  const s3 = section('wellen', 'Wellen', 'Wellen und Gegner-Scaling', '');
  const mech3 = block(s3.el, 'mech');
  knobs(s3.el, 'Stellschrauben Wellen und Gegner', [
    { path: 'waves.countMultiplier', label: 'Gegnerzahl-Faktor', min: .3, max: 2, step: .05 },
    { path: 'waves.sizeStart', label: 'Gruppengröße Welle 1', min: 1, max: 10, step: .5 },
    { path: 'waves.sizePerWave', label: 'Gruppe + je Welle', min: 0, max: .5, step: .01 },
    { path: 'waves.finalMultiplier', label: 'Schlussgruppe ×', min: 1, max: 5, step: .1 },
    { path: 'waves.gapStart', label: 'Abstand Gruppen Welle 1', min: 2, max: 15, step: .5, unit: 's' },
    { path: 'waves.gapPerWave', label: 'Abstand − je Welle', min: 0, max: .2, step: .01, unit: 's' },
    { path: 'waves.durationStart', label: 'Spawn-Fenster Welle 1', min: 10, max: 120, step: 1, unit: 's' },
    { path: 'waves.durationPerWave', label: 'Spawn-Fenster + je Welle', min: 0, max: 6, step: .1, unit: 's' },
    { path: 'waves.pauseStart', label: 'Pause', min: 0, max: 180, step: 5, unit: 's' },
    { path: 'waves.early.size', label: 'Früher Schub: Anzahl ×', min: 1, max: 2, step: .05 },
    { path: 'waves.early.hp', label: 'Früher Schub: Leben ×', min: 1, max: 2, step: .05 },
    { path: 'waves.early.until', label: 'Früher Schub bis Welle', min: 2, max: 48, step: 1 },
    { path: 'enemies.scaling.hp.linear', label: 'Leben + je Welle', min: 0, max: .15, step: .005 },
    { path: 'enemies.scaling.hp.growth', label: 'Leben × je Welle', min: 1, max: 1.06, step: .002 },
    { path: 'enemies.scaling.damage.linear', label: 'Schaden + je Welle', min: 0, max: .1, step: .005 },
    { path: 'enemies.scaling.damage.growth', label: 'Schaden × je Welle', min: 1, max: 1.06, step: .002 },
    { path: 'dayNight.night.size', label: 'Nacht: Anzahl ×', min: 1, max: 2, step: .05 },
    { path: 'dayNight.night.hp', label: 'Nacht: Leben ×', min: 1, max: 2, step: .05 },
    { path: 'dayNight.night.damage', label: 'Nacht: Schaden ×', min: 1, max: 2, step: .05 },
    { path: 'enemies.elite.chanceMax', label: 'Elite-Anteil max.', min: 0, max: .2, step: .01 },
    { path: 'enemies.raccoon.hp', label: 'Umärmling Leben', min: 2, max: 30, step: .2 },
    { path: 'enemies.panda.hp', label: 'Hexenringler Leben', min: 2, max: 30, step: .2 },
    { path: 'enemies.stump.hp', label: 'Stelzstumpf Leben', min: 5, max: 100, step: 1 },
    { path: 'waves.types.panda.weight', label: 'Gewicht Hexenringler', min: 0, max: 2, step: .05 },
    { path: 'waves.types.toad.weight', label: 'Gewicht Hüpfbovist', min: 0, max: 2, step: .05 },
    { path: 'waves.types.hedgehog.weight', label: 'Gewicht Igelstäubling', min: 0, max: 2, step: .05 },
    { path: 'waves.types.sheep.weight', label: 'Gewicht Rammporling', min: 0, max: 2, step: .05 },
    { path: 'waves.types.stump.weight', label: 'Gewicht Stelzstumpf', min: 0, max: 1, step: .01 },
  ]);
  const g3 = block(s3.el, 'grid');
  const c3a = card(g3, 'Gegner pro Welle, nach Art', 'Monte-Carlo über den echten Wellenplan (160 Würfe je Welle, fester Seed): Gruppen im Takt, Größe wächst in der Welle von 50 auf 150 %, Schlussgruppe, Rudelgrößen je Art. Nicht berücksichtigt: Obergrenze gleichzeitig lebender Gegner und dass überzählige Rammporlinge/Stelzstümpfe als Umärmlinge kommen.');
  const ek = block(c3a.parentElement!, 'lk'); const eb = document.createElement('label'); eb.className = 'chk'; eb.innerHTML = `<input type="checkbox"> Spargel- oder Preiselbeerfeld steht (Hexenringler ab Welle 2)`; ek.appendChild(eb);
  eb.querySelector('input')!.addEventListener('change', e => { opts.early = (e.target as HTMLInputElement).checked; update(); });
  const c3b = card(g3, 'Leben je Gegner', 'Grundleben × Wellenfaktor (growth^(w−1) + linear·(w−1)) × früher Schub × Nacht × Koop. Rammporling inkl. Schild. Elite: ×' + '<span data-v="elite"></span>.');
  const c3c = card(g3, 'Gesamtleben und Myzel-XP pro Welle', 'Summe über alle Gegner der Welle inkl. Elite-Anteil und Boss.');
  const c3d = card(g3, 'Schaden eines Treffers am Spieler', 'Grundschaden × Wellenfaktor × Nacht × player.damageTaken. Schild fängt zuerst ab.');
  const c3e = card(g3, 'Wellendauer', 'Spawn-Fenster = durationStart + durationPerWave·(w−1); Kampfzeit = + Countdown; danach die Pause.');
  const c3f = card(g3, 'Wachstumsfaktoren', 'Multiplikatoren gegenüber Welle 1 (ohne frühen Schub = gestrichelt).');
  const t3 = card(block(s3.el, 'grid one'), 'Gegner-Steckbriefe');
  s3.render = () => {
    const c = cfg, W = c.waves, E = c.enemies;
    mech3.innerHTML = `
    <article><h4>Aufbau einer Welle</h4><p>Gruppen alle ${W.gapStart} s (−${W.gapPerWave} s je Welle, min. ${W.gapMin} s, ±${Math.round(W.gapJitter * 100)} % Zufall) über das Spawn-Fenster. Grundgröße ${W.sizeStart} + ${W.sizePerWave} je Welle (max. ${W.sizeMax}) × ${W.countMultiplier}. Innerhalb der Welle wächst die Gruppe von ${W.rampFrom * 100} auf ${W.rampTo * 100} %, am Ende eine Schlussgruppe ×${W.finalMultiplier}. Welle 1: genau ${W.firstWaveEnemies} Umärmlinge (× Faktoren).</p></article>
    <article><h4>Rudel und Richtungen</h4><p>Jede Art kommt als Rudel aus einer Richtung (${Object.entries(W.types).filter(([t]: any) => E[t] && t !== 'squirrel').map(([t, x]: any) => `${name(t)} ${x.group?.join('–') ?? 1}`).join(', ')}). Richtungen je Gruppe: ${W.directionsStart}, alle ${W.directionEveryWaves} Wellen eine mehr, max. ${W.directionsMax}. Gegner steigen aus Schluchten oder frischen Rissen.</p></article>
    <article><h4>Tag und Nacht</h4><p>${c.dayNight.dayWaves} Tag- + ${c.dayNight.nightWaves} Nachtwellen = ein Tag. Nachts: Anzahl ×${c.dayNight.night.size}, Leben ×${c.dayNight.night.hp}, Schaden ×${c.dayNight.night.damage}.</p></article>
    <article><h4>Früher Schub</h4><p>Welle 1: Anzahl ×${W.early?.size}, Leben ×${W.early?.hp}, läuft bis Welle ${W.early?.until} linear auf ×1 aus.</p></article>
    <article><h4>Elite</h4><p>Ab Welle ${E.elite.fromWave}: ${E.elite.chanceStart * 100} % + ${E.elite.chancePerWave * 100} % je Welle, max. ${E.elite.chanceMax * 100} %. ×${E.elite.scale} Größe, ×${E.elite.hp} Leben, ×${E.elite.damage} Schaden, ×${E.elite.xpMultiplier} XP. Stelzstümpfe nie.</p></article>
    <article><h4>Ende der Welle</h4><p>Läuft der Countdown ab, drehen alle (außer dem Boss) um und verschwinden in ${W.leaveTime} s. Gleichzeitig höchstens ${E.maxAlive} Gegner (× Koop-Faktor).</p></article>`;
    c3b.parentElement!.querySelector('[data-v=elite]')!.textContent = String(E.elite.hp);
    const types = M.ENEMY_ORDER.filter(t => WS.some(s => (s.byType[t] ?? 0) > 0));
    lineChart(c3a, { xs: xsW(), series: [{ name: 'Gesamt', color: 'var(--ink)', values: WS.map(s => s.count), width: 2.5 }, ...types.map(t => ({ name: name(t), color: EC[t], values: WS.map(s => s.byType[t] ?? 0) }))], ...waveOpts, yFmt: n0, bands: nightBands(), marks: bossMarks() });
    lineChart(c3b, { xs: xsW(), series: M.ENEMY_ORDER.filter(t => E[t]).map(t => ({ name: name(t), color: EC[t], values: WS.map(s => s.w >= (W.types[t]?.from ?? 1) || t === 'raccoon' ? s.hp[t] : null) })), ...waveOpts, yFmt: n1, bands: nightBands() });
    const maxHp = Math.max(...WS.map(s => s.hpTotal)), maxXp = Math.max(...WS.map(s => s.xpTotal));
    lineChart(c3c, { xs: xsW(), series: [{ name: `Gesamtleben (max ${n0(maxHp)})`, color: 'var(--s8)', values: WS.map(s => s.hpTotal / maxHp * 100) }, { name: `Myzel-XP (max ${n0(maxXp)})`, color: 'var(--s7)', values: WS.map(s => s.xpTotal / maxXp * 100) }], ...waveOpts, yFmt: v => `${n0(v)} %`, yMax: 100, bands: nightBands(), marks: bossMarks() });
    const H = WS.map(s => M.enemyHits(cfg, opts, s.w));
    lineChart(c3d, { xs: xsW(), series: [{ name: 'Nahkampf', color: EC.raccoon, values: H.map(h => h.melee) }, { name: 'Nahkampf Elite', color: EC.raccoon, values: H.map(h => h.eliteMelee), dash: true }, { name: 'Rammen', color: EC.sheep, values: H.map(h => h.ram) }, { name: 'Stachel', color: EC.hedgehog, values: H.map(h => h.puff) }, { name: 'Stampfer', color: EC.stump, values: H.map(h => h.stomp) }], ...waveOpts, yFmt: n1, bands: nightBands() });
    lineChart(c3e, { xs: xsW(), series: [{ name: 'Spawn-Fenster', color: 'var(--s1)', values: WS.map(s => s.spawn) }, { name: 'Kampfzeit', color: 'var(--s2)', values: WS.map(s => s.fight) }, { name: 'Pause', color: 'var(--s3)', values: WS.map(s => s.pause) }], ...waveOpts, yFmt: v => mmss(v) });
    lineChart(c3f, { xs: xsW(), series: [
      { name: 'Leben', color: 'var(--s8)', values: WS.map(s => M.waveScale(cfg, s.w).hp) }, { name: 'Leben ohne Schub', color: 'var(--s8)', values: WS.map(s => M.waveScale(cfg, s.w).hpRaw), dash: true },
      { name: 'Schaden', color: 'var(--s2)', values: WS.map(s => M.waveScale(cfg, s.w).damage) },
      { name: 'Gruppengröße', color: 'var(--s1)', values: WS.map(s => M.groupBase(cfg, opts, s.w) / M.groupBase(cfg, opts, 1)) },
      { name: 'XP je Kill', color: 'var(--s5)', values: WS.map(s => M.xpPerKill(cfg, opts, s.w, 'raccoon', false) / M.xpPerKill(cfg, opts, 1, 'raccoon', false)) },
    ], ...waveOpts, yFmt: v => '×' + n1(v), bands: nightBands() });
    const row = (t: string) => { const D = E[t], T = W.types[t] ?? {}; const sp: string[] = [];
      if (D.aggroSpeed) sp.push(`Aggro ${D.aggroSpeed} m/s`); if (D.chest) sp.push('geht zur Truhe'); if (D.fleeBelow) sp.push(`flieht unter ${D.fleeBelow * 100} %`);
      if (D.prefersFields) sp.push(`frisst ${D.prefersFields.map((f: string) => c.names.fields[f] ?? f).join(', ')}`); if (D.shield) sp.push(`Schild ${D.shield}`); if (D.ramDamage) sp.push(`Rammt ${D.ramDamage} + ${D.ramStun} s Stun`);
      if (D.puffDamage) sp.push(`Stachel ${D.puffDamage} alle ${D.puffEvery} s`); if (D.poisonDamage) sp.push(`Zunge: Gift ${D.poisonTicks}×${D.poisonDamage}`); if (D.meleeDamage) sp.push(`Stampfer ${D.meleeDamage} alle ${D.meleeInterval} s, Feld ${D.fieldDamage}`);
      if (D.deflect) sp.push(`${D.deflect * 100} % Beeren/Körner prallen ab`); if (D.dmgTaken) sp.push('Schaden ' + Object.entries(D.dmgTaken).map(([k, v]) => `${k} ×${v}`).join(', ')); if (D.resist) sp.push(`resistent: ${D.resist.join(', ')}`); if (D.xpMul) sp.push(`×${D.xpMul} XP`); if (D.heavy) sp.push('kein Rückstoß');
      return `<tr><td><i class="sw" style="--c:${EC[t]}"></i>${name(t)}<small>${t}</small></td><td>${D.hp}</td><td>${D.speed}</td><td>${T.from ?? '–'}</td><td>${T.weight ?? '–'}</td><td>${T.group?.join('–') ?? '–'}</td><td class="wrap">${sp.join(' · ')}</td></tr>`; };
    t3.innerHTML = `<div class="tbl"><table><thead><tr><th>Pilzwesen</th><th>Leben</th><th>m/s</th><th>ab Welle</th><th>Gewicht</th><th>Rudel</th><th>Besonderheiten</th></tr></thead><tbody>${M.ENEMY_ORDER.filter(t => E[t]).map(row).join('')}</tbody></table></div><p class="note">Nahkampf aller Gegner: ${E.meleeDamage} Schaden alle ${E.meleeInterval} s. Aggro-Radius ${E.aggroRadius} m (sonst greifen sie Felder an). Resistenz = ${E.resistance * 100} % weniger Schaden. Igel-Rolle: ${(E.variants?.f_qualle ?? 0) * 100} % sehen aus wie Nesselquallen.</p>`;
  };

  // ---------- 4 Bosse ----------
  const s4 = section('bosse', 'Bosse', 'Bosse', '');
  knobs(s4.el, 'Stellschrauben Bosse', [
    { path: 'enemies.boss.frost.hpEnemies', label: 'Frost-Umärmling: Leben in Umärmlingen', min: 20, max: 300, step: 5 },
    { path: 'enemies.boss.frost.dmgPct', label: 'Frost: Pfeil/Klumpen % Start-Leben', min: .05, max: 1, step: .05 },
    { path: 'enemies.boss.frost.meleeDamage', label: 'Frost: Nahkampf', min: 1, max: 20, step: .5 },
    { path: 'enemies.boss.earth.hpEnemies', label: 'Erdpilz: Leben in Umärmlingen', min: 20, max: 400, step: 5 },
    { path: 'enemies.boss.earth.rift.dmgPct', label: 'Erdpilz: Erdriss % Start-Leben', min: .05, max: 1, step: .05 },
    { path: 'enemies.boss.earth.meleeDamage', label: 'Erdpilz: Nahkampf', min: 1, max: 20, step: .5 },
  ]);
  const g4 = block(s4.el, 'grid');
  s4.render = () => {
    g4.innerHTML = '';
    const B = cfg.enemies.boss, pea = WP.find(w => w.id === 'pea')!, php = cfg.player.hp;
    (B.waves ?? []).forEach((w: number, i: number) => {
      const kind = (B.kinds ?? [])[i], F = B[kind] ?? {}, hp = M.bossHp(cfg, opts, i), G = M.waveScale(cfg, w), melee = (F.meleeDamage ?? B.meleeDamage) * G.damage * cfg.player.damageTaken;
      const atk: [string, string][] = kind === 'frost' ? [
        [`Pfeilkreis`, `${F.spin.turns} Drehungen à ${F.spin.turnTime} s, alle ${F.spin.step}° ein Pfeil (${F.spin.speed} m/s, ${F.spin.range} m): ${n0(F.dmgPct * php)} Schaden + ${F.freeze} s eingefroren`],
        [`Frostklumpen`, `${F.hail.volleys} Salven alle ${F.hail.every} s, ${F.hail.count.join('–')} Klumpen je Spieler in ${F.hail.area} m, Schatten ${F.hail.shadow} s vorher: ${n0(F.dmgPct * php)} Schaden + Freeze`],
        [`Eisboden`, `alles friert ein (Felder, Autoernte, Tiere), ${F.ice.charge} s Aufladen, Rammen mit ${F.ice.ramSpeed} m/s: ${n0(F.ice.dmgPct * php)} Schaden, ${F.ice.knockback} m Rückstoß`],
      ] : kind === 'earth' ? [
        [`Erdriss`, `${F.rift.speed} m/s, ${F.rift.length} m lang, ${F.rift.width} m breit: ${n0(F.rift.dmgPct * php)} Schaden; Tentakel daneben ${n0(F.rift.tentaclePct * php)} + ${F.rift.thorns} s Dornen`],
        [`Helfer`, `${F.summon.spots} Stellen × ${F.summon.each} Gegner (${F.summon.types.map(name).join('/')}) in ${F.summon.distance} m um den Spieler`],
        [`Baumstamm-Rollen`, `${F.roll.count}× quer über den Garten, ${F.roll.speed} m/s, ${F.roll.length} m breit: ${n0(F.roll.dmgPct * php)} Schaden + ${F.roll.stun} s Stun`],
      ] : [];
      const body = card(g4, `Welle ${w}: ${kind === 'frost' ? 'Frost-Umärmling' : kind === 'earth' ? 'Erdpilz (Stelzstumpf)' : 'Boss'}`, `Leben = Umärmling-Leben × ${F.hpEnemies ?? B.hpEnemies} × Wellenfaktor ${n2(G.hp)} × Koop. Kein Nachtfaktor. Prozent-Schaden bezieht sich auf ${php} Start-Leben und wächst nicht mit der Welle. Zeit bis Kill = Leben ÷ DPS, ohne Ausweichen.`);
      const ttk = (dps: number) => dps > 0 ? mmss(hp / (dps * opts.players)) : '–';
      const all = WP.filter(x => x.avail !== 'off' && x.id !== 'rake').reduce((a, x) => a + x.dps, 0);
      body.innerHTML = `<div class="tiles sm">${[['Leben', n0(hp)], ['Tempo', `${F.speed ?? B.speed} m/s`], ['Nahkampf', n1(melee)], ['Größe', `×${F.scale ?? B.scale}`]].map(([k, v]) => `<div class="tile"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
        <ul class="atk">${atk.map(([k, v]) => `<li><b>${k}</b> ${v}</li>`).join('')}</ul><p class="small">Angriffe der Reihe nach, dazwischen ${F.walkTime} s laufen, ${F.windup} s Vorwarnung. Mauer-Schaden ${F.wallDamage}. Myzel-XP: ${cfg.xp.orbs.boss}.</p>
        <div class="kpis"><div>Zeit bis Kill mit Erbsenpistole${opts.players > 1 ? ` (${opts.players} Spieler)` : ''} <b>${ttk(pea.dps)}</b></div><div>mit allen Feldwaffen zusammen <b>${ttk(all)}</b></div></div>`;
    });
  };

  // ---------- 5 Waffen ----------
  const s5 = section('waffen', 'Waffen', 'Waffen', 'Derzeit kommt jede Waffe automatisch mit ihrem Feld (fieldWeapons). Waffen-Upgrades sind im Techtree ausgeschaltet; die Regler „Upgrade-Stufe“ zeigen, was sie bewirken würden.');
  knobs(s5.el, 'Stellschrauben Waffen', [
    { path: 'skills.pea.damage', label: 'Erbsenpistole Schaden', min: 5, max: 60, step: 1 },
    { path: 'skills.pea.cooldown', label: 'Erbsenpistole Abklingzeit', min: .1, max: 1.5, step: .01, unit: 's' },
    { path: 'skills.pea.ammoPerShot', label: 'Erbsen je Schuss', min: 1, max: 6, step: 1 },
    { path: 'skills.wshot.damage', label: 'Schrotflinte Schaden je Korn', min: .5, max: 10, step: .1 },
    { path: 'skills.wshot.pellets', label: 'Schrotflinte Körner', min: 1, max: 15, step: 1 },
    { path: 'skills.wshot.cooldown', label: 'Schrotflinte Abklingzeit', min: .1, max: 1.5, step: .01, unit: 's' },
    { path: 'skills.asp.damage', label: 'Armbrust Schaden je Bolzen', min: 5, max: 50, step: 1 },
    { path: 'skills.asp.cooldown', label: 'Armbrust Abklingzeit Salve', min: .2, max: 2, step: .02, unit: 's' },
    { path: 'skills.lemon.damage', label: 'Citrateaser Schaden', min: 5, max: 80, step: 1 },
    { path: 'skills.lemon.cooldown', label: 'Citrateaser Abklingzeit', min: .2, max: 2, step: .05, unit: 's' },
    { path: 'skills.cab.damage', label: 'Kohlmine Schaden', min: 1, max: 30, step: .25 },
    { path: 'rake.damage', label: 'Harke Schaden', min: 1, max: 20, step: .5 },
    { path: 'upgrades.damagePerLevel', label: 'Upgrade: Schaden + je Stufe', min: 0, max: 1, step: .05 },
    { path: 'upgrades.cooldownPerLevel', label: 'Upgrade: Abklingzeit − je Stufe', min: 0, max: .3, step: .01 },
  ]);
  const lk5 = block(s5.el, 'lk row');
  localKnob(lk5, 'Upgrade-Stufe Schaden', () => view.upDmg, v => view.upDmg = v, 0, 5, 1, n0);
  localKnob(lk5, 'Upgrade-Stufe Abklingzeit', () => view.upCd, v => view.upCd = v, 0, 5, 1, n0);
  const g5 = block(s5.el, 'grid');
  const c5a = card(g5, 'DPS je Waffe (ein Ziel, Dauerfeuer)', 'Schaden je Schuss × Trefferquote ÷ Abklingzeit. Flächen-, Ketten- und Durchschuss-Schaden zählen hier nicht mit (siehe Tabelle „Ziele“).');
  const c5b = card(g5, 'Schaden je Munition', 'Wie viel Gegnerleben eine Frucht abbaut. Wichtig für die Munitionsbilanz.');
  const c5c = card(g5, 'Treffer bis zum Kill', ''); c5c.parentElement!.classList.add('span');
  const tk = block(c5c.parentElement!, 'lk'); const sel = document.createElement('select'); sel.innerHTML = M.ENEMY_ORDER.map(t => `<option value="${t}">${name(t)}</option>`).join(''); tk.append('Gegner: ', sel);
  sel.addEventListener('change', () => { view.ttkType = sel.value; update(); });
  const t5 = card(block(s5.el, 'grid one'), 'Alle Waffen');
  s5.render = () => {
    const act = WP.filter(w => w.avail !== 'off'), rest = WP.filter(w => w.avail === 'off');
    barChart(c5a, [...act, ...rest].map(w => ({ label: w.name, value: w.dps, color: w.avail === 'off' ? 'var(--ink3)' : WC[w.id], sub: w.avail === 'off' ? 'nicht im Spiel' : w.field ? `${cfg.names.fields[w.field]}` : 'Start' })), n1);
    barChart(c5b, [...act, ...rest].filter(w => w.ammo > 0).map(w => ({ label: w.name, value: w.dmgPerAmmo, color: w.avail === 'off' ? 'var(--ink3)' : WC[w.id], sub: `${w.ammo} je Schuss` })), n1);
    const t = view.ttkType;
    lineChart(c5c, { xs: xsW(), series: act.filter(w => w.id !== 'cab').map(w => ({ name: w.name, color: WC[w.id], step: true, values: WS.map(s => Math.ceil(s.hp[t] / Math.max(.01, w.perShot * view.hit * (cfg.enemies[t].dmgTaken?.[w.id] ?? 1) * (cfg.enemies[t].resist?.includes(w.id) ? 1 - cfg.enemies.resistance : 1)) - 1e-9)) })), ...waveOpts, yFmt: n0, bands: nightBands() });
    c5c.parentElement!.querySelector('.note')?.remove();
    block(c5c.parentElement!, 'note', `Schüsse (bzw. Salven) bis ${name(t)} fällt, mit Resistenz/Schadensfaktor der Art, Trefferquote ${Math.round(view.hit * 100)} %. Eine Stufe tiefer = ein Schuss weniger.`);
    t5.innerHTML = `<div class="tbl"><table><thead><tr><th>Waffe</th><th>kommt mit</th><th>Schaden/Schuss</th><th>Abklingzeit</th><th>DPS</th><th>Munition/Schuss</th><th>Munition/s</th><th>Reichweite</th><th>Ziele</th><th>Besonderheit</th></tr></thead><tbody>${WP.map(w => `<tr class="${w.avail === 'off' ? 'off' : ''}"><td><i class="sw" style="--c:${WC[w.id]}"></i>${w.name}</td><td>${w.avail === 'start' ? 'Start' : w.field ? cfg.names.fields[w.field] : 'derzeit nicht'}</td><td>${n1(w.perShot)}</td><td>${n2(w.cd)} s</td><td><b>${n1(w.dps)}</b></td><td>${w.ammo}</td><td>${n1(w.ammoPerS)}</td><td>${n1(w.range)} m</td><td>${w.hitsPer > 1 ? '≈' + n1(w.hitsPer) : '1'}</td><td class="wrap">${w.note}</td></tr>`).join('')}</tbody></table></div><p class="note">„Ziele“ = grobe Schätzung, wie viele Gegner ein Schuss im Mittel trifft (Durchschuss, Kette, Fläche). Saft-Debuffs kommen dazu (Abschnitt Truhe &amp; Gebäude).</p>`;
  };

  // ---------- 6 Felder und Ernte ----------
  const s6 = section('ernte', 'Ernte', 'Felder und Ernte', '');
  const mech6 = block(s6.el, 'mech');
  knobs(s6.el, 'Stellschrauben Felder', [
    { path: 'fields.cycle.grow', label: 'Wachstum Standard', min: 2, max: 30, step: .5, unit: 's' },
    { path: 'fields.cycle.plants', label: 'Pflanzen je Feld', min: 1, max: 12, step: 1 },
    { path: 'rake.cooldown', label: 'Harkenschlag-Takt', min: .1, max: 1, step: .01, unit: 's' },
    { path: 'plants.wheat.amount', label: 'Weizen je Pflanze', min: 1, max: 6, step: 1 },
    { path: 'plants.cab.grow', label: 'Kohl Wachstum', min: 2, max: 30, step: .5, unit: 's' },
    { path: 'plants.chili.amount', label: 'Chilis je Pflanze', min: 1, max: 12, step: 1 },
    { path: 'plants.asp.amount', label: 'Spargel je Pflanze', min: 1, max: 6, step: 1 },
    { path: 'fields.upgrade.factor', label: 'Feld-Upgrade: Zeit × je Stufe', min: .5, max: 1, step: .01 },
    { path: 'compost.yield', label: 'Dünger: + Ertrag je Stufe', min: 0, max: .5, step: .05 },
    { path: 'mycel.times.0', label: 'Autoernte 1 Batterie', min: 5, max: 60, step: 1, unit: 's' },
    { path: 'mycel.times.4', label: 'Autoernte 5 Batterien', min: 2, max: 60, step: 1, unit: 's' },
  ]);
  const lk6 = block(s6.el, 'lk row');
  localKnob(lk6, 'Batterien im Feld', () => view.myc, v => view.myc = v, 0, 5, 1, n0);
  localKnob(lk6, 'Feld-Upgrade-Stufe', () => view.fieldLv, v => view.fieldLv = v, 0, 5, 1, n0);
  localKnob(lk6, 'Düngerstufe', () => view.fert, v => view.fert = v, 0, 5, 1, n0);
  const g6 = block(s6.el, 'grid');
  const c6a = card(g6, 'Früchte pro Minute je Feld', 'Von Hand: Erntezyklus = Wachstum + Pflanzen × Schläge × Harken-Takt, man erntet sofort, wenn es reif ist. Mit Batterien: Wachstum + Autoernte-Zeit. Ertrag ohne Feld-Leben-Verlust.');
  const c6b = card(g6, 'Ertrag nach Batterien im Feld', 'Früchte/min eines Feldes mit 0 (von Hand) bis 5 Myzellenbatterien (bei 0 = sofort von Hand geerntet).');
  const t6 = card(block(s6.el, 'grid one'), 'Erntetabelle');
  s6.render = () => {
    const c = cfg, Cy = c.fields.cycle;
    mech6.innerHTML = `<article><h4>Erntezyklus</h4><p>Ein Feld wächst (Standard ${Cy.grow} s), dann ist es reif und wartet. Jeder Harkenschlag (${n2(c.rake.cooldown)} s) erntet 1 Pflanze (Chili braucht ${c.plants.chili?.strokes ?? 1} Schläge). Nach der letzten wächst es neu. Harken beschleunigt das Wachstum nicht.</p></article>
      <article><h4>Ertrag</h4><p>Je Pflanze plants.x.amount Früchte. Erbsen und Beeren: im Koop + (Spieler^${c.coop.xpYieldExponent} − 1) je Pflanze. Produktionsbonus und Dünger = Chance auf doppelte Ernte (Dünger +${(c.compost?.yield ?? 0) * 100} % je Stufe; derzeit macht der Pilzkomposter aber Soil statt Dünger).</p></article>
      <article><h4>Feld-Leben</h4><p>${c.fields.hp} Leben. Ertrag und Wachstum laufen mit dem Leben-Anteil. Draufstehen heilt ${c.fields.healPerSecond}/s. Feld-Upgrades (Zeit ×${c.fields.upgrade?.factor} je Stufe) sind derzeit im Techtree aus.</p></article>
      <article><h4>Autoernte</h4><p>Batterien im Feld ernten ein reifes Feld in ${c.mycel?.times.join(' / ')} s (1–5 Batterien) und verbrauchen je ${c.mycel?.drain} Myzel/s, auch in der Pause. Kein Myzel = keine Autoernte.</p></article>`;
    const rows = M.crops(cfg, opts, view.fieldLv, view.fert, view.myc);
    barChart(c6a, rows.map(r => ({ label: r.name, value: view.myc ? r.autoPerMin : r.perMin, color: WC[r.id] ?? 'var(--s1)', sub: r.ammoFor ? `→ ${cfg.names.skills[r.ammoFor]}` : 'keine Waffe' })), n1);
    const xs = [0, 1, 2, 3, 4, 5];
    lineChart(c6b, { xs, series: rows.filter(r => WC[r.id]).map(r => ({ name: r.name, color: WC[r.id], values: xs.map(n => { const q = M.crops(cfg, opts, view.fieldLv, view.fert, n).find(x => x.id === r.id)!; return n ? q.autoPerMin : q.perMin; }) })), xLabel: 'Batterien', tipX: x => x ? `${x} Batterien` : 'von Hand', yFmt: n0 });
    t6.innerHTML = `<div class="tbl"><table><thead><tr><th>Feld</th><th>Wachsen</th><th>Ernten</th><th>Zyklus</th><th>Früchte/Zyklus</th><th>pro Minute</th><th>Waffe</th><th>Schuss/min</th><th>mit ${view.myc || 1} Batt.: Zyklus</th><th>pro Minute</th><th>Myzel je Frucht</th></tr></thead><tbody>${M.crops(cfg, opts, view.fieldLv, view.fert, view.myc || 1).map(r => `<tr><td><i class="sw" style="--c:${WC[r.id] ?? 'var(--ink3)'}"></i>${r.name}</td><td>${n1(r.grow)} s</td><td>${n1(r.harvest)} s</td><td>${n1(r.cycle)} s</td><td>${n1(r.yieldPer)}</td><td><b>${n1(r.perMin)}</b></td><td>${r.ammoFor ? cfg.names.skills[r.ammoFor] : '–'}</td><td>${r.ammoFor ? n1(r.shotsPerMin) : '–'}</td><td>${n1(r.autoCycle)} s</td><td>${n1(r.autoPerMin)}</td><td>${n2(r.myzPerFruit)}</td></tr>`).join('')}</tbody></table></div>`;
  };

  // ---------- 7 Pilze und Soil ----------
  const s7 = section('pilze', 'Pilze', 'Wildpilze, Pilzkomposter und Soil', '');
  const mech7 = block(s7.el, 'mech');
  knobs(s7.el, 'Stellschrauben Pilze', [
    { path: 'mushrooms.interval', label: 'Neuer Pilz alle', min: 1, max: 30, step: .5, unit: 's' },
    { path: 'mushrooms.max', label: 'Höchstens gleichzeitig', min: 2, max: 40, step: 1 },
    { path: 'mushrooms.start', label: 'Zu Spielbeginn', min: 0, max: 20, step: 1 },
    { path: 'mushrooms.life', label: 'Verwelken nach', min: 20, max: 400, step: 5, unit: 's' },
    { path: 'mushrooms.time', label: 'Pflücken (halten)', min: .2, max: 5, step: .1, unit: 's' },
    { path: 'mushrooms.weights.common', label: 'Gewicht gewöhnlich', min: 0, max: 20, step: .5 },
    { path: 'mushrooms.weights.uncommon', label: 'Gewicht ungewöhnlich', min: 0, max: 20, step: .5 },
    { path: 'mushrooms.weights.rare', label: 'Gewicht selten', min: 0, max: 20, step: .1 },
    { path: 'mushrooms.weights.epic', label: 'Gewicht episch', min: 0, max: 20, step: .1 },
    { path: 'compost.soil.cost', label: 'Soil: Punkte für das erste', min: 1, max: 30, step: 1 },
    { path: 'compost.soil.step', label: 'Soil: + Punkte je weiteres', min: 0, max: 10, step: .5 },
    { path: 'compost.soil.time', label: 'Soil: Arbeit', min: 1, max: 60, step: 1, unit: 's' },
  ]);
  const g7 = block(s7.el, 'grid');
  const c7a = card(g7, 'Pilze am Rand, wenn niemand pflückt', 'Start + 1 Pilz je Takt, verwelken nach ihrer Lebenszeit; ist die Höchstzahl erreicht, welkt der älteste schneller.');
  const c7b = card(g7, 'Seltenheit', 'Anteil an allen neuen Pilzen (Gewicht je Art × Arten je Seltenheit) und Pilzpunkte für den Komposter.');
  const c7c = card(g7, 'Wann ist das n-te Soil fertig?', 'Wenn man jeden Pilz pflückt, sobald er erscheint (Pilzpunkte im Mittel × Takt), inkl. Startpilze, Pflücken und Arbeit am Komposter. Laufwege nicht eingerechnet, also ein Bestwert.'); c7c.parentElement!.classList.add('span');
  s7.render = () => {
    const m = M.mushroomMix(cfg), S = cfg.compost?.soil;
    mech7.innerHTML = `<article><h4>Wachstum</h4><p>Alle ${cfg.mushrooms.interval} s ein neuer Pilz im Ring ${cfg.mushrooms.ring.join('–')} m, höchstens ${cfg.mushrooms.max}, ${cfg.mushrooms.start} schon zu Beginn. Nach ${cfg.mushrooms.life} s verwelken sie. Pflücken: ${cfg.mushrooms.time} s Aktion halten aus ${cfg.mushrooms.reach} m.</p></article>
      <article><h4>Pilzpunkte</h4><p>${Object.entries(S?.points ?? {}).map(([r, p]) => `${cfg.names.rarities[r]} ${p}`).join(', ')}. Im Mittel <b>${n2(m.avgPts)}</b> Punkte je Pilz, also bei vollem Sammeln ${n1(m.avgPts * 60 / cfg.mushrooms.interval)} Punkte pro Minute. Bezahlt wird mit den häufigsten Pilzen zuerst.</p></article>
      <article><h4>Soil</h4><p>n-tes Soil kostet ${S?.cost} + ${S?.step}·(n−1) Punkte und ${S?.time} s Arbeit. Ein Soil ist ein leeres Beet; mit einem Samen aus der Truhe wird daraus ein Feld (samt Waffe).</p></article>`;
    const st = M.mushroomsStanding(cfg, 8);
    lineChart(c7a, { xs: st.map(p => p[0]), series: [{ name: 'Pilze', color: 'var(--s5)', values: st.map(p => p[1]) }], xLabel: 'Minuten', yFmt: n0, tipX: x => mmss(x * 60) + ' min', refs: [{ y: cfg.mushrooms.max, label: 'Höchstzahl' }] });
    const RC: Record<string, string> = { common: 'var(--ink2)', uncommon: 'var(--s6)', rare: 'var(--s1)', epic: 'var(--s7)' };
    barChart(c7b, Object.entries(m.byR).map(([r, s]) => ({ label: cfg.names.rarities[r] ?? r, value: s * 100, color: RC[r], sub: `${S?.points?.[r] ?? 0} Punkte · ${m.kinds.filter(k => k.rarity === r).map(k => k.name).join(', ')}`, text: `${n1(s * 100)} %` })), undefined, 100);
    const tl = M.soilTimeline(cfg, 12);
    lineChart(c7c, { xs: tl.map(x => x.n), series: [{ name: 'Minuten bis fertig', color: 'var(--s3)', values: tl.map(x => x.t / 60) }, { name: 'Punkte (kumuliert) / 10', color: 'var(--s5)', values: tl.map(x => x.cum / 10), dash: true }], xLabel: 'Soil Nr.', tipX: x => `${x}. Soil`, yFmt: n1 });
  };

  // ---------- 8 XP und Level ----------
  const s8 = section('xp', 'XP & Level', 'Spieler-XP, Level und Myzel', 'XP gibt es nur aus Myzel-Kugeln besiegter Gegner (Ernte gibt keine XP). Das Level gehört dem ganzen Team.');
  knobs(s8.el, 'Stellschrauben XP und Myzel', [
    { path: 'xp.base', label: 'XP für Level 2', min: 5, max: 200, step: 1 },
    { path: 'xp.growth', label: 'XP-Bedarf × je Level', min: 1, max: 1.15, step: .005 },
    { path: 'xp.linear', label: 'XP-Bedarf + je Level', min: 0, max: 30, step: .5 },
    { path: 'xp.orbs.perKill', label: 'XP je Kill (Welle 1)', min: .5, max: 15, step: .5 },
    { path: 'enemies.xpScale.growth', label: 'XP je Kill × je Welle', min: .9, max: 1.05, step: .001 },
    { path: 'xp.orbs.boss', label: 'XP für einen Boss', min: 0, max: 300, step: 5 },
    { path: 'xp.hpPerLevel', label: 'Leben + je Level', min: 0, max: 20, step: 1 },
    { path: 'mycel.perXp', label: 'Myzel je XP', min: 0, max: 5, step: .1 },
    { path: 'mycel.levelStep', label: 'Myzel-Stufe alle … Level', min: 1, max: 20, step: 1 },
    { path: 'mycel.drain', label: 'Verbrauch je Batterie', min: .1, max: 5, step: .05, unit: '/s' },
    { path: 'mycel.battery.cost', label: 'Batterie kostet', min: 5, max: 300, step: 5, unit: 'Myzel' },
  ]);
  const g8 = block(s8.el, 'grid');
  const c8a = card(g8, 'Team-Level nach Welle', 'Modell: der eingestellte Anteil der Gegner wird besiegt und alle Kugeln eingesammelt. Echte Läufe liegen darunter (Bot-Messung 29.11.: Level 12 bei Welle 8 mit unendlich Munition).');
  const c8b = card(g8, 'XP-Bedarf je Level', 'need(L) = round((base · growth^(L−1) + linear · (L−1)) × Spieler^' + '<span data-v="xpn"></span>)');
  const c8c = card(g8, 'XP pro Welle und je Kill', 'XP je Kill = perKill × xpScale.growth^(w−1) × Art-Faktor × Koop. Der Faktor je Kill sinkt, weil die Gegnerzahl schneller wächst.');
  const c8d = card(g8, 'Myzel: Ertrag und tragbare Batterien', 'Myzel/s = Myzel einer Welle ÷ (Kampf + Pause). Tragbare Batterien = Ertrag ÷ Verbrauch je Batterie (dauerhaft, ohne den Vorrat anzugreifen). Obergrenze: alle Gegner besiegt. Bot-Messung 29.11. (echte Läufe): Level 1–5 ≈ 1, Level 6–10 ≈ 2,4, Level 16 ≈ 4 Batterien.');
  s8.render = () => {
    c8b.parentElement!.querySelector('[data-v=xpn]')!.textContent = String(cfg.coop.xpNeedExponent);
    lineChart(c8a, { xs: xsW(), series: [{ name: 'Level', color: 'var(--s5)', values: LV.map(l => l.lvFrac), step: false }, { name: 'max. Leben / 10', color: 'var(--s8)', values: LV.map(l => l.hpMax / 10), dash: true }], ...waveOpts, yFmt: n1, bands: nightBands(), marks: bossMarks() });
    const Ls = Array.from({ length: 40 }, (_, i) => i + 1); let cum = 0;
    lineChart(c8b, { xs: Ls, series: [{ name: 'XP für nächstes Level', color: 'var(--s5)', values: Ls.map(L => M.need(cfg, opts, L)) }, { name: 'kumuliert / 10', color: 'var(--s1)', values: Ls.map(L => (cum += M.need(cfg, opts, L)) / 10), dash: true }], xLabel: 'Level', tipX: x => `Level ${x} → ${x + 1}`, yFmt: n0 });
    lineChart(c8c, { xs: xsW(), series: [{ name: 'XP pro Welle', color: 'var(--s5)', values: LV.map(l => l.xp) }, { name: 'XP je Umärmling × 10', color: EC.raccoon, values: WS.map(s => s.xpKill.raccoon * 10), dash: true }], ...waveOpts, yFmt: n0, bands: nightBands(), marks: bossMarks() });
    lineChart(c8d, { xs: xsW(), series: [{ name: 'Myzel/s', color: 'var(--s7)', values: LV.map(l => l.myzelPerS) }, { name: 'tragbare Batterien', color: 'var(--s3)', values: LV.map(l => l.cells) }], ...waveOpts, yFmt: n1, bands: nightBands() });
  };

  // ---------- 9 Truhe, Forschung, Gebäude ----------
  const s9 = section('gebaeude', 'Gebäude', 'Truhe, Thinktank und Gebäude', '');
  knobs(s9.el, 'Stellschrauben Truhe und Gebäude', [
    { path: 'chest.hp', label: 'Truhe Leben', min: 50, max: 2000, step: 10 },
    { path: 'chest.battery.regen', label: 'Truhe: Reparatur mit Batterie', min: 0, max: 10, step: .5, unit: '/s' },
    { path: 'chest.rummage.time', label: 'Durchwühlen: ein Fund alle', min: .5, max: 10, step: .5, unit: 's' },
    { path: 'chest.rummage.weights.seed', label: 'Durchwühlen: Gewicht Samen', min: 0, max: 50, step: 1 },
    { path: 'chest.rummage.weights.known', label: 'Durchwühlen: Gewicht bekannte Frucht', min: 0, max: 100, step: 1 },
    { path: 'research.nodes#g_compost.time', label: 'Pilzkomposter erforschen', min: 5, max: 200, step: 5, unit: 's' },
    { path: 'research.nodes#g_press.time', label: 'Saftpresse erforschen', min: 5, max: 200, step: 5, unit: 's' },
    { path: 'research.nodes#g_myco.time', label: 'Myzellenmanufaktur erforschen', min: 5, max: 200, step: 5, unit: 's' },
    { path: 'research.levelSpeed', label: 'Forschungstempo + je Level', min: 0, max: .2, step: .01 },
    { path: 'juice.cost', label: 'Saft: Früchte', min: 1, max: 30, step: 1 },
    { path: 'juice.interval', label: 'Saft: Debuff höchstens alle', min: 1, max: 20, step: .5, unit: 's' },
  ]);
  const lk9 = block(s9.el, 'lk row');
  localKnob(lk9, 'Team-Level', () => view.level, v => view.level = v, 1, 30, 1, n0);
  const g9 = block(s9.el, 'grid');
  const c9a = card(g9, 'Truhe durchwühlen');
  const c9b = card(g9, 'Forschung am Thinktank', 'Zeit = Knotenzeit ÷ (1 + levelSpeed · (Level − 1)) ÷ Spieler, die meditieren (Arbeit addiert sich).');
  const c9c = card(g9, 'Saftpresse: Debuff-Takt', 'Derselbe Saft n-mal auf dieselbe Waffe: höchstens alle interval ÷ n s ein Debuff je Spieler und Waffe. Ein anderer Saft ersetzt den alten.');
  const c9d = card(g9, 'Debuffs der Säfte');
  s9.render = () => {
    const r = M.rummage(cfg), c = cfg;
    c9a.innerHTML = r ? `<div class="tiles sm">${[['Funde/min', n0(r.perMin)], ['Früchte/min', n1(r.fruitsPerMin)], ['Samen/min', n2(r.seedsPerMin)], [`alle ${r.seedKinds} Samen`, `≈ ${mmss(r.allSeedsMin * 60)} min`]].map(([k, v]) => `<div class="tile"><span>${k}</span><b>${v}</b></div>`).join('')}</div><p class="small">Früchte: ${c.chest.rummage.fruits.map((f: string) => c.names.items[f]).join(', ')}. Erbsen sind von Anfang an bekannt; „neue Frucht“ gibt eine noch nie gehabte. Samen: ${c.chest.rummage.seeds.map((f: string) => c.names.plants[f]).join(', ')}. Truhe: ${c.chest.hp} Leben, keine Selbstheilung; mit Batterie ${c.chest.battery?.regen}/s (leer → voll in ${mmss(c.chest.hp / Math.max(.01, c.chest.battery?.regen ?? 1))} min).</p>` : '';
    const nodes = (c.research.nodes ?? []).filter((n: any) => n.tree === 'bau'), sp = 1 + (c.research.levelSpeed ?? 0) * (view.level - 1);
    c9b.innerHTML = `<div class="tbl"><table><thead><tr><th>Gebäude</th><th>Grundzeit</th><th>Level ${view.level}, 1 Spieler</th><th>${opts.players} Spieler</th></tr></thead><tbody>${nodes.map((n: any) => `<tr><td>${c.names.fields[n.ref] ?? n.ref}</td><td>${n.time} s</td><td>${n1(n.time / sp)} s</td><td>${n1(n.time / sp / opts.players)} s</td></tr>`).join('')}<tr><td>Myzellenbatterie</td><td>${c.mycel?.battery.time} s</td><td colspan="2">+ ${c.mycel?.battery.cost} Myzel</td></tr><tr><td>Soil</td><td>${c.compost?.soil?.time} s</td><td colspan="2">+ Pilzpunkte</td></tr><tr><td>Saft</td><td>${c.juice?.time} s</td><td colspan="2">+ ${c.juice?.cost} Früchte</td></tr></tbody></table></div>`;
    barChart(c9c, [1, 2, 3, 4, 5, 6].map(n => ({ label: `${n}× gepresst`, value: c.juice.interval / n, color: 'var(--s2)', text: `alle ${n2(c.juice.interval / n)} s` })), n2);
    const S = c.skills, eff: Record<string, string> = {
      thorns: `Dornenfessel ${S.black.duration} s: ${S.black.slow * 100} % langsamer, ${S.black.dps} Schaden/s`, frost: `eingefroren ${S.blue.freeze} s, danach ×${S.blue.frozenBonus} physischer Schaden`,
      bleed: `Blutung ${S.cran.bleedDuration} s, ${S.cran.bleedDps} Schaden/s (nur in Bewegung)`, shock: `Schock-Kette, ${(c.juice.effects.lemon?.power ?? 0) * 100} % des Treffers je Tick`,
      burn: `Brand wie der Flammenwerfer (${S.chili.burnDamage} je Stapel/${S.chili.burnTick} s)`, poison: `Kohlgift ${S.cab.poisonDuration} s, ${S.cab.poisonSlow * 100} % langsamer`,
    };
    c9d.innerHTML = `<ul class="atk">${Object.entries(c.juice.effects).map(([f, e]: any) => `<li><b>${c.names.items[f]} → ${c.juice.fxNames[e.fx]}</b> ${eff[e.fx] ?? ''}</li>`).join('')}</ul>`;
  };

  // ---------- 10 Koop ----------
  const s10 = section('koop', 'Koop', 'Koop-Faktoren', 'Faktor = Spielerzahl ^ Exponent. Die Spieler-Auswahl oben rechnet alle Diagramme damit.');
  knobs(s10.el, 'Stellschrauben Koop', [
    { path: 'coop.enemyCountExponent', label: 'Gegnerzahl', min: 0, max: 1.5, step: .05 },
    { path: 'coop.enemyHpExponent', label: 'Gegnerleben', min: 0, max: 1.5, step: .05 },
    { path: 'coop.enemyDamageExponent', label: 'Gegnerschaden', min: 0, max: 1.5, step: .05 },
    { path: 'coop.xpNeedExponent', label: 'XP-Bedarf', min: 0, max: 1.5, step: .05 },
    { path: 'coop.xpValueExponent', label: 'XP je Kugel', min: 0, max: 1.5, step: .05 },
    { path: 'coop.xpYieldExponent', label: 'Erbsen/Beeren-Ertrag', min: 0, max: 1.5, step: .05 },
  ]);
  const t10 = card(block(s10.el, 'grid one'), 'Faktoren je Spielerzahl');
  s10.render = () => {
    const C2 = cfg.coop, rows: [string, number][] = [['Gegner pro Gruppe', C2.enemyCountExponent], ['Gegnerleben', C2.enemyHpExponent], ['Gegnerschaden', C2.enemyDamageExponent], ['XP-Bedarf je Level', C2.xpNeedExponent], ['XP je Kugel', C2.xpValueExponent], ['Erbsen/Beeren je Pflanze', C2.xpYieldExponent]];
    const team = (p: number) => Math.pow(p, C2.enemyCountExponent) * Math.pow(p, C2.enemyHpExponent);
    t10.innerHTML = `<div class="tbl"><table><thead><tr><th></th><th>Exponent</th><th>1</th><th>2</th><th>3</th><th>4</th></tr></thead><tbody>${rows.map(([k, e]) => `<tr><td>${k}</td><td>${e}</td>${[1, 2, 3, 4].map(p => `<td>×${n2(Math.pow(p, e ?? 0))}</td>`).join('')}</tr>`).join('')}<tr class="sum"><td>Gegnerleben gesamt je Spieler</td><td></td>${[1, 2, 3, 4].map(p => `<td>×${n2(team(p) / p)}</td>`).join('')}</tr></tbody></table></div><p class="note">Letzte Zeile: Gesamtleben aller Gegner geteilt durch die Spielerzahl. Unter ×1 wird es im Koop pro Kopf leichter. Forschung kostet im Koop gleich viel, Arbeit mehrerer Spieler addiert sich.</p>`;
  };

  // ---------- 11 Formeln ----------
  const s11 = section('formeln', 'Formeln', 'Formeln und Annahmen', '');
  block(s11.el, 'mech', `
    <article><h4>Wellenfaktor</h4><p><code>f(w) = growth^(w−1) + linear·(w−1)</code> für Leben und Schaden (enemies.scaling), × früher Schub <code>1 + (x−1)·max(0, 1 − (w−1)/(until−1))</code>, × Nacht.</p></article>
    <article><h4>Gruppengröße</h4><p><code>min(sizeMax, sizeStart + sizePerWave·(w−1)) × Koop × Nacht × countMultiplier × Schub</code>, in der Welle × (rampFrom … rampTo), Schlussgruppe × finalMultiplier. Gerundet zufällig auf ganze Gegner, Rudel können die Gruppe leicht überziehen.</p></article>
    <article><h4>XP</h4><p><code>XP je Kill = perKill · xpScale.growth^(w−1) · Elite · Art · Koop</code>; <code>need(L) = round(base·growth^(L−1) + linear·(L−1)) · Spieler^xpNeedExponent</code>. Myzel je XP = perXp · (1 + ⌊(L−1)/levelStep⌋).</p></article>
    <article><h4>Boss</h4><p><code>Leben = Umärmling-Leben · hpEnemies · f(w) · Koop</code> (Schub ja, Nacht nein). Prozent-Schaden = Anteil von player.hp.</p></article>
    <article><h4>Ernte</h4><p><code>Zyklus = grow·u + Pflanzen·Schläge·Harkentakt·u</code>, u = upgrade.factor^Stufe. Mit Batterien: <code>grow·u + mycel.times[n]·u</code>. Ertrag = Pflanzen · amount · (1 + Dünger·yield) (+ Koop bei Erbse/Beeren).</p></article>
    <article><h4>Waffen</h4><p><code>DPS = Schaden·(1 + 0,3·Stufe) · Trefferquote ÷ (Abklingzeit · 0,88^Stufe)</code>. Schrot: alle Körner treffen dasselbe Ziel. Chili: Dauerfeuer mit vollen Brand-Stapeln. Kohlmine: inkl. Giftticks.</p></article>
    <article><h4>Nicht modelliert</h4><p>Wege, Zielen, Gegnerverhalten (Flucht, Truhe, Felder), gleichzeitige Obergrenze, Saft-Debuffs im DPS, Feldschaden. Dafür gibt es die Bot-Simulation (<code>classic/tools/balance</code>); diese Seite zeigt die Formeln dahinter.</p></article>`);
  s11.render = () => {};

  // nav
  nav.innerHTML = secs.map(s => `<a href="#${s.id}">${s.nav}</a>`).join('');
  nav.querySelectorAll('a').forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); document.getElementById(a.getAttribute('href')!.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  secs.unshift({ id: 'hero', nav: '', el: hero, render: heroRender });
}

// ---------------- Kreislauf-Diagramm ----------------
function loopSvg() {
  const node = (x: number, y: number, w: number, t: string, s: string, cls = '') => `<g class="ln ${cls}"><rect x="${x}" y="${y}" width="${w}" height="48" rx="10"/><text x="${x + w / 2}" y="${y + 21}" text-anchor="middle" class="lt">${t}</text><text x="${x + w / 2}" y="${y + 37}" text-anchor="middle" class="ls">${s}</text></g>`;
  const arr = (d: string, label = '', lx = 0, ly = 0) => `<path d="${d}" class="la" marker-end="url(#ah)"/>${label ? `<text x="${lx}" y="${ly}" class="ll" text-anchor="middle">${label}</text>` : ''}`;
  return `<svg viewBox="-24 0 814 335" class="loop" role="img" aria-label="Kreislauf des Spiels">
  <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="lah"/></marker></defs>
  ${node(300, 10, 160, 'Welle', 'Pilzwesen greifen an', 'hot')}
  ${node(20, 110, 170, 'Felder ernten', 'Früchte = Munition')}
  ${node(300, 110, 160, 'Kämpfen', 'Waffen + Harke')}
  ${node(570, 110, 170, 'Myzel-Kugeln', 'XP + Myzel')}
  ${node(570, 200, 170, 'Level', '+Leben, +Forschung')}
  ${node(570, 275, 170, 'Batterie', 'Autoernte / Truhe')}
  ${node(300, 200, 160, 'Truhe', 'durchwühlen', 'chest')}
  ${node(20, 200, 170, 'Wildpilze', 'pflücken → Komposter')}
  ${node(20, 275, 170, 'Soil + Samen', 'neues Feld + Waffe')}
  ${node(300, 275, 160, 'Thinktank', 'Gebäude erforschen')}
  ${arr('M380,58 L380,108')}
  ${arr('M190,134 L298,134', 'Munition', 244, 128)}
  ${arr('M460,134 L568,134', 'Kills', 514, 128)}
  ${arr('M655,158 L655,198', 'XP', 668, 182)}
  ${arr('M740,134 C770,170 770,260 742,292', 'Myzel', 760, 214)}
  ${arr('M570,224 C520,240 480,270 462,290', 'schneller', 520, 236)}
  ${arr('M300,290 C250,290 230,250 192,232', 'Komposter', 238, 250)}
  ${arr('M105,248 L105,273')}
  ${arr('M20,299 C-12,299 -12,134 18,134', 'Feld', -4, 222)}
  ${arr('M380,248 L192,292', 'Samen', 300, 268)}
  ${arr('M380,200 L380,160', 'Früchte', 404, 184)}
  </svg>`;
}

// ---------------- Änderungsleiste ----------------
const bar = document.createElement('div'); bar.className = 'changes'; document.body.appendChild(bar);
function renderChanges() {
  saveChanges();
  if (!changes.size) { bar.classList.remove('on'); bar.innerHTML = ''; return; }
  bar.classList.add('on');
  const yaml = [...changes].map(([k, v]) => `${k}: ${v}   # Spiel: ${getP(base, k)}`).join('\n');
  bar.innerHTML = `<span><b>${changes.size}</b> ${changes.size === 1 ? 'Wert' : 'Werte'} geändert</span><button type="button" data-a="show">Anzeigen</button><button type="button" data-a="copy">Link kopieren</button><button type="button" data-a="reset">Alles zurück</button><pre hidden>${yaml}</pre>`;
  bar.querySelector('[data-a=show]')!.addEventListener('click', () => { const p = bar.querySelector('pre')!; p.hidden = !p.hidden; });
  bar.querySelector('[data-a=copy]')!.addEventListener('click', ev => { try { navigator.clipboard.writeText(location.href); (ev.target as HTMLElement).textContent = 'Kopiert'; } catch { /* egal */ } });
  bar.querySelector('[data-a=reset]')!.addEventListener('click', () => { for (const k of changes.keys()) setP(cfg, k, getP(base, k)); changes.clear(); update(); });
}

// ---------------- Start ----------------
async function start() {
  const txt = await (await fetch('./design/balancing.yaml', { cache: 'no-store' })).text();
  base = YAML.parse(txt); cfg = structuredClone(base);
  loadChanges();
  app.innerHTML = '';
  buildPage(); compute(); for (const s of secs) s.render(); renderChanges(); for (const f of knobRefresh) f();
  let lw = innerWidth; addEventListener('resize', () => { if (Math.abs(innerWidth - lw) < 20) return; lw = innerWidth; update(); });
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }, { rootMargin: '-40% 0px -55% 0px' });
  document.querySelectorAll('section[id]').forEach(s => io.observe(s));
}
start().catch(e => { app.innerHTML = `<p class="err">Die balancing.yaml konnte nicht geladen werden: ${String(e)}</p>`; });
