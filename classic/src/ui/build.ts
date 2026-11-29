// 29.11.2026 Bauen (Basti): a field / building finished in the techtree is not placed in the top-down view any more. A button with the
// field appears; pressing it shows the field as a ghost on the slot next to the player, who walks around with it. Pressing the button
// again builds it there; while the ghost is shown the button is a confirm button with a cancel button next to it. No texts, icons only.
import { Balancing, FRUITS, FruitType } from '../config';
import type { Snap } from '../sim/snap';
import type { GameView } from '../view/view';
import { fieldArt } from './icons';

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="#ff8a7a" stroke-width="3" stroke-linecap="round"/></svg>';
const OK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#1a1206" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export class BuildBtn {
  /** build the next researched field on this slot (sim on the host / solo, message from a guest) */
  onBuild: (slot: number) => void = () => {};
  onSound: (k: 'open' | 'cancel' | 'deny') => void = () => {};
  /** ghost shown (the player walks around with it) */
  ghost = false;
  private target = -1; private type: FruitType | null = null; private shown = ''; private sent = 0;
  private wrap: HTMLElement; private btn: HTMLButtonElement; private yes: HTMLButtonElement; private no: HTMLButtonElement;

  constructor() {
    this.wrap = document.createElement('div'); this.wrap.id = 'bdWrap'; this.wrap.hidden = true;
    this.wrap.innerHTML = `<button class="bdBtn" id="bdBtn" aria-label="Bauen"><span class="bdIc"></span><b class="bdN" hidden></b></button>
      <button class="pcBtn no" id="bdNo" aria-label="Abbrechen" hidden>${X}</button><button class="pcBtn yes" id="bdYes" aria-label="Bauen" hidden>${OK}<span class="bdIc"></span></button>`;
    $('#hud').appendChild(this.wrap);
    this.btn = this.wrap.querySelector('#bdBtn')!; this.yes = this.wrap.querySelector('#bdYes')!; this.no = this.wrap.querySelector('#bdNo')!;
    this.btn.addEventListener('click', () => this.press());
    this.yes.addEventListener('click', () => this.press());
    this.no.addEventListener('click', () => this.cancel());
    for (const b of [this.btn, this.yes, this.no]) b.addEventListener('pointerdown', e => e.stopPropagation()); // no shot / move stick behind it
  }
  get visible() { return !this.wrap.hidden; }
  /** button / key: show the ghost, or (ghost shown) build */
  /** 29.11.2026 tutorial: building only in its step */
  canPress: () => boolean = () => true;
  press() {
    if (this.wrap.hidden) return;
    if (!this.canPress()) { this.deny(); return; }
    if (!this.ghost) { this.ghost = true; this.onSound('open'); return; }
    if (this.target < 0 || performance.now() - this.sent < 400) { this.deny(); return; }
    this.sent = performance.now(); this.onBuild(this.target); this.ghost = false;
  }
  cancel() { if (!this.ghost) return; this.ghost = false; this.onSound('cancel'); }
  reset() { this.ghost = false; this.wrap.hidden = true; this.shown = ''; this.type = null; }
  private deny() { const b = this.yes; b.classList.remove('deny'); void b.offsetWidth; b.classList.add('deny'); this.onSound('deny'); }

  /** every frame; free = nothing else open (menus, panels, placing) */
  update(s: Snap | null, me: number, cfg: Balancing, view: GameView, free: boolean) {
    const q = s?.bq ?? [], ps = s?.pl.find(p => p.id === me), pr = s?.me[me];
    const can = !!s && q.length > 0 && s.ph === 'play' && !!ps?.al && (pr?.ro ?? 0) === 0 && (pr?.pc ?? -1) < 0 && free;
    const type = can ? FRUITS[q[0]] : null;
    if (!can || type !== this.type) this.ghost = false;
    this.type = type; this.wrap.hidden = !can;
    // target: the nearest slot the field fits on, within reach of the player
    this.target = -1;
    const pos = view.myPos(), slots = s?.bp ?? [];
    if (this.ghost && pos && type) {
      const reach = cfg.research?.buildReach ?? 3; let bd = reach;
      for (const i of slots) { const c = view.slotXZ(i); if (!c) continue; const d = Math.hypot(c.x - pos.x, c.z - pos.z); if (d <= bd) { bd = d; this.target = i; } }
    }
    view.setBuildGhost(this.ghost && type ? { type, slot: this.target, ok: this.target >= 0, slots } : null);
    const key = `${type}|${q.length}|${this.ghost ? 1 : 0}|${this.target >= 0 ? 1 : 0}`;
    if (key === this.shown) return; this.shown = key;
    this.wrap.classList.toggle('on', this.ghost);
    this.btn.hidden = this.ghost; this.yes.hidden = this.no.hidden = !this.ghost;
    this.yes.classList.toggle('off', this.target < 0);
    if (type) { const art = fieldArt(type); this.wrap.querySelectorAll('.bdIc').forEach(e => { e.innerHTML = art; }); }
    const n = this.wrap.querySelector<HTMLElement>('.bdN')!; n.hidden = q.length < 2; n.textContent = String(q.length);
  }
}
