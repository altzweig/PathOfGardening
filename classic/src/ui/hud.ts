import { AMMO_OF, BERRIES, COMBOS, FRUITS, MUSHROOMS, ammoPool, isBuilding, SKILLS, SkillId, WEAPONS, Weapon } from '../config';
/** fruit shown as a weapon's ammo (25.11.2026: shared pools, Schrotflinte = Weizen, Steinkohle = Kohl) */
const ammoFruit = (id: SkillId) => { const p = ammoPool(id); return AMMO_OF[p] ?? p; };
import type { Snap } from '../sim/snap';
import { play, sfx } from '../audio';
import { comboIcon, fruitIcon, iconText, mini, mushIcon, pic, skillIcon } from './icons';
import type { Offer } from '../sim/snap';
import { Orbs } from './orbs';
import { SLOT_ACTS, keyLabel, keys as KB } from '../input/keys';

const $ = (s: string) => document.querySelector(s) as HTMLElement;
export const PLAYER_CSS = ['#ffd890', '#8fc8ff', '#ff9a8a', '#d0a0ff'];

export class Hud {
  btn = {} as Record<Weapon, HTMLElement>;
  private cache: Record<string, string> = {};
  private wasReady: Record<string, boolean> = {};
  private resKey = '';
  // ammo popup of the equipped weapon
  private ammo = { w: '', vis: 0, op: 0, armed: true, last: -1, key: '' };
  /** shows the equipped weapon's ammo after a switch and once when ~lowSeconds of fire are left */
  updateAmmo(s: Snap, me: number, dt: number, pos: { x: number; y: number } | null, A: { showOnSwitch: number; lowSeconds: number; lowShow: number; fade: number }) {
    const el = $('#ammoPop'), pr = s.me[me], st = this.ammo;
    if (!pr || !pos) { el.style.opacity = '0'; return; }
    const w = WEAPONS[pr.ac];
    if (w !== st.w) { st.w = w; st.vis = w === 'rake' ? 0 : A.showOnSwitch; st.armed = true; st.last = -1; }
    let target = 0;
    if (w !== 'rake') {
      const i = SKILLS.indexOf(w as any), am = pr.am[i], secs = Math.floor(am / Math.max(1, pr.co[i])) * pr.cs[i];
      if (secs > A.lowSeconds) st.armed = true; // refilled: warn again next time
      else if (st.armed) { st.armed = false; st.vis = Math.max(st.vis, A.lowShow); }
      const key = w + am + (secs <= A.lowSeconds ? 'l' : '');
      if (key !== st.key) { st.key = key; el.innerHTML = `${fruitIcon(ammoFruit(w as SkillId))}<span>${am}</span>`; el.classList.toggle('low', secs <= A.lowSeconds); }
      target = st.vis > 0 ? 1 : 0;
    }
    st.vis = Math.max(0, st.vis - dt);
    st.op += Math.sign(target - st.op) * Math.min(Math.abs(target - st.op), dt / Math.max(.01, A.fade));
    el.style.opacity = st.op.toFixed(2);
    el.style.transform = `translate(${pos.x}px,${pos.y}px) translate(-50%,-100%)`;
  }
  /** display names of the goods (balancing names.items) */
  names: Record<string, string> = {};
  orbs = new Orbs($('#hud'));
  constructor() {
    const box = $('#btns');
    for (const w of WEAPONS) {
      const b = document.createElement('div'); b.className = 'skill' + (w === 'rake' ? '' : ' grey'); b.dataset.skill = w;
      b.innerHTML = `<div class="charge"></div><div class="face">${skillIcon(w)}</div><div class="kn"></div>${w === 'rake' ? '' : '<span class="ammo">0</span>'}${w === 'blue' ? '<div class="berry"></div>' : ''}`; // shotgun: selected berry, tap = next berry
      if (w !== 'rake') b.hidden = true;
      box.appendChild(b); this.btn[w] = b;
    }
    // touch (24.11.2026, Basti): one button cycles through the weapons, the active weapon's button shoots, the rake button attacks / harvests
    const c = document.createElement('div'); c.id = 'cycBtn'; c.hidden = true;
    c.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 13.7-5.6M20 12a8 8 0 0 1-13.7 5.6" fill="none" stroke="#efe3c8" stroke-width="2.4" stroke-linecap="round"/><path d="M18.8 2.6v4.6h-4.6M5.2 21.4v-4.6h4.6" fill="none" stroke="#efe3c8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    box.appendChild(c);
    // PC weapon bar (24.11.2026 Basti): bottom centre between the orbs, every learned weapon, ammo fruit + count above it
    // 24.11.2026: 10 fixed slots, 2 groups of 5 (primary = left click, secondary = right click); Alt shows each slot's key
    const bar = document.createElement('div'); bar.id = 'wbar'; $('#hud').appendChild(bar); this.wbar = bar;
    const mouse = (r: boolean) => `<svg viewBox="0 0 20 28"><rect x="1.5" y="1.5" width="17" height="25" rx="8.5" fill="#0d1217" stroke="#c8ccd2" stroke-width="1.6"/><path d="M10 1.5v10M1.5 11.5h17" stroke="#c8ccd2" stroke-width="1.4"/><path d="${r ? 'M10.8 2.4A8 8 0 0 1 17.6 10.7H10.8Z' : 'M9.2 2.4A8 8 0 0 0 2.4 10.7H9.2Z'}" fill="#e8b840"/></svg>`;
    for (let g = 0; g < 2; g++) {
      const grp = document.createElement('div'); grp.className = 'wg';
      grp.innerHTML = `<div class="wm">${mouse(g === 1)}</div>`;
      for (let k = g * 5; k < g * 5 + 5; k++) {
        const el = document.createElement('div'); el.className = 'ws none';
        el.innerHTML = `<div class="wa"><span></span><i></i></div><div class="wf"></div><b class="wk"></b>`;
        grp.appendChild(el); this.wslot.push(el);
      }
      if (g === 1) grp.appendChild(grp.firstElementChild!); // right-click glyph on the outer right
      bar.appendChild(grp);
    }
    try { document.body.classList.toggle('showKeys', localStorage.getItem('pog-classic.showKeys') === '1'); } catch { /* no storage */ }
  }
  /** Alt (24.11.2026): key labels on the weapon bar on / off, remembered */
  toggleKeys() {
    const on = document.body.classList.toggle('showKeys');
    try { localStorage.setItem('pog-classic.showKeys', on ? '1' : '0'); } catch { /* no storage */ }
  }
  private wbar!: HTMLElement;
  private wslot: HTMLElement[] = [];
  // wave countdown + announcement
  private cd = { sec: -1, ann: -1, wp: -1 };
  updateWave(s: Snap, W: { announce?: number; tickFrom?: number; redFrom?: number }, dayWaves = 0) {
    const el = $('#wcd'), an = $('#wann'), st = this.cd, wt = s.wt ?? -1;
    const annT = W.announce ?? 2.5, next = s.wv + 1;
    // "Welle N" in the middle during the last announce seconds of the pause, then the enemies set off
    const announcing = !document.body.classList.contains('sandbox') && !!s.wp && wt >= 0 && wt <= annT && next <= s.wn && s.ph !== 'over';
    if (announcing && st.ann !== next) {
      st.ann = next; an.textContent = `Welle ${next}`;
      an.classList.toggle('night', s.dc > 0 && (next - 1) % s.dc >= dayWaves); // night waves in moon blue
      play('waveAnn');
    }
    an.hidden = !announcing;
    if (announcing) { // driven by game time (stops with the pause): pops in, holds, fades out
      const u = 1 - wt / annT, op = u < .14 ? u / .14 : u > .75 ? (1 - u) / .25 : 1, sc = u < .14 ? 1.25 - .25 * u / .14 : u > .75 ? 1 - .04 * (u - .75) / .25 : 1;
      an.style.opacity = op.toFixed(3); an.style.transform = `translate(-50%,-50%) scale(${sc.toFixed(3)})`;
    }
    if (!announcing && st.ann > 0 && !s.wp) { st.ann = -1; }
    if (wt < 0 || wt > 5999 || document.body.classList.contains('sandbox') || s.ph === 'over' || announcing || (!!s.wp && next > s.wn)) { el.hidden = true; st.sec = -1; st.wp = s.wp; return; }
    const sec = Math.ceil(wt - 1e-3), red = !s.wp && sec <= (W.redFrom ?? 3);
    if (st.wp === 0 && s.wp === 1) play('cdEnd'); // fight countdown ran out
    st.wp = s.wp; el.hidden = false;
    if (sec !== st.sec) {
      if (!s.wp && st.sec > sec && sec >= 1 && sec <= (W.tickFrom ?? 10) && s.ph === 'play') { play('cdTick', red); el.classList.remove('beat'); void el.offsetWidth; el.classList.add('beat'); }
      st.sec = sec; el.textContent = sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : String(sec);
    }
    el.classList.toggle('pause', !!s.wp); el.classList.toggle('red', red);
  }
  /** short notification sliding down under the top bar (24.11.2026: "Der Händler kommt!") */
  private toastT = 0;
  toast(text: string, kind = '') {
    const el = $('#toast'); if (!text) return;
    el.className = kind; el.innerHTML = (kind === 'merch' ? `<i><svg viewBox="0 0 64 40"><path d="M30 3c4 0 7 3 9 9l5 14H18l6-15c1-4 3-8 6-8z" fill="#3a2f4a" stroke="#120c18" stroke-width="2.4" stroke-linejoin="round"/><path d="M19 22h26" stroke="#c0943a" stroke-width="4"/><ellipse cx="32" cy="28" rx="30" ry="7" fill="#3a2f4a" stroke="#120c18" stroke-width="2.4"/></svg></i>` : '') + `<span></span>`;
    el.querySelector('span')!.textContent = text;
    el.hidden = false; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    clearTimeout(this.toastT); this.toastT = window.setTimeout(() => { el.classList.remove('in'); el.classList.add('out'); this.toastT = window.setTimeout(() => { el.hidden = true; }, 450); }, 3600);
  }
  reset() { clearTimeout(this.toastT); ($('#toast')).hidden = true; this.cd = { sec: -1, ann: -1, wp: -1 }; ($('#wann')).hidden = true; this.cache = {}; this.wasReady = {}; this.resKey = ''; }
  /** html: v is markup; show: other content for the element, cached under v (icon keyed by name) */
  private set(id: string, key: string, v: string, html = false, show?: string) {
    if (this.cache[key] === v) return; this.cache[key] = v; const el = $(id); if (show !== undefined) el.innerHTML = show; else if (html) el.innerHTML = v; else el.textContent = v;
  }
  /** rb (25.11.2026 Werkbank-Techtree): research mode, the XP bar / orb shows the progress of the idea being researched, the level badge its icon */
  update(s: Snap, me: number, rb: { frac: number; ready: boolean; key: string; icon: string; text: string } | null = null) {
    const pr = s.me[me], ps = s.pl.find(p => p.id === me);
    if (!pr || !ps) return;
    const xf = rb ? rb.frac : s.xp / s.nx;
    ($('#xpfill')).style.width = Math.min(100, xf * 100).toFixed(1) + '%';
    if (rb) { this.set('#xptext', 'xp', rb.text); this.set('#lvl', 'lv', 'r:' + rb.key, false, rb.icon); }
    else { this.set('#xptext', 'xp', `${s.xp} / ${s.nx}`); this.set('#lvl', 'lv', String(s.lv)); }
    if (this.cache.rsReady !== String(!!rb?.ready)) { this.cache.rsReady = String(!!rb?.ready); for (const id of ['#xpbar', '#lvl', '#orbXp']) document.querySelector(id)?.classList.toggle('rsReady', !!rb?.ready); }
    ($('#hpfill')).style.width = (ps.hp / ps.mhp * 100) + '%';
    this.set('#hptext', 'hp', ps.al ? `${ps.hp} / ${ps.mhp}${ps.sh ? ` +${ps.sh}` : ''}` : '');
    const shf = ps.ms ? (ps.al ? (ps.sh ?? 0) / ps.ms : 0) : -1; // 24.11.2026 energy shield (blue) + stamina (yellow) on the orb rims
    ($('#shfill')).style.width = (Math.max(0, shf) * 100) + '%';
    this.orbs.update(ps.al ? ps.hp / ps.mhp : 0, xf, s.lv, shf, ps.sa ?? -1, !!ps.sx, rb ? { key: rb.key, html: rb.icon } : null); // PC: orbs instead of the bars
    const m = Math.floor(s.t / 60), sec = Math.floor(s.t % 60); this.set('#timer', 'tm', `${m}:${String(sec).padStart(2, '0')}`);
    // ammo chips for fields that exist
    // ammo chips for fruit weapons with a field, then the goods in the bag (wheat, products) while there are any
    const have: string[] = s.fi.map(f => FRUITS[f[1]] as string).filter(t => !isBuilding(t as any)); // 23.11.2026 wheat = Körner-MP ammo too // 23.11.2026: blueberries are shotgun ammo too
    for (const k of SKILLS) { const t = AMMO_OF[k]; if (t && (pr.sl || []).includes(SKILLS.indexOf(k))) have.push(t); } // Mehlsack / Spiegeleischleuder / Eierschleuder: their goods are ammo now
    (pr.iv || []).forEach((n, i) => { if (n > 0) have.push(FRUITS[i]); });
    const shr = (s.sm ?? []).map((n, i) => n > 0 ? i : -1).filter(i => i >= 0); // 27.11.2026 the team's wild mushrooms: icon + count, two columns
    const myc = s.my !== undefined; // 29.11.2026 Myzel (team resource, fields with Myzellen drain it)
    const key = [...new Set(have)].join(',') + '|' + shr.join(',') + (myc ? '|my' : '');
    if (key !== this.resKey) {
      this.resKey = key; $('#res').innerHTML = (myc ? `<div class="ri myz"><small data-md></small><span data-my>0</span>${mini('mycel')}</div>` : '') + [...new Set(have)].map(t => `<div class="ri${(SKILLS as string[]).includes(t) ? '' : ' bag'}"><span data-r="${t}">0</span>${fruitIcon(t)}<b>${this.names[t] ?? ''}</b></div>`).join('')
        + (shr.length ? `<div class="shr">${shr.map(i => `<div class="ri"><span data-m="${i}">0</span>${mushIcon(MUSHROOMS[i])}</div>`).join('')}</div>` : '');
      for (const k in this.cache) if (k.startsWith('r_') || k.startsWith('m_')) delete this.cache[k];
    }
    document.querySelectorAll<HTMLElement>('#res [data-r]').forEach(el => { const r = SKILLS.find(k => AMMO_OF[k] === el.dataset.r && pr.ln[SKILLS.indexOf(k)]) ?? el.dataset.r /* 26.11.2026 Mehl: ammo of the learned weapon (Mehlsäcke or Mehlsack) */, i0 = SKILLS.indexOf(r as any), i = i0 >= 0 && (pr.ln[i0] || !AMMO_OF[r as SkillId]) ? i0 : -1; /* Mehl / Spiegeleier: ammo once their weapon is learned, else in the bag */ const v = String(el.dataset.r === 'nut' ? pr.nu ?? 0 : i >= 0 ? pr.am[i] : pr.iv?.[FRUITS.indexOf(el.dataset.r as any)] ?? 0); if (this.cache['r_' + el.dataset.r] !== v) { this.cache['r_' + el.dataset.r] = v; el.textContent = v; } });
    document.querySelectorAll<HTMLElement>('#res [data-m]').forEach(el => { const v = String(s.sm?.[+el.dataset.m!] ?? 0), ck = 'm_' + el.dataset.m; if (this.cache[ck] !== v) { const up = this.cache[ck] !== undefined && +v > +this.cache[ck]; this.cache[ck] = v; el.textContent = v; if (up) { const r = el.parentElement!; r.classList.remove('pop'); void r.offsetWidth; r.classList.add('pop'); } } });
    if (myc) {
      const v = String(s.my ?? 0), d = s.md ?? 0, dv = d > 0 ? `−${d.toLocaleString('de-DE', { maximumFractionDigits: 2 })}/s` : '';
      const el = document.querySelector<HTMLElement>('#res [data-my]'), dl = document.querySelector<HTMLElement>('#res [data-md]');
      if (el && this.cache.my !== v) { const up = this.cache.my !== undefined && +v > +this.cache.my; this.cache.my = v; el.textContent = v; if (up) { const r = el.parentElement!; r.classList.remove('pop'); void r.offsetWidth; r.classList.add('pop'); } }
      if (dl && this.cache.md !== dv) { this.cache.md = dv; dl.textContent = dv; }
      const em = s.mz ? '1' : ''; if (this.cache.mz !== em) { this.cache.mz = em; el?.parentElement?.classList.toggle('empty', !!s.mz); }
    }
    const fx = (ps.po ? `<div class="chip">${mini('poison')}<span>${ps.po}</span></div>` : '') + (ps.st ? `<div class="chip">${mini('stun')}</div>` : '');
    this.set('#statusfx', 'fx', fx, true);
    const mates = s.pl.filter(p => p.id !== me).map(p => `<span class="mate" style="background:${PLAYER_CSS[p.c % 4]};opacity:${p.al ? 1 : .3}"></span>`).join('');
    this.set('#mates', 'mates', mates, true);
    this.set('#respawn', 'rs', ps.al ? '' : String(ps.rs));
    ($('#bossbar')).hidden = !(s.bs >= 0); if (s.bs >= 0) ($('#bossfill')).style.width = (s.bs * 100).toFixed(1) + '%';
    this.set('#wave', 'wv', s.wv ? `${s.wv} / ${s.wn}` : ''); $('#wave').classList.toggle('pause', !!s.wp);
    // weapons
    const active = WEAPONS[pr.ac];
    for (const w of WEAPONS) this.btn[w].classList.toggle('active', w === active);
    // learned weapons fill the positions around the rake in the order they were learned
    const slots = (pr.sl || []).map(i => SKILLS[i]);
    SKILLS.forEach((id, i) => {
      const b = this.btn[id]; if (!b) return; // berries without a weapon of their own (Brombeere)
      const slot = slots.indexOf(id);
      const pos = pr.ln[i] ? slot : -1;
      b.hidden = pos < 0; if (pos < 0) { this.wasReady[id] = false; return; }
      if (b.dataset.pos !== String(pos)) b.dataset.pos = String(pos);
      const cb = pr.cb?.[i] ?? -1, fk = cb >= 0 ? COMBOS[cb] : id; // combo weapon: its own icon on the main weapon's button
      if (b.dataset.face !== fk) { b.dataset.face = fk; b.querySelector('.face')!.innerHTML = cb >= 0 ? comboIcon(fk) : skillIcon(id); b.classList.toggle('combo', cb >= 0); }
      const ai = id === 'blue' ? SKILLS.indexOf(BERRIES[ps.be ?? 0]) : i; // shotgun: ammo of the selected berry
      if (id === 'blue') { const bk = BERRIES[ps.be ?? 0], el = b.querySelector<HTMLElement>('.berry')!; if (el.dataset.b !== bk) { el.dataset.b = bk; el.innerHTML = fruitIcon(bk); } }
      const ready = slot >= 0 && pr.am[ai] >= pr.nd[i], usable = ready; // 27.11.2026: no minimum ammo, one round is enough (nd = 1, or one stack / post)
      b.classList.toggle('grey', !usable); b.classList.toggle('ready', ready);
      if (ready && !this.wasReady[id] && s.ph === 'play') { b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); sfx('ui.weaponReady'); setTimeout(() => b.classList.remove('pulse'), 1500); }
      this.wasReady[id] = ready;
      b.style.setProperty('--cd', String(pr.cd[i])); b.style.setProperty('--ch', Math.min(1, pr.am[ai] / pr.nd[i]).toFixed(3));
      const t = `${pr.am[ai]}`; const am = b.querySelector('.ammo')!; if (am.textContent !== t) am.textContent = t;
    });
    this.btn.rake.style.setProperty('--cd', String(pr.rk));
    const n = SKILLS.filter((id, i) => this.btn[id] && pr.ln[i] && slots.includes(id)).length;
    const cyc = $('#cycBtn'); if (cyc.hidden !== n < 2) cyc.hidden = n < 2;
    this.updateBar(pr, ps, slots, active);
  }
  /** PC weapon bar (24.11.2026): 10 slots from the snapshot (gs), primary group 1-5, secondary 6-0; selected one per group thick and golden */
  private updateBar(pr: any, ps: any, _slots: SkillId[], _active: Weapon) {
    const gs: number[] = pr.gs ?? [], pa = WEAPONS[pr.pa ?? -1], sa = WEAPONS[pr.sa ?? -1];
    for (let k = 0; k < 10; k++) {
      const el = this.wslot[k], i = gs[k] ?? -1, id = i >= 0 ? SKILLS[i] : null;
      const kl = keyLabel(KB[SLOT_ACTS[k]]), kb = el.querySelector<HTMLElement>('.wk')!; if (kb.textContent !== kl) kb.textContent = kl;
      el.classList.toggle('none', !id);
      const f = el.querySelector<HTMLElement>('.wf')!, ic = el.querySelector<HTMLElement>('.wa i')!, sp = el.querySelector('.wa span')!;
      if (!id) { if (f.dataset.k) { f.dataset.k = ''; f.innerHTML = ''; ic.dataset.k = ''; ic.innerHTML = ''; sp.textContent = ''; } el.classList.remove('sel', 'empty'); continue; }
      const ai = id === 'blue' ? SKILLS.indexOf(BERRIES[ps.be ?? 0]) : i;
      const ft = id === 'blue' ? BERRIES[ps.be ?? 0] : ammoFruit(id); // shotgun: selected berry; Mehlsack / Pfanne / Schleuder: their goods
      const cb = pr.cb?.[i] ?? -1, fk = cb >= 0 ? COMBOS[cb] : id;
      if (f.dataset.k !== fk) { f.dataset.k = fk; f.innerHTML = cb >= 0 ? comboIcon(fk) : skillIcon(id); }
      if (ic.dataset.k !== ft) { ic.dataset.k = ft; ic.innerHTML = fruitIcon(ft); }
      const n = String(pr.am[ai]); if (sp.textContent !== n) sp.textContent = n;
      el.classList.toggle('sel', id === (k < 5 ? pa : sa));
      el.classList.toggle('empty', pr.am[ai] < pr.nd[i]);
    }
  }
}

