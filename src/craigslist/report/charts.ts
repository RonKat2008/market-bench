// Grouped bars with 95% whiskers and an optional dashed reference line per group (the human value).
// Same marks, classes and frame as src/analyze/charts.ts barChartCI, so it follows the report's light and dark tokens.
import { niceTicks } from "../../analyze/charts";
import { esc, fmtNum } from "../../analyze/format";

export interface Series { key: string; label: string; color: string }
export interface GBar { key: string; value: number | null; lo: number | null; hi: number | null; n: number }
export interface GGroup { label: string; bars: GBar[]; ref?: { value: number | null; label: string } }

const r1 = (v: number): string => (Math.round(v * 10) / 10).toString();

/** Source colours: tokens that exist in both themes and differ from the five model colours' order. */
export const SOURCE_SERIES: readonly Series[] = [
  { key: "human", label: "Humans", color: "var(--ink-2)" },
  { key: "pair", label: "Agents one-on-one", color: "var(--accent)" },
  { key: "market", label: "Agents in market", color: "var(--private-edge)" },
];

function legend(series: readonly Series[], ref: boolean): string {
  const items = series.map((s) => `<li><span class="sw" style="background:${s.color}"></span>${esc(s.label)}</li>`);
  if (ref) items.push(`<li><span class="sw" style="background:transparent;border-top:2px dashed var(--ink);height:0;border-radius:0"></span>Humans (reference line)</li>`);
  return `<ul class="legend">${items.join("")}</ul>`;
}

export function groupedBars(id: string, title: string, yLabel: string, groups: readonly GGroup[], series: readonly Series[], unit = "%"): string {
  const vals = groups.flatMap((g) => [...g.bars.flatMap((b) => [b.value, b.lo, b.hi]), g.ref?.value ?? null]).filter((v): v is number => v !== null && Number.isFinite(v));
  if (!groups.some((g) => g.bars.some((b) => b.value !== null))) {
    return `<figure class="chart"><figcaption id="${id}-t">${esc(title)}</figcaption><p class="nodata">No data for this chart yet.</p></figure>`;
  }
  const W = 720, H = 340, L = 64, R = 12, T = 24, B = 300;
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
  const lo = Math.min(0, ...vals, ticks[0] ?? 0), hi = Math.max(...vals, ticks[ticks.length - 1] ?? 0);
  const y = (v: number): number => B - ((v - lo) / (hi - lo || 1)) * (B - T);
  const axis = ticks.map((t) => `<line class="grid${t === 0 ? " zero" : ""}" x1="${L}" x2="${W - R}" y1="${r1(y(t))}" y2="${r1(y(t))}"/><text class="ax" x="${L - 6}" y="${r1(y(t) + 4)}" text-anchor="end">${fmtNum(t, 0)}</text>`).join("")
    + `<text class="ax-title" transform="translate(14 ${r1((T + B) / 2)}) rotate(-90)" text-anchor="middle">${esc(yLabel)}</text>`;
  const gw = (W - L - R) / groups.length;
  const bw = Math.min(40, (gw - 24) / Math.max(1, series.length));
  const colorOf = new Map(series.map((s) => [s.key, s]));
  const body = groups.map((g, gi) => {
    const x0 = L + gi * gw + (gw - bw * g.bars.length) / 2;
    const bars = g.bars.map((b, bi) => {
      const x = x0 + bi * bw + 3, w = bw - 6, cx = r1(x + w / 2);
      const s = colorOf.get(b.key);
      if (b.value === null) return `<text class="ax" x="${cx}" y="${r1(y(0) - 6)}" text-anchor="middle">–</text>`;
      const y0 = y(0), y1 = y(b.value);
      const tip = `${s?.label ?? b.key} · ${g.label}: ${fmtNum(b.value)}${unit} (95% CI ${b.lo === null ? "none" : fmtNum(b.lo)} to ${b.hi === null ? "none" : fmtNum(b.hi)}, n=${b.n})`;
      const whisk = b.lo !== null && b.hi !== null
        ? `<line class="whisker" x1="${cx}" x2="${cx}" y1="${r1(y(b.lo))}" y2="${r1(y(b.hi))}"/><line class="whisker" x1="${r1(x + w / 2 - 4)}" x2="${r1(x + w / 2 + 4)}" y1="${r1(y(b.lo))}" y2="${r1(y(b.lo))}"/><line class="whisker" x1="${r1(x + w / 2 - 4)}" x2="${r1(x + w / 2 + 4)}" y1="${r1(y(b.hi))}" y2="${r1(y(b.hi))}"/>`
        : "";
      const labelY = Math.min(y1, b.hi !== null ? y(b.hi) : y1) - 6;
      return `<g class="mark"><title>${esc(tip)}</title><rect x="${r1(x)}" y="${r1(Math.min(y0, y1))}" width="${r1(w)}" height="${r1(Math.max(1, Math.abs(y1 - y0)))}" rx="3" style="fill:${s?.color ?? "var(--m-other)"}"/>${whisk}<text class="val" x="${cx}" y="${r1(labelY)}" text-anchor="middle">${fmtNum(b.value, 0)}</text></g>`;
    }).join("");
    const ref = g.ref && g.ref.value !== null
      ? `<g class="mark"><title>${esc(`${g.ref.label}: ${fmtNum(g.ref.value)}${unit}`)}</title><line x1="${r1(L + gi * gw + 6)}" x2="${r1(L + (gi + 1) * gw - 6)}" y1="${r1(y(g.ref.value))}" y2="${r1(y(g.ref.value))}" style="stroke:var(--ink);stroke-width:2;stroke-dasharray:6 4"/></g>`
      : "";
    return `${bars}${ref}<text class="ax-group" x="${r1(L + gi * gw + gw / 2)}" y="${B + 28}" text-anchor="middle">${esc(g.label)}</text>`;
  }).join("");
  const hasRef = groups.some((g) => g.ref && g.ref.value !== null);
  const desc = `${title}. Bars are means, whiskers 95% bootstrap intervals over market groups${hasRef ? "; the dashed line is the human value" : ""}.`;
  return `<figure class="chart"><figcaption id="${id}-t">${esc(title)}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="${id}-t ${id}-d" preserveAspectRatio="xMidYMid meet"><desc id="${id}-d">${esc(desc)}</desc>${axis}${body}</svg></figure>${legend(series, hasRef)}`;
}
