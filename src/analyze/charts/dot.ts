// Dot chart (judge rates): one row per dimension, one dot per model, with a legend.
import { esc, fmtNum } from "../format.js";
import { chartFrame, descNote, displayName, legend, modelColor, niceTicks, noData, r1, svgOpen, tipAttrs, type DataTable } from "./core.js";

export interface DotRow { label: string; dots: { model: string; value: number | null; text: string }[] }

const SUB = 10, L = 170, R = 20, T = 10, W = 720;

function dotData(xLabel: string, rows: readonly DotRow[]): DataTable {
  const out = rows.flatMap((r) => r.dots.map((d) => [r.label, displayName(d.model), d.value === null ? "no data" : `${fmtNum(d.value)}%`, d.text]));
  return { head: ["Dimension", "Model", xLabel, "Count"], rows: out, numeric: [2] };
}

export function dotChart(id: string, title: string, xLabel: string, rows: readonly DotRow[], models: readonly string[], sub?: string): string {
  const vals = rows.flatMap((r) => r.dots.map((d) => d.value)).filter((v): v is number => v !== null);
  if (!vals.length) return noData(id, title, sub);
  const rowH = models.length * SUB + 18, bottom = T + rows.length * rowH;
  const H = bottom + 46;
  const max = Math.max(...vals, 1);
  const ticks = niceTicks(0, max);
  const top = Math.max(max, ticks[ticks.length - 1] ?? max);
  const x = (v: number): number => L + (v / top) * (W - L - R);
  const grid = ticks.map((t) => `<line class="grid" x1="${r1(x(t))}" x2="${r1(x(t))}" y1="${T}" y2="${bottom}"/><text class="ax" x="${r1(x(t))}" y="${bottom + 18}" text-anchor="middle">${fmtNum(t, 0)}</text>`).join("");
  const body = rows.map((r, i) => {
    const y0 = T + i * rowH + 9;
    const dots = r.dots.map((d, k) => {
      if (d.value === null) return "";
      const y = y0 + k * SUB;
      return `<line class="stem" x1="${L}" x2="${r1(x(d.value))}" y1="${y}" y2="${y}"/><circle cx="${r1(x(d.value))}" cy="${y}" r="4.5" class="dot" style="fill:${modelColor(d.model, models)}"${tipAttrs(`${displayName(d.model)} · ${r.label}: ${d.text}`)}/>`;
    }).join("");
    return `<text class="ax-name" x="${L - 10}" y="${y0 + (models.length * SUB) / 2}" text-anchor="end">${esc(r.label)}</text>${dots}`;
  }).join("");
  const xt = `<text class="ax-title" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">${esc(xLabel)}</text>`;
  const plot = `${svgOpen(id, W, H, "", "wide")}${grid}${body}${xt}</svg>${legend(models)}${descNote(id, `${title}. One dot per model in each row.`)}`;
  return chartFrame({ id, title, sub, plot, data: dotData(xLabel, rows) });
}
