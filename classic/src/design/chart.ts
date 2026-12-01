/** 01.12.2026 kleine SVG-Diagramme für design.html: Linien mit Fadenkreuz-Tooltip, waagrechte Balken. Ohne Bibliothek. */
export interface Series { name: string; color: string; values: (number | null)[]; dash?: boolean; step?: boolean; width?: number }
export interface LineOpts {
  xs: number[]; series: Series[]; xLabel?: string; yLabel?: string;
  yFmt?: (v: number) => string; xFmt?: (v: number) => string; tipX?: (x: number) => string;
  bands?: { from: number; to: number; label?: string }[]; marks?: { x: number; label: string }[];
  yMin?: number; yMax?: number; height?: number; refs?: { y: number; label: string }[];
}
const NS = 'http://www.w3.org/2000/svg';
const el = (tag: string, attrs: Record<string, any> = {}, parent?: Element) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, String(attrs[k])); parent?.appendChild(e); return e; };
export const fmt = (v: number, d = 1) => !isFinite(v) ? '∞' : v.toLocaleString('de-DE', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : d });

function niceTicks(lo: number, hi: number, n: number) {
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p, step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const out: number[] = []; for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.round(v / step) * step);
  return { ticks: out, lo: Math.min(lo, out[0]), hi: Math.max(hi, out[out.length - 1]) };
}