export function cardEl(o: Offer) {
  const b = document.createElement('button'); b.className = `card ${o.cat}-c${o.wp ? ' wpn' : ''}${o.combo ? ' combo-c' : ''}`; b.dataset.key = o.key;
  if (o.wp) {
    b.dataset.skill = o.wp;
    b.innerHTML = `<div class="pic">${pic(o.pic)}</div><h3>${o.title}</h3><div class="stats">${o.lines.map(l => `<span>${iconText(l)}</span>`).join('')}</div>${o.fx ? `<div class="fx">${o.fx}</div>` : ''}<i class="shine"></i>`;
  } else {
    b.innerHTML = `<div class="pic">${pic(o.pic)}</div><h3>${o.title}</h3>${o.lines.slice(0, 2).map(l => `<div class="ln">${iconText(l)}</div>`).join('')}${o.hint ? `<div class="hint">${o.hint}</div>` : ''}<i class="shine"></i>`;
  }
  tilt(b);
  return b;
}

/** card tilts toward the pressed point like a real card and shimmers (mouse hover, touch drag).
 *  Only writes 4 CSS variables per frame; transform + opacity stay on the compositor. */
const noMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export function tilt(el: HTMLElement) {
  if (noMotion) return;
  let raf = 0, x = 0.5, y = 0.5;
  const apply = () => {
    raf = 0;
    el.style.setProperty('--ry', `${((x - 0.5) * 22).toFixed(2)}deg`); // pressed side goes into the screen
    el.style.setProperty('--rx', `${((0.5 - y) * 22).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  };
  const move = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.classList.add('tilt');
    if (!raf) raf = requestAnimationFrame(apply);
  };
  const leave = () => { if (raf) cancelAnimationFrame(raf); raf = 0; el.classList.remove('tilt'); };
  el.addEventListener('pointerenter', move);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerdown', move);
  el.addEventListener('pointerleave', leave);
  el.addEventListener('pointercancel', leave);
  el.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') leave(); });
}
