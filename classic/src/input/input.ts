// PC (24.11.2026: WASD, Space harvests, left / right click fire the primary / secondary weapon, 1-0 pick a slot, Q / E next primary / secondary,
// Alt shows the keys on the bar; all keys changeable, see keys.ts) and touch (move stick + attack, shoot and switch buttons) both produce the same Intent.
import { WEAPONS, Weapon } from '../config';
import { SLOT_ACTS, actOf, keys as KB } from './keys';
import { Intent, emptyIntent } from '../sim/snap';
import type { GameView } from '../view/view';

interface Stick { id: number | null; ox: number; oy: number; R: number; x: number; y: number; mag: number }
const newStick = (): Stick => ({ id: null, ox: 0, oy: 0, R: 52, x: 0, y: 0, mag: 0 });

export class Input {
  enabled = false;
  onPause: () => void = () => {};
  onCheat: () => void = () => {};
  /** 25.11.2026 Werkbank-Techtree: the tree key opens / closes the panel (also while the input is off, i.e. with the panel open) */
  onTree: () => void = () => {};
  /** 29.11.2026 Produktion key (panel) and Bauen key (ghost of a researched field: show / set) */
  onProd: () => void = () => {};
  /** 29.11.2026 Saftpresse window (H, from anywhere) */
  onJuice: () => void = () => {};
  /** 29.11.2026 tap / click on a building in the world: true = it opened (the click does not shoot) */
  pickBld: (x: number, y: number, touch: boolean) => boolean = () => false;
  private tap: { id: number; x: number; y: number; t: number } | null = null;
  onBuild: () => void = () => {};
  /** Alt: show the key of every slot on the weapon bar (default off) */
  onKeysToggle: () => void = () => {};
  /** set while the controls page waits for a new key: the next key press goes there instead of the game */
  capture: ((code: string) => void) | null = null;
  private keys: Record<string, boolean> = {};
  private mouse: { x: number; y: number } | null = null;
  private mouseDown = false; private rmbDown = false;
  private clickLatch = false; private rclickLatch = false; // a click shorter than a frame still fires once
  /** how often each thing was pressed this session (tutorial steps, 24.11.2026) */
  used = { sprint: 0, harvest: 0, prim: 0, sec: 0, nextP: 0, nextS: 0, pick: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  /** 29.11.2026 (Basti) tutorial: only the shown action works (hold = harvest / work key, fire = weapons, swap = weapon switching); null = all */
  lock: { hold: boolean; fire: boolean; swap: boolean } | null = null;
  private keysArmed = false;
  private harvLatch = false; // a harvest-key tap shorter than a frame still rakes once
  private pick = 0; private pickS = -1; private cycP = 0; private cycS = 0;
  private mode: 'pc' | 'touch';
  private cycle = 0; private berry = 0; private tapSeq = 0; private tapW: Weapon | null = null;
  private move = newStick();
  private aim = newStick();
  private aimW: Weapon | null = null; private aimT0 = 0; private aimEl: HTMLElement | null = null; private aimLong = false;
  private moveEl = document.getElementById('moveStick')!;
  private aimStickEl = document.getElementById('aimStick')!;
  /** touches on the free screen (not on a button): one on the left = move stick; two at once = pinch zoom (23.11.2026) */
  private free = new Map<number, { x: number; y: number }>();
  private pinch: { a: number; b: number; d0: number; z0: number } | null = null;

  constructor(private view: GameView, touchDefault: boolean) {
    this.mode = touchDefault ? 'touch' : 'pc';
    document.body.dataset.input = this.mode;
    addEventListener('pointerdown', e => this.down(e), { passive: false });
    addEventListener('pointermove', e => this.pmove(e));
    addEventListener('pointerup', e => this.up(e)); addEventListener('pointercancel', e => this.up(e));
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mouseup', e => { if (e.button === 0) this.mouseDown = false; if (e.button === 2) this.rmbDown = false; });
    addEventListener('keydown', e => {
      if (this.capture) { e.preventDefault(); if (e.code !== 'Escape') this.capture(e.code); else this.capture(''); return; }
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys[e.code] = true; this.setMode('pc');
      if (e.code === 'Escape') { this.onPause(); return; }
      const a = actOf(e.code);
      this.keysArmed = a === 'keys' && !e.repeat ? true : a === 'keys' && this.keysArmed; // Alt toggles on release, not with Alt+Tab etc.
      if (a || e.code === 'Tab' || e.altKey) e.preventDefault(); // Space scrolls, Alt opens the browser menu, Tab moves focus
      if (!a || e.repeat) return;
      if (a === 'sprint') this.used.sprint++;
      else if (a === 'harvest' && this.enabled) { this.harvLatch = true; this.used.harvest++; } // tap = one stroke, held = keeps raking, see intent()
      else if ((a === 'nextP' || a === 'nextS' || a === 'berry' || SLOT_ACTS.includes(a)) && this.lock && !this.lock.swap) { /* tutorial: no switching */ }
      else if (a === 'nextP' && this.enabled) { this.cycP++; this.used.nextP++; }
      else if (a === 'nextS' && this.enabled) { this.cycS++; this.used.nextS++; }
      else if (a === 'berry' && this.enabled) this.berry++; // shotgun: next berry
      else if (a === 'cheat') this.onCheat();
      else if (a === 'tree') this.onTree();
      else if (a === 'prod') this.onProd();
      else if (a === 'juice') this.onJuice();
      else if (a === 'build') this.onBuild();
      else { const i = SLOT_ACTS.indexOf(a); if (i >= 0 && this.enabled) { this.pick++; this.pickS = i; this.used.pick[i]++; } }
    });
    addEventListener('keyup', e => {
      if (e.key === 'Alt') e.preventDefault();
      if (this.keysArmed && actOf(e.code) === 'keys') { this.keysArmed = false; this.onKeysToggle(); }
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keysArmed = false; this.releaseAll(); });
  }
  private setMode(m: 'pc' | 'touch') { if (this.mode !== m) { this.mode = m; document.body.dataset.input = m; } }
  get isTouch() { return this.mode === 'touch'; }

  private down(e: PointerEvent) {
    if (this.lock && !this.lock.swap && (e.target as HTMLElement)?.closest?.('.berry, #cycBtn')) { e.preventDefault(); return; } // tutorial: no switching
    if ((e.target as HTMLElement)?.closest?.('.berry') && this.enabled) { this.berry++; e.preventDefault(); return; } // shotgun badge: next berry
    if ((e.target as HTMLElement)?.closest?.('#cycBtn') && this.enabled) { this.cycle++; this.setMode('touch'); e.preventDefault(); return; } // touch: tap = next weapon (24.11.2026)
    if (e.pointerType === 'mouse') {
      this.setMode('pc'); this.mouse = { x: e.clientX, y: e.clientY };
      if (this.enabled && (e.target as HTMLElement).id === 'c') {
        if (e.button === 0 && this.pickBld(e.clientX, e.clientY, false)) return; // 29.11.2026 clicked a building next to the player
        const nf = !!this.lock && !this.lock.fire; // tutorial: no shooting yet
        if (e.button === 0) { this.mouseDown = !nf; this.clickLatch = !nf; this.used.prim++; }
        if (e.button === 2) { this.rmbDown = !nf; this.rclickLatch = !nf; this.used.sec++; }
      }
      return;
    }
    this.setMode('touch');
    if (!this.enabled) return;
    const t = e.target as HTMLElement;
    this.tap = t.id === 'c' || !(t.closest('button') || t.closest('.ov') || t.closest('.skill')) ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null; // 29.11.2026 a short tap may open a building
    if (t.closest('button') || t.closest('.ov')) return;
    const sk = t.closest('.skill') as HTMLElement | null;
    if (sk && !sk.hidden) {
      if (this.aim.id !== null) return;
      if (this.lock && (sk.dataset.skill === 'rake' ? !this.lock.hold : !this.lock.fire)) { e.preventDefault(); return; } // tutorial: only the shown button
      const r = sk.getBoundingClientRect();
      this.startAim(e, sk.dataset.skill as Weapon, r.left + r.width / 2, r.top + r.height / 2, 56, sk);
      e.preventDefault(); return;
    }
    // free screen: the left part moves; a second finger anywhere turns both into a pinch (zoom), no second stick any more
    this.free.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!this.pinch && this.free.size >= 2) {
      const [a, b] = [...this.free.keys()].slice(-2), A = this.free.get(a)!, B = this.free.get(b)!;
      this.pinch = { a, b, d0: Math.max(20, Math.hypot(A.x - B.x, A.y - B.y)), z0: this.view.zoom };
      if (this.move.id === a || this.move.id === b) { Object.assign(this.move, newStick()); this.moveEl.style.display = 'none'; }
    } else if (!this.pinch && e.clientX < innerWidth * .45 && this.move.id === null) {
      Object.assign(this.move, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0, mag: 0 });
      this.showStick(this.moveEl, e.clientX, e.clientY);
    }
    e.preventDefault();
  }
  private startAim(e: PointerEvent, w: Weapon, ox: number, oy: number, R: number, el: HTMLElement | null) {
    Object.assign(this.aim, { id: e.pointerId, ox, oy, R, x: 0, y: 0, mag: 0 });
    this.aimW = w; this.aimT0 = performance.now(); this.aimEl = el; this.aimLong = false;
    if (el) el.classList.add('held');
  }
  private showStick(el: HTMLElement, x: number, y: number) { el.style.display = 'block'; el.style.left = x + 'px'; el.style.top = y + 'px'; (el.firstElementChild as HTMLElement).style.transform = ''; }
  private stickVec(s: Stick, x: number, y: number) {
    let dx = x - s.ox, dy = y - s.oy; const m = Math.hypot(dx, dy);
    if (m > s.R) { dx *= s.R / m; dy *= s.R / m; }
    s.x = dx / s.R; s.y = dy / s.R; s.mag = Math.min(1, m / s.R); return [dx, dy];
  }
  private pmove(e: PointerEvent) {
    if (e.pointerType === 'mouse') { this.mouse = { x: e.clientX, y: e.clientY }; return; }
    const fp = this.free.get(e.pointerId); if (fp) { fp.x = e.clientX; fp.y = e.clientY; }
    if (this.pinch && (e.pointerId === this.pinch.a || e.pointerId === this.pinch.b)) {
      const A = this.free.get(this.pinch.a), B = this.free.get(this.pinch.b);
      if (A && B) this.view.setZoom(this.pinch.z0 * this.pinch.d0 / Math.max(20, Math.hypot(A.x - B.x, A.y - B.y))); // fingers apart = closer
      return;
    }
    if (e.pointerId === this.move.id) { const [dx, dy] = this.stickVec(this.move, e.clientX, e.clientY); (this.moveEl.firstElementChild as HTMLElement).style.transform = `translate(${dx}px,${dy}px)`; }
    else if (e.pointerId === this.aim.id) { // 28.11.2026 (Basti): dragging the shoot button (right thumb) sets the shot direction again
      const [dx, dy] = this.stickVec(this.aim, e.clientX, e.clientY);
      const kn = this.aimEl ? this.aimEl.querySelector('.kn') as HTMLElement : this.aimStickEl.firstElementChild as HTMLElement;
      kn.style.transform = `translate(${dx}px,${dy}px)`;
    }
  }
  private up(e: PointerEvent) {
    { const q = this.tap; if (q && q.id === e.pointerId) { this.tap = null; if (e.type === 'pointerup' && performance.now() - q.t < 350 && Math.hypot(e.clientX - q.x, e.clientY - q.y) < 14) this.pickBld(e.clientX, e.clientY, true); } }
    if (e.pointerType === 'mouse') return;
    this.free.delete(e.pointerId);
    if (this.pinch && (e.pointerId === this.pinch.a || e.pointerId === this.pinch.b)) this.pinch = null;
    if (e.pointerId === this.move.id) { Object.assign(this.move, newStick()); this.moveEl.style.display = 'none'; }
    else if (e.pointerId === this.aim.id) this.releaseAim(true);
  }
  private releaseAim(allowTap: boolean) {
    if (allowTap && this.aimW && !this.aimLong && this.enabled) { this.tapSeq++; this.tapW = this.aimW; }
    if (this.aimEl) { this.aimEl.classList.remove('held'); (this.aimEl.querySelector('.kn') as HTMLElement).style.transform = ''; }
    Object.assign(this.aim, newStick()); this.aimW = null; this.aimEl = null; this.aimStickEl.style.display = 'none';
  }
  releaseAll() {
    this.free.clear(); this.pinch = null;
    this.releaseAim(false); Object.assign(this.move, newStick()); this.moveEl.style.display = 'none';
    this.mouseDown = this.rmbDown = false; this.clickLatch = this.rclickLatch = this.harvLatch = false; this.keys = {};
  }

  /** builds the intent for this frame; activeWeapon comes from the latest snapshot */
  intent(activeWeapon: Weapon): Intent {
    const it = emptyIntent(); it.cycle = this.cycle; it.berry = this.berry; it.tapSeq = this.tapSeq; it.tapW = this.tapW;
    it.pick = this.pick; it.pickS = this.pickS; it.cycP = this.cycP; it.cycS = this.cycS;
    this.view.localAim.show = false;
    if (!this.enabled) return it;
    let mx = this.move.x, mz = this.move.y;
    const k = this.keys;
    if (k[KB.up] || k.ArrowUp) mz -= 1; if (k[KB.down] || k.ArrowDown) mz += 1;
    if (k[KB.left] || k.ArrowLeft) mx -= 1; if (k[KB.right] || k.ArrowRight) mx += 1;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    it.mx = mx; it.mz = mz;
    it.sprint = !!(k[KB.sprint] || (/^Shift/.test(KB.sprint) && (k.ShiftLeft || k.ShiftRight))); // 24.11.2026 Basti: Shift sprints (costs stamina)
    if (this.mode === 'pc') {
      const d = this.mouse ? this.view.groundDir(this.mouse.x, this.mouse.y) : null;
      if (d) { it.ax = d[0]; it.az = d[1]; it.aim = true; Object.assign(this.view.localAim, { weapon: activeWeapon, x: d[0], z: d[1], show: true }); }
      // 24.11.2026 (Basti): left click fires the primary weapon, right click the secondary, Space harvests / rakes
      if (this.mouseDown || this.clickLatch) it.fire = 'prim';
      else if (this.rmbDown || this.rclickLatch) it.fire = 'sec';
      else if (k[KB.harvest] || this.harvLatch) it.fire = 'rake';
      this.clickLatch = this.rclickLatch = this.harvLatch = false;
    } else if (this.aimW) { // touch: tap = one shot where the player looks, hold = continuous fire, drag = aim (28.11.2026: still no auto-aim)
      const long = performance.now() - this.aimT0 > 140 || this.aim.mag > .25;
      if (long) { this.aimLong = true; it.fire = this.aimW; }
      if (this.aim.mag > .25) {
        it.ax = this.aim.x; it.az = this.aim.y; it.aim = true;
        Object.assign(this.view.localAim, { weapon: this.aimW, x: this.aim.x / this.aim.mag, z: this.aim.y / this.aim.mag, show: true });
      }
    }
    if (this.lock) { // tutorial: drop what is not shown right now
      if (it.fire === 'rake' && !this.lock.hold) it.fire = null;
      else if (it.fire && it.fire !== 'rake' && !this.lock.fire) it.fire = null;
    }
    return it;
  }
}
export { WEAPONS };
