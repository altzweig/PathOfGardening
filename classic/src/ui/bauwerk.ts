// 29.11.2026 Gebäude-Techtree (Basti): the windows of the buildings. Opened by tapping / clicking the building, G next to it,
// H for the Saftpresse from anywhere. Pilzkomposter: mushrooms -> Soil (an empty bed, set with the Bauen button);
// Saftpresse: a fruit juice puts a debuff on one weapon; Myzellenmanufaktur: Myzellenbatterien; empty bed: plant a found seed.
// Paid here, the work is done by holding the action at the building (like the old fertilizer). No explaining texts.
import { FRUITS, type Balancing, type FruitType, MUSHROOMS, SKILLS, type SkillId, isWeaponFruit, JUICE_FX, type JuiceFx } from '../config';
import type { Snap } from '../sim/snap';
import { JUICE_WEAPONS } from '../sim/sim';
import { fieldArt, fruitIcon, mini, mushIcon, skillIcon } from './icons';

const esc = (t: string) => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = (n: number, d = 0) => n.toLocaleString('de-DE', { maximumFractionDigits: d });
const tfmt = (s: number) => `${Math.ceil(s - 1e-6)} s`;
const $ = (s: string) => document.querySelector(s) as HTMLElement;
/** debuff -> mini icon */
export const FX_ICON: Record<JuiceFx, string> = { thorns: 'thorns', frost: 'freeze', bleed: 'bleed', shock: 'chain', burn: 'fire', poison: 'poison' };
/** 1 Pilzkomposter, 2 Saftpresse, 3 Manufaktur, 4 seeds (Priv.pn) */
const KIND_FIELD = ['', 'compost', 'press', 'myco', 'soil'] as const;

export type BKind = 'tree' | 'comp' | 'press' | 'myco' | 'seed';
type Target = { k: BKind; slot: number; x: number; z: number; y: number; d: number };
/** finger tapping (touch hint) */
const TAP = `<svg viewBox="0 0 24 24"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11l4.2.8a2 2 0 0 1 1.6 2.2l-.6 4.2A3 3 0 0 1 14.2 21H11a3 3 0 0 1-2.4-1.2L5.4 15.6a1.4 1.4 0 0 1 2-2L9 15z" fill="#fff4d8" stroke="#3a2608" stroke-width="1.4" stroke-linejoin="round"/><path d="M6.5 6.5a4 4 0 0 1 8 0" fill="none" stroke="#ffd76a" stroke-width="1.6" stroke-linecap="round"/></svg>`;
export type BAct = { a: 'soil' | 'juice' | 'bat' | 'plant'; f?: number; w?: number };