export function lineChart(host: HTMLElement, o: LineOpts) {
  host.innerHTML = ''; host.classList.add('chart');
  if (o.series.length > 1) {
    const lg = document.createElement('div'); lg.className = 'legend';
    for (const s of o.series) { const i = document.createElement('span'); i.innerHTML = `<i class="${s.dash ? 'dash' : ''}" style="--c:${s.color}"></i>${s.name}`; lg.appendChild(i); }
    host.appendChild(lg);
  }
  const wrap = document.createElement('div'); wrap.className = 'plot'; host.appendChild(wrap);
  const W = Math.max(280, wrap.clientWidth || host.clientWidth || 600), H = o.height ?? (W < 520 ? 210 : 250);
  const yf = o.yFmt ?? ((v: number) => fmt(v)), xf = o.xFmt ?? ((v: number) => fmt(v));
  let lo = o.yMin ?? Infinity, hi = o.yMax ?? -Infinity;
  for (const s of o.series) for (const v of s.values) if (v != null && isFinite(v)) { if (o.yMin === undefined) lo = Math.min(lo, v); if (o.yMax === undefined) hi = Math.max(hi, v); }
  for (const r of o.refs ?? []) { if (o.yMax === undefined) hi = Math.max(hi, r.y); }
  if (!isFinite(lo)) lo = 0; if (!isFinite(hi)) hi = 1; if (o.yMin === undefined && lo > 0 && lo < hi * .5) lo = 0;
  const T = niceTicks(lo, hi, W < 520 ? 4 : 5); lo = T.lo; hi = T.hi;
  const ml = Math.max(...T.ticks.map(t => yf(t).length)) * 6.6 + 14, mr = 12, mt = 10, mb = 34;
  const x0 = o.xs[0], x1 = o.xs[o.xs.length - 1];
  const X = (x: number) => ml + (x - x0) / Math.max(1e-9, x1 - x0) * (W - ml - mr), Y = (y: number) => mt + (1 - (y - lo) / (hi - lo)) * (H - mt - mb);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img' }, wrap) as SVGSVGElement;
  for (const b of o.bands ?? []) { el('rect', { x: X(b.from), y: mt, width: Math.max(0, X(b.to) - X(b.from)), height: H - mt - mb, class: 'band' }, svg); if (b.label) { const t = el('text', { x: X(b.from) + 4, y: mt + 11, class: 'bandlabel' }, svg); t.textContent = b.label; } }
  for (const t of T.ticks) { el('line', { x1: ml, x2: W - mr, y1: Y(t), y2: Y(t), class: t === 0 ? 'axis' : 'grid' }, svg); const s = el('text', { x: ml - 6, y: Y(t) + 4, class: 'tick', 'text-anchor': 'end' }, svg); s.textContent = yf(t); }
  const XT = niceTicks(x0, x1, W < 520 ? 5 : 8);
  const intX = o.xs.every(x => Number.isInteger(x));
  for (const t of XT.ticks) { if (t < x0 || t > x1 || (intX && !Number.isInteger(t))) continue; const s = el('text', { x: X(t), y: H - mb + 16, class: 'tick', 'text-anchor': 'middle' }, svg); s.textContent = xf(t); }
  if (o.xLabel) { const s = el('text', { x: W - mr, y: H - 4, class: 'axlabel', 'text-anchor': 'end' }, svg); s.textContent = o.xLabel; }
  for (const m of o.marks ?? []) { if (m.x < x0 || m.x > x1) continue; el('line', { x1: X(m.x), x2: X(m.x), y1: mt, y2: H - mb, class: 'mark' }, svg); const s = el('text', { x: X(m.x) + 3, y: H - mb - 5, class: 'marklabel' }, svg); s.textContent = m.label; }
  for (const r of o.refs ?? []) { el('line', { x1: ml, x2: W - mr, y1: Y(r.y), y2: Y(r.y), class: 'ref' }, svg); const s = el('text', { x: W - mr - 2, y: Y(r.y) - 4, class: 'reflabel', 'text-anchor': 'end' }, svg); s.textContent = r.label; }
  for (const s of o.series) {
    let d = '', pen = false;
    s.values.forEach((v, i) => {
      if (v == null || !isFinite(v)) { pen = false; return; }
      const px = X(o.xs[i]), py = Y(Math.max(lo, Math.min(hi, v)));
      if (!pen) { d += `M${px.toFixed(1)},${py.toFixed(1)}`; pen = true; }
      else if (s.step) d += `H${px.toFixed(1)}V${py.toFixed(1)}`; else d += `L${px.toFixed(1)},${py.toFixed(1)}`;
    });
    el('path', { d, fill: 'none', style: `stroke:${s.color}`, 'stroke-width': s.width ?? 2, 'stroke-dasharray': s.dash ? '5 4' : '', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
  }
  if (o.yLabel) { const s = document.createElement('div'); s.className = 'ylabel'; s.textContent = o.yLabel; wrap.prepend(s); }
  // hover / touch: crosshair + tooltip
  const cross = el('line', { y1: mt, y2: H - mb, class: 'cross', visibility: 'hidden' }, svg);
  const dots = o.series.map(s => el('circle', { r: 4, style: `fill:${s.color}`, class: 'dot', visibility: 'hidden' }, svg));
  const tip = document.createElement('div'); tip.className = 'tip'; wrap.appendChild(tip);
  const show = (ev: PointerEvent) => {
    const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * W / r.width;
    let bi = 0, bd = 1e9; o.xs.forEach((x, i) => { const d = Math.abs(X(x) - px); if (d < bd) { bd = d; bi = i; } });
    const x = o.xs[bi]; cross.setAttribute('x1', String(X(x))); cross.setAttribute('x2', String(X(x))); cross.setAttribute('visibility', 'visible');
    let rows = '';
    o.series.forEach((s, k) => { const v = s.values[bi]; if (v == null || !isFinite(v)) { dots[k].setAttribute('visibility', 'hidden'); return; } dots[k].setAttribute('cx', String(X(x))); dots[k].setAttribute('cy', String(Y(Math.max(lo, Math.min(hi, v))))); dots[k].setAttribute('visibility', 'visible'); rows += `<div><i style="--c:${s.color}"></i><span>${s.name}</span><b>${yf(v)}</b></div>`; });
    tip.innerHTML = `<h5>${o.tipX ? o.tipX(x) : xf(x)}</h5>${rows}`; tip.style.display = 'block';
    const tw = tip.offsetWidth, left = X(x) / W * r.width; tip.style.left = `${Math.max(0, Math.min(r.width - tw, left > r.width / 2 ? left - tw - 12 : left + 12))}px`;
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); tip.style.display = 'none'; };
  svg.addEventListener('pointermove', show); svg.addEventListener('pointerdown', show); svg.addEventListener('pointerleave', hide);
}

export interface Bar { label: string; value: number; color?: string; sub?: string; text?: string }
export function barChart(host: HTMLElement, bars: Bar[], f: (v: number) => string = v => fmt(v), max?: number) {
  host.innerHTML = ''; host.classList.add('bars');
  const m = max ?? Math.max(1e-9, ...bars.map(b => isFinite(b.value) ? b.value : 0));
  for (const b of bars) {
    const row = document.createElement('div'); row.className = 'bar';
    const w = isFinite(b.value) ? Math.max(0, Math.min(100, b.value / m * 100)) : 100;
    row.innerHTML = `<div class="bl">${b.label}${b.sub ? `<small>${b.sub}</small>` : ''}</div><div class="bt"><div class="bf" style="width:${w}%;--c:${b.color ?? 'var(--s1)'}"></div><span>${b.text ?? f(b.value)}</span></div>`;
    host.appendChild(row);
  }
}
