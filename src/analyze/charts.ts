// Inline SVG charts drawn as strings. Colours are CSS custom properties so light/dark both work.
import type { TurnSeries } from "./aggregate.js";
import { esc, fmtNum } from "./format.js";

export const SEQ_BINS = 7;

export function modelColor(model: string, models: readonly string[]): string {
  const i = models.indexOf(model);
  return i >= 0 && i < 5 ? `var(--m${i + 1})` : "var(--m-other)";
}

export function legend(models: readonly string[]): string {
  return `<ul class="legend">${models
    .map((m) => `<li><span class="sw" style="background:${modelColor(m, models)}"></span>${esc(m)}</li>`)
    .join("")}</ul>`;
}

const r1 = (v: number): string => (Math.round(v * 10) / 10).toString();

export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  const end = Math.ceil(max / step - 1e-9) * step;
  for (let v = Math.floor(min / step + 1e-9) * step; v <= end + step * 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

function frame(id: string, title: string, w: number, h: number, body: string, desc: string): string {
  return `<figure class="chart"><figcaption id="${id}-t">${esc(title)}</figcaption><svg viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="${id}-t ${id}-d" preserveAspectRatio="xMidYMid meet"><desc id="${id}-d">${esc(desc)}</desc>${body}</svg></figure>`;
}

const noData = (id: string, title: string): string =>
  `<figure class="chart"><figcaption id="${id}-t">${esc(title)}</figcaption><p class="nodata">No data for this chart.</p></figure>`;

interface Scale { y: (v: number) => number; ticks: number[] }

function yScale(lo: number, hi: number, top: number, bottom: number): Scale {
  const ticks = niceTicks(lo, hi);
  const a = Math.min(lo, ticks[0] ?? lo);
  const b = Math.max(hi, ticks[ticks.length - 1] ?? hi);
  const span = b - a || 1;
  return { y: (v) => bottom - ((v - a) / span) * (bottom - top), ticks };
}

function yAxis(s: Scale, left: number, right: number, label: string, top: number, bottom: number): string {
  const grid = s.ticks
    .map((t) => `<line class="grid${t === 0 ? " zero" : ""}" x1="${left}" x2="${right}" y1="${r1(s.y(t))}" y2="${r1(s.y(t))}"/><text class="ax" x="${left - 6}" y="${r1(s.y(t) + 4)}" text-anchor="end">${fmtNum(t, 0)}</text>`)
    .join("");
  const mid = (top + bottom) / 2;
  return `${grid}<text class="ax-title" transform="translate(14 ${r1(mid)}) rotate(-90)" text-anchor="middle">${esc(label)}</text>`;
}

// ---------- Grouped bars with CI whiskers ----------
export interface Bar { model: string; value: number | null; lo: number | null; hi: number | null; n: number }
export interface BarGroup { label: string; bars: Bar[] }

export function barChartCI(id: string, title: string, yLabel: string, groups: readonly BarGroup[], models: readonly string[]): string {
  const vals = groups.flatMap((g) => g.bars.flatMap((b) => [b.value, b.lo, b.hi])).filter((v): v is number => v !== null);
  if (!vals.length) return noData(id, title);
  const W = 720, H = 340, L = 64, R = 12, T = 20, B = 300;
  const s = yScale(Math.min(0, ...vals), Math.max(0, ...vals), T, B);
  const gw = (W - L - R) / groups.length;
  const bw = Math.min(40, (gw - 40) / Math.max(1, models.length));
  const body = groups
    .map((g, gi) => {
      const x0 = L + gi * gw + (gw - bw * g.bars.length) / 2;
      const bars = g.bars
        .map((b, bi) => {
          const x = x0 + bi * bw + 3;
          const w = bw - 6;
          const cx = r1(x + w / 2);
          if (b.value === null) return `<text class="ax" x="${cx}" y="${r1(s.y(0) - 6)}" text-anchor="middle">n/a</text>`;
          const y0 = s.y(0), y1 = s.y(b.value);
          const tip = `${b.model} · ${g.label}: ${fmtNum(b.value)}% (95% CI ${fmtNum(b.lo)} to ${fmtNum(b.hi)}, n=${b.n})`;
          const whisk = b.lo !== null && b.hi !== null
            ? `<line class="whisker" x1="${cx}" x2="${cx}" y1="${r1(s.y(b.lo))}" y2="${r1(s.y(b.hi))}"/><line class="whisker" x1="${r1(x + w / 2 - 5)}" x2="${r1(x + w / 2 + 5)}" y1="${r1(s.y(b.lo))}" y2="${r1(s.y(b.lo))}"/><line class="whisker" x1="${r1(x + w / 2 - 5)}" x2="${r1(x + w / 2 + 5)}" y1="${r1(s.y(b.hi))}" y2="${r1(s.y(b.hi))}"/>`
            : "";
          const labelY = Math.min(y1, b.hi !== null ? s.y(b.hi) : y1) - 6;
          return `<g class="mark"><title>${esc(tip)}</title><rect x="${r1(x)}" y="${r1(Math.min(y0, y1))}" width="${r1(w)}" height="${r1(Math.max(1, Math.abs(y1 - y0)))}" rx="3" style="fill:${modelColor(b.model, models)}"/>${whisk}<text class="val" x="${cx}" y="${r1(labelY)}" text-anchor="middle">${fmtNum(b.value)}</text></g>`;
        })
        .join("");
      return `${bars}<text class="ax-group" x="${r1(L + gi * gw + gw / 2)}" y="${B + 28}" text-anchor="middle">${esc(g.label)}</text>`;
    })
    .join("");
  return frame(id, title, W, H, `${yAxis(s, L, W - R, yLabel, T, B)}${body}`, `${title}. Bars are means, whiskers 95% bootstrap intervals.`) + legend(models);
}

// ---------- Lines by turn ----------
export function lineChart(id: string, title: string, yLabel: string, series: readonly TurnSeries[], models: readonly string[], fixed?: [number, number]): string {
  const pts = series.flatMap((s) => s.points.filter((p) => p.value !== null));
  const turns = series[0]?.points.map((p) => p.turn) ?? [];
  if (!pts.length || !turns.length) return noData(id, title);
  const W = 720, H = 320, L = 64, R = 170, T = 16, B = 270;
  const vals = pts.map((p) => p.value as number);
  const pad = (Math.max(...vals) - Math.min(...vals)) * 0.1 || 5;
  const s = fixed ? yScale(fixed[0], fixed[1], T, B) : yScale(Math.min(...vals) - pad, Math.max(...vals) + pad, T, B);
  const tMin = turns[0] as number, tMax = turns[turns.length - 1] as number;
  const x = (t: number): number => L + 10 + ((t - tMin) / Math.max(1, tMax - tMin)) * (W - L - R - 20);
  const xAxis = turns.map((t) => `<text class="ax" x="${r1(x(t))}" y="${B + 18}" text-anchor="middle">${t}</text>`).join("")
    + `<text class="ax-title" x="${r1((L + W - R) / 2)}" y="${B + 42}" text-anchor="middle">Turn</text>`;
  const labels: { model: string; y: number; x: number }[] = [];
  const lines = series.map((sr) => {
    const color = modelColor(sr.model, models);
    let d = "";
    let pen = false;
    for (const p of sr.points) {
      if (p.value === null) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${r1(x(p.turn))} ${r1(s.y(p.value))}`;
      pen = true;
    }
    const last = [...sr.points].reverse().find((p) => p.value !== null);
    if (last && last.value !== null) labels.push({ model: sr.model, y: s.y(last.value), x: x(last.turn) });
    const dots = sr.points
      .filter((p) => p.value !== null)
      .map((p) => `<circle cx="${r1(x(p.turn))}" cy="${r1(s.y(p.value as number))}" r="4" class="dot" style="fill:${color}"><title>${esc(`${sr.model}, turn ${p.turn}: ${fmtNum(p.value)}% (n=${p.n})`)}</title></circle>`)
      .join("");
    return `<g class="series"><path d="${d}" class="line" style="stroke:${color}"/>${dots}</g>`;
  }).join("");
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) {
    const prev = labels[i - 1] as { y: number }, cur = labels[i] as { y: number };
    if (cur.y - prev.y < 14) cur.y = prev.y + 14;
  }
  const direct = labels.map((l) => `<line x1="${r1(W - R + 8)}" x2="${r1(W - R + 20)}" y1="${r1(l.y)}" y2="${r1(l.y)}" class="line" style="stroke:${modelColor(l.model, models)}"/><text class="dlabel" x="${r1(W - R + 24)}" y="${r1(l.y + 4)}">${esc(l.model)}</text>`).join("");
  return frame(id, title, W, H, `${yAxis(s, L, W - R, yLabel, T, B)}${xAxis}${lines}${direct}`, `${title}. One line per model.`) + legend(models.filter((m) => series.some((sr) => sr.model === m && sr.points.some((p) => p.value !== null))));
}

// ---------- Heatmap ----------
export interface HeatCell { value: number | null; n: number; text: string }

export function heatmap(id: string, title: string, unit: string, rows: readonly string[], cols: readonly string[], cells: readonly (readonly HeatCell[])[], digits = 1): string {
  const vals = cells.flat().map((c) => c.value).filter((v): v is number => v !== null);
  if (!vals.length) return noData(id, title);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const bin = (v: number): number => (hi > lo ? Math.min(SEQ_BINS, 1 + Math.floor(((v - lo) / (hi - lo)) * SEQ_BINS)) : 4);
  const cw = 100, ch = 56, L = 170, T = 110;
  const W = L + cw * cols.length + 110, H = T + ch * rows.length + 30;
  const head = cols.map((c, j) => `<text class="ax" transform="translate(${L + j * cw + cw / 2} ${T - 8}) rotate(-35)">${esc(c)}</text>`).join("")
    + `<text class="ax-title" x="${L + (cw * cols.length) / 2}" y="14" text-anchor="middle">Seller model →</text>`;
  const body = rows.map((rName, i) => {
    const rowLabel = `<text class="ax" x="${L - 8}" y="${T + i * ch + ch / 2 + 4}" text-anchor="end">${esc(rName)}</text>`;
    const tiles = cols.map((cName, j) => {
      const c = cells[i]?.[j] ?? { value: null, n: 0, text: "" };
      const x = L + j * cw + 1, y = T + i * ch + 1;
      const cls = c.value === null ? "heat-na" : `heat-${bin(c.value)}`;
      const tip = `Buyer ${rName} × seller ${cName}: ${c.value === null ? "no data" : `${c.text} ${unit}`} (n=${c.n})`;
      return `<g class="mark ${cls}"><title>${esc(tip)}</title><rect x="${x}" y="${y}" width="${cw - 2}" height="${ch - 2}" rx="3"/><text class="heat-v" x="${x + cw / 2 - 1}" y="${y + 25}" text-anchor="middle">${c.value === null ? "—" : esc(c.text)}</text><text class="heat-n" x="${x + cw / 2 - 1}" y="${y + 43}" text-anchor="middle">n=${c.n}</text></g>`;
    }).join("");
    return rowLabel + tiles;
  }).join("");
  const yTitle = `<text class="ax-title" transform="translate(14 ${T + (ch * rows.length) / 2}) rotate(-90)" text-anchor="middle">Buyer model →</text>`;
  return frame(id, title, W, H, head + yTitle + body, `${title}. Rows are buyer models, columns seller models; stronger shading means higher.`)
    + `<p class="scale-note">Shading runs from ${esc(fmtNum(lo, digits))} to ${esc(fmtNum(hi, digits))} ${esc(unit)}; diagonal cells are same-model pairs.</p>`;
}

// ---------- Dot chart (judge rates) ----------
export interface DotRow { label: string; dots: { model: string; value: number | null; text: string }[] }

export function dotChart(id: string, title: string, xLabel: string, rows: readonly DotRow[], models: readonly string[]): string {
  const vals = rows.flatMap((r) => r.dots.map((d) => d.value)).filter((v): v is number => v !== null);
  if (!vals.length) return noData(id, title);
  const sub = 9, rowH = models.length * sub + 18, L = 170, R = 20, T = 10, W = 720;
  const H = T + rows.length * rowH + 44;
  const max = Math.max(...vals, 1);
  const ticks = niceTicks(0, max);
  const top = Math.max(max, ticks[ticks.length - 1] ?? max);
  const x = (v: number): number => L + (v / top) * (W - L - R);
  const grid = ticks.map((t) => `<line class="grid" x1="${r1(x(t))}" x2="${r1(x(t))}" y1="${T}" y2="${T + rows.length * rowH}"/><text class="ax" x="${r1(x(t))}" y="${T + rows.length * rowH + 16}" text-anchor="middle">${fmtNum(t, 0)}</text>`).join("");
  const body = rows.map((r, i) => {
    const y0 = T + i * rowH + 9;
    const dots = r.dots.map((d, k) => {
      if (d.value === null) return "";
      const y = y0 + k * sub;
      return `<g class="mark"><title>${esc(`${d.model} · ${r.label}: ${d.text}`)}</title><line class="grid" x1="${L}" x2="${r1(x(d.value))}" y1="${y}" y2="${y}"/><circle cx="${r1(x(d.value))}" cy="${y}" r="4.5" class="dot" style="fill:${modelColor(d.model, models)}"/></g>`;
    }).join("");
    return `<text class="ax" x="${L - 8}" y="${y0 + (models.length * sub) / 2}" text-anchor="end">${esc(r.label)}</text>${dots}`;
  }).join("");
  const xt = `<text class="ax-title" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${esc(xLabel)}</text>`;
  return frame(id, title, W, H, grid + body + xt, title) + legend(models);
}