export class Bauwerk {
  onAct: (a: BAct) => void = () => {};
  onClose: () => void = () => {};
  private root: HTMLElement; private body: HTMLElement; private title: HTMLElement; private hi: HTMLElement;
  private kind = 0; private key = ''; private selF = -1; private selW = -1; private sent = false;
  /** 29.11.2026 open a building (from the hint chip, a tap on it, G / T / H) */
  onOpen: (k: BKind, slot: number) => void = () => {};
  /** the chip over the nearest building (key on PC, tap symbol on the phone) + the Saftpresse button in the corner */
  private chip: HTMLButtonElement; private chipT: Target | null = null; private chipK = '';
  jcBtn: HTMLButtonElement;
  constructor() {
    this.chip = document.createElement('button'); this.chip.id = 'bwChip'; this.chip.hidden = true; $('#hud').appendChild(this.chip);
    this.chip.addEventListener('click', () => { const t = this.chipT; if (t) this.onOpen(t.k, t.slot); });
    this.jcBtn = document.createElement('button'); this.jcBtn.className = 'ibtn'; this.jcBtn.id = 'jcBtn'; this.jcBtn.hidden = true; this.jcBtn.setAttribute('aria-label', 'Saftpresse');
    this.jcBtn.innerHTML = fieldArt('press'); const pause = $('#pauseBtn'); pause.parentElement!.insertBefore(this.jcBtn, pause);
    this.jcBtn.addEventListener('click', () => this.onOpen('press', -1));
    this.root = document.createElement('div'); this.root.id = 'bwPanel'; this.root.hidden = true;
    this.root.innerHTML = `<div class="rtPanel bwP" role="dialog"><div class="rtHead"><i class="rtHi"></i><b class="rtTitle"></b>
      <button class="rtClose" aria-label="Schließen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button></div>
      <div class="bwBody"></div></div>`;
    $('#hud').appendChild(this.root);
    this.body = this.root.querySelector('.bwBody')!; this.title = this.root.querySelector('.rtTitle')!; this.hi = this.root.querySelector('.rtHi')!;
    this.root.querySelector('.rtClose')!.addEventListener('click', () => this.onClose());
    this.root.addEventListener('click', e => { if (e.target === this.root) this.onClose(); });
    this.body.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      const fb = t.closest<HTMLElement>('.bwFruit'); if (fb) { if (fb.classList.contains('lk')) this.deny(fb); else { this.selF = +fb.dataset.f!; this.key = ''; } return; }
      const wb = t.closest<HTMLElement>('.bwWpn'); if (wb) { this.selW = +wb.dataset.w!; this.key = ''; return; }
      const sb = t.closest<HTMLElement>('.bwSeed'); if (sb) { if (this.sent) return; this.sent = true; sb.classList.add('on'); this.onAct({ a: 'plant', f: +sb.dataset.f! }); return; }
      const cb = t.closest<HTMLElement>('.rtCraft'); if (!cb) return;
      if (cb.classList.contains('no') || this.sent) { this.deny(cb); return; }
      this.sent = true; cb.closest('.rtFert')?.classList.add('on');
      const a = cb.dataset.a as BAct['a'];
      this.onAct(a === 'juice' ? { a, f: this.selF, w: this.selW } : { a });
    });
    addEventListener('keydown', e => { if (this.kind && (e.key === 'Enter' || e.key === 'NumpadEnter') && !e.repeat) { const b = this.body.querySelector<HTMLElement>('.rtCraft:not(.no)'); if (b) { e.preventDefault(); b.click(); } } });
  }
  get open() { return this.kind > 0; }
  private deny(b: HTMLElement) { b.classList.remove('deny'); void b.offsetWidth; b.classList.add('deny'); }
  reset() { this.kind = 0; this.key = ''; this.root.hidden = true; this.chip.hidden = true; this.jcBtn.hidden = true; this.chipK = ''; document.body.classList.remove('bwOpen'); }
  /** the nearest building the player can open now (seed beds only with seeds in stock) */
  near(s: Snap, me: number, cfg: Balancing, view: { bldTargets(x: number, z: number, d: number): Target[] }, onlyBld = false) {
    const p = s.pl.find(q => q.id === me); if (!p || !p.al) return null;
    const seeds = (s.sd ?? []).some(n => n > 0), R = (cfg.compost?.work ?? 1.6) + .5;
    return view.bldTargets(p.x, p.z, 2.6).find(t => (t.k === 'tree' ? !onlyBld && t.d <= 2.6 : t.d <= R) && (t.k !== 'seed' || seeds)) ?? null;
  }
  /** per frame: the hint chip over the nearest building, the corner button */
  hints(s: Snap, me: number, cfg: Balancing, view: { bldTargets(x: number, z: number, d: number): Target[]; toScreen(x: number, y: number, z: number): { x: number; y: number } | null }, touch: boolean, keyOf: (k: BKind) => string, block: boolean) {
    const pr = s.me[me], free = !block && !!pr && (pr.ro ?? 0) === 0 && s.ph === 'play' && pr.pc < 0;
    const hasPress = view.bldTargets(0, 0, 1e9).some(t => t.k === 'press');
    this.jcBtn.hidden = !free || !hasPress;
    const ps = s.pl.find(q => q.id === me), t = free && !ps?.bw ? this.near(s, me, cfg, view) : null; this.chipT = t;
    if (!t) { this.chip.hidden = true; return; }
    const sc = view.toScreen(t.x, t.y, t.z); if (!sc) { this.chip.hidden = true; return; }
    const ic = t.k === 'tree' ? mini('bulb') : t.k === 'seed' ? fruitIcon('seeds') : fieldArt(t.k === 'comp' ? 'compost' : t.k);
    const k = `${t.k}|${touch ? 1 : 0}|${keyOf(t.k)}`;
    if (k !== this.chipK) { this.chipK = k; this.chip.innerHTML = `<i class="bcIc">${ic}</i>${touch ? `<i class="bcTap">${TAP}</i>` : `<kbd>${esc(keyOf(t.k))}</kbd>`}`; this.chip.setAttribute('aria-label', t.k); }
    this.chip.hidden = false; this.chip.style.transform = `translate(${Math.round(sc.x)}px,${Math.round(sc.y)}px) translate(-50%,-100%)`;
  }
  /** a tap / click on the screen: the building under it (near the player), null none */
  pickAt(s: Snap, me: number, cfg: Balancing, view: { bldTargets(x: number, z: number, d: number): Target[]; toScreen(x: number, y: number, z: number): { x: number; y: number } | null }, cx: number, cy: number, touch: boolean) {
    const p = s.pl.find(q => q.id === me); if (!p || !p.al) return null;
    const seeds = (s.sd ?? []).some(n => n > 0), R = (cfg.compost?.work ?? 1.6) + 1.2, rad = touch ? 80 : 64;
    if (this.chipT && !this.chip.hidden) { const r = this.chip.getBoundingClientRect(); if (cx >= r.left - 8 && cx <= r.right + 8 && cy >= r.top - 8 && cy <= r.bottom + 8) return this.chipT; }
    for (const t of view.bldTargets(p.x, p.z, R + 1)) {
      if ((t.k === 'seed' && !seeds) || t.d > (t.k === 'tree' ? R + 1 : R)) continue;
      const sc = view.toScreen(t.x, t.y * .45, t.z); if (sc && Math.hypot(sc.x - cx, sc.y - cy) <= rad) return t;
    }
    return null;
  }
  /** fruit of this player for a juice */
  private stock(s: Snap, me: number, t: FruitType) { const pr = s.me[me]; if (!pr) return 0; return isWeaponFruit(t) ? pr.am[SKILLS.indexOf(t as SkillId)] ?? 0 : pr.iv[FRUITS.indexOf(t)] ?? 0; }

  update(s: Snap, me: number, cfg: Balancing) {
    const pr = s.me[me], pn = pr && pr.ro === 1 ? pr.pn ?? 0 : 0;
    document.body.classList.toggle('bwOpen', pn > 0);
    if (!pn) { if (this.kind) this.reset(); return; }
    if (pn !== this.kind) { this.kind = pn; this.key = ''; this.selF = -1; this.selW = -1; this.sent = false; }
    this.root.hidden = false;
    const J = cfg.juice, kn = s.kn ?? [];
    if (pn === 2 && J?.fruits) { // defaults: first unlocked fruit of the list, the weapon in the hand (else the first one with juice room)
      const okF = J.fruits.map(t => FRUITS.indexOf(t)).filter(i => kn.includes(i));
      if (!okF.includes(this.selF)) this.selF = okF[0] ?? -1;
      const ws = JUICE_WEAPONS.map(w => SKILLS.indexOf(w)).filter(i => pr!.ln[i]);
      if (!ws.includes(this.selW)) this.selW = ws[0] ?? -1;
    }
    const key = [pn, pr!.pS ?? -1, this.selF, this.selW, (s.so ?? []).slice(0, 1).concat((s.so ?? []).slice(2)).join(','), (s.jo ?? [-1]).slice(0, 2).join(','), (s.wj ?? []).join(','), (s.bt ?? [])[0] ?? 0,
      kn.join(','), (s.sd ?? []).join(','), (pr!.am ?? []).join(','), (pr!.iv ?? []).join(','), (s.sm ?? []).join(','), Math.floor(s.my ?? 0), innerWidth > 720 ? 1 : 0].join('|');
    if (key !== this.key) { this.key = key; this.build(s, me, cfg, pn); }
    // progress of the paid piece of work
    const p = pn === 1 ? (s.so?.[0] ? s.so[1] : 0) : pn === 2 ? (s.jo ? s.jo[2] : 0) : pn === 3 ? (s.bt?.[0] ? s.bt[1] : 0) : 0;
    const card = this.body.querySelector<HTMLElement>('.rtFert.on');
    if (card) { card.style.setProperty('--p', p.toFixed(3)); const T = pn === 1 ? cfg.compost?.soil?.time ?? 1 : pn === 2 ? J?.time ?? 8 : cfg.mycel?.battery?.time ?? 1; const c = card.querySelector('.rtCost span'); if (c) c.textContent = tfmt(T * (1 - p)); }
  }

  private build(s: Snap, me: number, cfg: Balancing, pn: number) {
    const N = cfg.names, NR = N.research ?? {}, F = N.fields as Record<string, string>, fk = KIND_FIELD[pn];
    this.title.textContent = pn === 4 ? NR.seeds ?? '' : F[fk] ?? '';
    this.hi.innerHTML = pn === 4 ? fruitIcon('seeds') : fieldArt(fk);
    this.sent = false;
    const craft = (a: string, ok: boolean, on: boolean, time: number, p: number) => `<div class="rtFertBot"><button class="rtCraft${ok || on ? '' : ' no'}" data-a="${a}">${esc(NR.craft ?? 'Herstellen')}<i class="rtBar"></i></button><span class="rtCost"><i>${mini('cd')}</i><span>${tfmt(time * (1 - p))}</span></span></div>`;
    let html = '';
    if (pn === 1) { // Pilzkomposter: mushroom points -> one Soil
      const so = s.so ?? [0, 0, 0, 0], on = !!so[0], cost = so[2], have = so[3], S = cfg.compost?.soil;
      const sm = s.sm ?? [], mush = MUSHROOMS.map((id, i) => sm[i] ? `<span class="bwMu"><i>${mushIcon(id)}</i><b>${sm[i]}</b><small>×${S?.points[cfg.mushrooms?.kinds[id]?.rarity ?? 'common'] ?? 1}</small></span>` : '').join('');
      html = `<div class="rtFertGrid"><div class="rtFert${on ? ' on' : ''}${have >= cost ? ' can' : ''}" style="--p:${on ? so[1] : 0}">
        <div class="rtFertTop"><span class="rtFertIc bwBig">${fruitIcon('soil')}</span><span class="rtFertTx"><b>${esc(F.soil ?? NR.soil ?? '')}</b>
        <span class="rtFm${have >= cost || on ? ' ok' : ''}"><i>${mushIcon('champ')}</i><b>${on ? cost : Math.min(have, 999)}/${cost}</b></span></span></div>
        ${mush ? `<div class="bwMus">${mush}</div>` : ''}
        ${craft('soil', have >= cost, on, S?.time ?? 1, on ? so[1] : 0)}</div></div>`;
    } else if (pn === 2) { // Saftpresse: fruit -> debuff on one weapon
      const J = cfg.juice!, kn = s.kn ?? [], jo = s.jo, wj = s.wj ?? [], cost = J.cost ?? 1, iv0 = J.interval ?? 8;
      const juiceOn = (wi: number) => { for (let k = 0; k + 2 < wj.length; k += 3) if (wj[k] === wi) return { f: wj[k + 1], n: wj[k + 2] }; return null; };
      const fruits = (J.fruits ?? []).map(t => {
        const i = FRUITS.indexOf(t), E = J.effects?.[t], lk = !kn.includes(i), n = this.stock(s, me, t);
        return `<button class="bwFruit${lk ? ' lk' : ''}${i === this.selF ? ' sel' : ''}${!lk && n >= cost ? ' can' : ''}" data-f="${i}" aria-label="${esc((N.plants as any)?.[t] ?? t)}">
          <i class="bwFi">${lk ? mini('lock') : fruitIcon(t)}</i>${E ? `<i class="bwFx">${mini(FX_ICON[E.fx])}</i>` : ''}<b>${lk ? '' : `${Math.min(n, 999)}/${cost}`}</b><small>${E && !lk ? esc(J.fxNames?.[E.fx] ?? E.fx) : ''}</small></button>`;
      }).join('');
      const ws = JUICE_WEAPONS.map(w => SKILLS.indexOf(w)).filter(i => s.me[me]?.ln[i]);
      const wpns = ws.map(wi => {
        const j = juiceOn(wi), fx = j ? J.effects?.[FRUITS[j.f]]?.fx : undefined;
        return `<button class="bwWpn${wi === this.selW ? ' sel' : ''}" data-w="${wi}" aria-label="${esc((N.skills as any)?.[SKILLS[wi]] ?? SKILLS[wi])}"><i class="bwWi">${skillIcon(SKILLS[wi])}</i>
          ${j ? `<span class="bwWj"><i>${fruitIcon(FRUITS[j.f])}</i>${fx ? `<i>${mini(FX_ICON[fx])}</i>` : ''}<b>${nf(iv0 / j.n, 2)} s</b></span>` : `<span class="bwWj none">${mini('cd')}</span>`}</button>`;
      }).join('');
      const selT = FRUITS[this.selF], cur = juiceOn(this.selW), nextN = cur && cur.f === this.selF ? cur.n + 1 : 1, on = !!jo;
      const ok = this.selF >= 0 && this.selW >= 0 && this.stock(s, me, selT) >= cost && !on;
      const E = selT ? J.effects?.[selT] : undefined;
      html = `<div class="rtFertGrid"><div class="rtFert bwPress${on ? ' on' : ''}${ok ? ' can' : ''}" style="--p:${on ? jo![2] : 0}">
        <div class="bwRow">${fruits}</div><div class="bwRow">${wpns}</div>
        ${on ? `<div class="bwNow"><i>${fruitIcon(FRUITS[jo![0]])}</i>${mini('cd')}<i>${skillIcon(SKILLS[jo![1]])}</i></div>`
        : E ? `<div class="bwNow"><i>${fruitIcon(selT)}</i><i>${mini(FX_ICON[E.fx])}</i><b>${esc(J.fxNames?.[E.fx] ?? '')}</b><span class="bwIv">${mini('cd')}<b>${cur ? `${nf(iv0 / cur.n, 2)} s → ` : ''}<em>${nf(iv0 / nextN, 2)} s</em></b></span></div>` : ''}
        ${craft('juice', ok, on, J.time ?? 8, on ? jo![2] : 0)}</div></div>`;
    } else if (pn === 3) { // Myzellenmanufaktur: Myzel -> one Myzellenbatterie
      const B = cfg.mycel?.battery, bt = s.bt ?? [0, 0], on = !!bt[0], have = Math.floor(s.my ?? 0), cost = B?.cost ?? 0;
      html = `<div class="rtFertGrid"><div class="rtFert${on ? ' on' : ''}${have >= cost ? ' can' : ''}" style="--p:${on ? bt[1] : 0}">
        <div class="rtFertTop"><span class="rtFertIc bwBig">${mini('battery')}</span><span class="rtFertTx"><b>${esc(NR.battery ?? '')}</b>
        <span class="rtFm${have >= cost || on ? ' ok' : ''}"><i>${mini('mycel')}</i><b>${on ? cost : Math.min(have, 9999)}/${cost}</b></span></span></div>
        ${craft('bat', have >= cost, on, B?.time ?? 1, on ? bt[1] : 0)}</div></div>`;
    } else { // empty bed: a found seed goes in
      const sd = s.sd ?? [];
      const seeds = FRUITS.map((t, i) => sd[i] > 0 && cfg.plants[t] ? `<button class="bwSeed" data-f="${i}" aria-label="${esc((N.plants as any)?.[t] ?? t)}"><i>${fieldArt(t)}</i><b>${sd[i]}</b><small>${esc((N.plants as any)?.[t] ?? t)}</small></button>` : '').join('');
      html = `<div class="bwSeeds">${seeds || `<span class="bwEmpty"><i>${fruitIcon('seeds')}</i><b>0</b></span>`}</div>`;
    }
    this.body.innerHTML = html;
  }
}
void JUICE_FX;
