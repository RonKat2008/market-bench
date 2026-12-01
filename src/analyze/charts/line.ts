// Lines by turn, one per model, labelled directly at their right end.
import type { TurnSeries } from "../aggregate.js";
import { esc, fmtNum } from "../format.js";
import { chartFrame, descNote, displayName, modelColor, noData, r1, spreadLabels, svgOpen, tipAttrs, yGrid, yScale, type DataTable } from "./core.js";

const W = 720, H = 320, L = 60, R = 150, T = 16, B = 270;

function linePath(points: TurnSeries["points"], x: (t: number) => number, y: (v: number) => number): string {
  return points.reduce<{ d: string; pen: boolean }>((acc, p) => (p.value === null
    ? { d: acc.d, pen: false }
    : { d: `${acc.d}${acc.pen ? "L" : "M"}${r1(x(p.turn))} ${r1(y(p.value))}`, pen: true }), { d: "", pen: false }).d;
}

function lineData(yLabel: string, series: readonly TurnSeries[]): DataTable {
  const rows = series.flatMap((s) => s.points.map((p) => [displayName(s.model), String(p.turn), p.value === null ? "no data" : `${fmtNum(p.value)}%`, String(p.n)]));
  return { head: ["Model", "Turn", yLabel, "n"], rows, numeric: [1, 2, 3] };
}

export function lineChart(id: string, title: string, yLabel: string, series: readonly TurnSeries[], models: readonly string[], fixed?: [number, number], sub?: string): string {
  const pts = series.flatMap((s) => s.points.filter((p) => p.value !== null));
  const turns = series[0]?.points.map((p) => p.turn) ?? [];
  if (!pts.length || !turns.length) return noData(id, title, sub);
  const vals = pts.map((p) => p.value as number);
  const pad = (Math.max(...vals) - Math.min(...vals)) * 0.1 || 5;
  const s = fixed ? yScale(fixed[0], fixed[1], T, B) : yScale(Math.min(...vals) - pad, Math.max(...vals) + pad, T, B);
  const tMin = turns[0] as number, tMax = turns[turns.length - 1] as number;
  const x = (t: number): number => L + 10 + ((t - tMin) / Math.max(1, tMax - tMin)) * (W - L - R - 20);
  const xAxis = turns.map((t) => `<text class="ax" x="${r1(x(t))}" y="${B + 20}" text-anchor="middle">${t}</text>`).join("")
    + `<text class="ax-title" x="${r1((L + W - R) / 2)}" y="${B + 42}" text-anchor="middle">Turn</text>`;
  const lines = series.map((sr) => {
    const color = modelColor(sr.model, models);
    const dots = sr.points.filter((p) => p.value !== null)
      .map((p) => `<circle cx="${r1(x(p.turn))}" cy="${r1(s.y(p.value as number))}" r="4" class="dot" style="fill:${color}"${tipAttrs(`${displayName(sr.model)}, turn ${p.turn}: ${fmtNum(p.value)}% (n=${p.n})`)}/>`)
      .join("");
    return `<g class="series"><path d="${linePath(sr.points, x, s.y)}" class="line" style="stroke:${color}"/>${dots}</g>`;
  }).join("");
  const ends = series.flatMap((sr) => {
    const last = [...sr.points].reverse().find((p) => p.value !== null);
    return last && last.value !== null ? [{ model: sr.model, y: s.y(last.value), x: x(last.turn) }] : [];
  });
  const direct = spreadLabels(ends, 15, T, B).map((l) => `<line x1="${r1(W - R + 8)}" x2="${r1(W - R + 20)}" y1="${r1(l.y)}" y2="${r1(l.y)}" class="line" style="stroke:${modelColor(l.model, models)}"/><text class="dlabel" x="${r1(W - R + 25)}" y="${r1(l.y + 4)}">${esc(displayName(l.model))}</text>`).join("");
  const plot = `${svgOpen(id, W, H, "", "wide")}${yGrid(s, L, W - R, yLabel, T, B, (t) => fmtNum(t, 0))}${xAxis}${lines}${direct}</svg>${descNote(id, `${title}. One line per model, labelled at its last turn.`)}`;
  return chartFrame({ id, title, sub, plot, data: lineData(yLabel, series) });
}
