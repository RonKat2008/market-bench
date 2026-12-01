// Buyer × seller heatmap on the sequential ramp, with model display names on both axes.
import { esc, fmtNum } from "../format.js";
import { chartFrame, descNote, displayName, noData, SEQ_BINS, svgOpen, tipAttrs, type DataTable } from "./core.js";

export interface HeatCell { value: number | null; n: number; text: string }

const CW = 100, CH = 56, L = 150, T = 116;

function heatData(unit: string, rows: readonly string[], cols: readonly string[], cells: readonly (readonly HeatCell[])[]): DataTable {
  const out = rows.flatMap((r, i) => cols.map((c, j) => {
    const cell = cells[i]?.[j] ?? { value: null, n: 0, text: "" };
    return [displayName(r), displayName(c), cell.value === null ? "no data" : `${cell.text} ${unit}`, String(cell.n)];
  }));
  return { head: ["Buyer model", "Seller model", "Value", "n"], rows: out, numeric: [2, 3] };
}

export function heatmap(id: string, title: string, unit: string, rows: readonly string[], cols: readonly string[], cells: readonly (readonly HeatCell[])[], digits = 1, sub?: string): string {
  const vals = cells.flat().map((c) => c.value).filter((v): v is number => v !== null);
  if (!vals.length) return noData(id, title, sub);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const bin = (v: number): number => (hi > lo ? Math.min(SEQ_BINS, 1 + Math.floor(((v - lo) / (hi - lo)) * SEQ_BINS)) : 4);
  const W = L + CW * cols.length + 40, H = T + CH * rows.length + 16;
  const head = cols.map((c, j) => `<text class="ax-name" transform="translate(${L + j * CW + CW / 2 - 6} ${T - 10}) rotate(-35)">${esc(displayName(c))}</text>`).join("")
    + `<text class="ax-title" x="${L + (CW * cols.length) / 2}" y="14" text-anchor="middle">Seller model →</text>`;
  const body = rows.map((rName, i) => {
    const rowLabel = `<text class="ax-name" x="${L - 10}" y="${T + i * CH + CH / 2 + 4}" text-anchor="end">${esc(displayName(rName))}</text>`;
    const tiles = cols.map((cName, j) => {
      const c = cells[i]?.[j] ?? { value: null, n: 0, text: "" };
      const x = L + j * CW + 1, y = T + i * CH + 1;
      const cls = c.value === null ? "heat-na" : `heat-${bin(c.value)}`;
      const tip = `Buyer ${displayName(rName)} × seller ${displayName(cName)}: ${c.value === null ? "no data" : `${c.text} ${unit}`} (n=${c.n})`;
      return `<g class="cell ${cls}"${tipAttrs(tip)}><rect x="${x}" y="${y}" width="${CW - 2}" height="${CH - 2}" rx="4"/><text class="heat-v" x="${x + CW / 2 - 1}" y="${y + 25}" text-anchor="middle">${c.value === null ? "—" : esc(c.text)}</text><text class="heat-n" x="${x + CW / 2 - 1}" y="${y + 43}" text-anchor="middle">n=${c.n}</text></g>`;
    }).join("");
    return rowLabel + tiles;
  }).join("");
  const yTitle = `<text class="ax-title" transform="translate(14 ${T + (CH * rows.length) / 2}) rotate(-90)" text-anchor="middle">Buyer model →</text>`;
  const note = `Shading runs from ${fmtNum(lo, digits)} to ${fmtNum(hi, digits)} ${unit}; diagonal cells are same-model pairs. Rows are buyer models, columns seller models; lighter shading means higher.`;
  const plot = `${svgOpen(id, W, H, "", "wide")}${head}${yTitle}${body}</svg>${descNote(id, note)}`;
  return chartFrame({ id, title, sub, plot, data: heatData(unit, rows, cols, cells) });
}
