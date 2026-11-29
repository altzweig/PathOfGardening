// 29.11.2026 (Basti) Level-up: instead of a Myzelle every few levels the player chooses between two options (balancing.yaml levelChoice).
// Their effects come later; for now the screen only opens, shows A and B and closes again on a pick. Every client shows it for itself
// (the level is the team's); solo the game waits while it is open (main.ts -> sim.tutPause). No explanation texts: level number + options.
import type { Balancing } from '../config';

export class LevelChoice {
  /** a pick (option key) - no effect yet, the hook for later */
  onPick: (key: string, level: number) => void = () => {};
  onOpen: () => void = () => {};
  private el: HTMLElement; private queue: number[] = []; private cur = -1; private t0 = 0;
  constructor() {
    this.el = document.createElement('div'); this.el.id = 'lvChoice'; this.el.hidden = true; this.el.setAttribute('role', 'dialog');
    document.body.appendChild(this.el);
    this.el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.lvcOpt'); if (!b || this.el.classList.contains('done') || performance.now() - this.t0 < 350) return;
      this.el.classList.add('done'); b.classList.add('chosen');
      const lv = this.cur; this.onPick(b.dataset.k!, lv);
      setTimeout(() => { this.el.hidden = true; this.cur = -1; }, 260);
    });
    addEventListener('keydown', e => { // PC: A / B or 1 / 2
      if (this.el.hidden || e.repeat) return; const k = e.key.toLowerCase(), i = k === 'a' || k === '1' ? 0 : k === 'b' || k === '2' ? 1 : -1;
      const b = this.el.querySelectorAll<HTMLElement>('.lvcOpt')[i]; if (b) { e.preventDefault(); e.stopPropagation(); b.click(); }
    }, true);
  }
  get open() { return !this.el.hidden; }
  /** a level-up happened (team level) */
  push(lv: number) { if (!this.queue.includes(lv) && lv !== this.cur) this.queue.push(lv); }
  reset() { this.queue = []; this.cur = -1; this.el.hidden = true; }
  /** every frame: opens the next one when nothing else is in the way (free = no other screen / place mode / pause) */
  update(cfg: Balancing, free: boolean) {
    const O = cfg.levelChoice?.options ?? []; if (!O.length) { this.queue = []; return; }
    if (!this.el.hidden || !free || !this.queue.length) return;
    this.cur = this.queue.shift()!; this.t0 = performance.now();
    const esc = (t: string) => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    this.el.classList.remove('done');
    this.el.innerHTML = `<div class="lvcBox"><div class="lvcLv">${esc(cfg.names.research?.levelUp ?? '')}<b>${this.cur}</b></div>
      <div class="lvcRow">${O.slice(0, 2).map(o => `<button class="lvcOpt" data-k="${esc(o.key)}">${esc(o.title)}</button>`).join('')}</div></div>`;
    this.el.hidden = false; this.onOpen();
  }
}
