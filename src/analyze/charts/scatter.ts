// Scatter of one dot per model, coloured by lab and labelled by name, with optional dashed reference lines.
import { esc, fmtNum } from "../format.js";
import { chartFrame, descNote, displayName, modelColor, niceTicks, noData, r1, svgOpen, textWidth, tipAttrs, type DataTable } from "./core.js";

export interface ScatterPoint { model: string; x: number | null; y: number | null; tip: string; n?: number }
export interface ScatterRef { value: number | null; label: string }
export interface ScatterRefs { x?: ScatterRef; y?: ScatterRef }
/** dense: for many points. Labels pushed away from their dot get a thin leader line back to it, and the reference
 *  lines carry no text on the plot (their values go in the note under it and in the data table). Off by default. */
export interface ScatterOptions { dense?: boolean }

const W = 720, H = 420, L = 70, R = 24, T = 24, B = 350, DOT = 7;

interface Axis { f: (v: number) => number; ticks: number[] }

function axis(vals: readonly number[], a: number, b: number, flip: boolean, padShare = 0.12): Axis {
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * padShare || Math.max(1, Math.abs(hi) * 0.1);
  // Shares and rates never go below zero, so the padded domain stops at zero when the data does.
  const from = lo >= 0 ? Math.max(0, lo - pad) : lo - pad;
  const ticks = niceTicks(from, hi + pad).filter((v) => lo < 0 || v >= 0);
  const d0 = Math.min(from, ticks[0] ?? from), d1 = Math.max(hi + pad, ticks[ticks.length - 1] ?? hi);
  const t = (v: number): number => (v - d0) / (d1 - d0 || 1);
  return { f: (v) => (flip ? b - t(v) * (b - a) : a + t(v) * (b - a)), ticks: ticks.filter((v) => v >= d0 - 1e-9 && v <= d1 + 1e-9) };
}

interface Label { model: string; x: number; y: number; anchor: "start" | "end"; tx: number }

function placeLabels(pts: readonly { model: string; px: number; py: number }[]): Label[] {
  const base = pts.map((p) => {
    const w = textWidth(displayName(p.model), 13, true);
    const right = p.px + DOT + 6 + w <= W - R;
    return { model: p.model, x: p.px, y: p.py + 4, anchor: right ? "start" as const : "end" as const, tx: right ? p.px + DOT + 6 : p.px - DOT - 6 };
  });
  // Labels whose horizontal extents meet are spread apart vertically; others keep their place.
  const ext = (l: Label): [number, number] => { const w = textWidth(displayName(l.model), 13, true); return l.anchor === "start" ? [l.tx, l.tx + w] : [l.tx - w, l.tx]; };
  const meets = (a: Label, b: Label): boolean => { const [a0, a1] = ext(a), [b0, b1] = ext(b); return a0 < b1 && b0 < a1; };
  // Top to bottom: a label that would sit on an already placed one (extents meet, less than GAP apart) moves below it.
  const GAP = 16;
  const placed = [...base].sort((a, b) => a.y - b.y).reduce<Label[]>((acc, l) => {
    const clash = (y: number): Label | undefined => acc.find((m) => meets(m, l) && Math.abs(m.y - y) < GAP);
    let y = l.y;
    // Always moves down, so float rounding at exactly GAP apart cannot loop forever.
    for (let hit = clash(y); hit; hit = clash(y)) y = Math.max(y + 1e-6, hit.y + GAP);
    return [...acc, { ...l, y }];
  }, []);
  return placed;
}

/** Vertical reference line; its label sits right of the line, or left when it would run off the plot. */
function vRef(x: number, label: string): string {
  const fits = x + 6 + textWidth(label, 12) <= W - R;
  return `<g class="ref"><line x1="${r1(x)}" x2="${r1(x)}" y1="${T}" y2="${B}"/><text class="ref-label" x="${r1(fits ? x + 6 : x - 6)}" y="${T + 10}" text-anchor="${fits ? "start" : "end"}"${tipAttrs(label)}>${esc(label)}</text></g>`;
}

function refLines(refs: ScatterRefs, fx: Axis, fy: Axis, dense: boolean): string {
  if (dense) {
    const vx = refs.x && refs.x.value !== null ? `<g class="ref"><line x1="${r1(fx.f(refs.x.value))}" x2="${r1(fx.f(refs.x.value))}" y1="${T}" y2="${B}"/></g>` : "";
    const hy = refs.y && refs.y.value !== null ? `<g class="ref"><line x1="${L}" x2="${W - R}" y1="${r1(fy.f(refs.y.value))}" y2="${r1(fy.f(refs.y.value))}"/></g>` : "";
    return vx + hy;
  }
  const vx = refs.x && refs.x.value !== null ? vRef(fx.f(refs.x.value), refs.x.label) : "";
  const hy = refs.y && refs.y.value !== null ? `<g class="ref"><line x1="${L}" x2="${W - R}" y1="${r1(fy.f(refs.y.value))}" y2="${r1(fy.f(refs.y.value))}"/><text class="ref-label" x="${W - R}" y="${r1(fy.f(refs.y.value) - 6)}" text-anchor="end"${tipAttrs(refs.y.label)}>${esc(refs.y.label)}</text></g>` : "";
  return vx + hy;
}

function scatterData(xLabel: string, yLabel: string, points: readonly ScatterPoint[], refs: ScatterRefs): DataTable {
  const rows = points.map((p) => [displayName(p.model), p.x === null ? "no data" : fmtNum(p.x), p.y === null ? "no data" : fmtNum(p.y), p.n === undefined ? "" : String(p.n)]);
  const ref = (r: ScatterRef | undefined, axisName: string): string[][] => (r && r.value !== null ? [[`Reference (${axisName}): ${r.label}`, axisName === "x" ? fmtNum(r.value) : "", axisName === "y" ? fmtNum(r.value) : "", ""]] : []);
  return { head: ["Model", xLabel, yLabel, "n"], rows: [...rows, ...ref(refs.x, "x"), ...ref(refs.y, "y")], numeric: [1, 2, 3] };
}

/** A thin line from a dot to its label when placement moved the label more than a few pixels off the dot's row. */
function leader(l: Label, py: number, color: string): string {
  if (Math.abs(l.y - 4 - py) < 6) return "";
  const x1 = l.anchor === "start" ? l.tx - 3 : l.tx + 3;
  return `<line x1="${r1(l.x)}" y1="${r1(py)}" x2="${r1(x1)}" y2="${r1(l.y - 4)}" style="stroke:${color};stroke-width:1;opacity:.7" aria-hidden="true"/>`;
}

const refNote = (refs: ScatterRefs): string => [
  refs.x && refs.x.value !== null ? `vertical dashed line: ${refs.x.label}` : null,
  refs.y && refs.y.value !== null ? `horizontal dashed line: ${refs.y.label}` : null,
].filter((t): t is string => t !== null).join("; ");

export function scatterChart(id: string, title: string, sub: string, xLabel: string, yLabel: string, points: readonly ScatterPoint[], refs: ScatterRefs = {}, opts: ScatterOptions = {}): string {
  const dense = opts.dense === true;
  const shown = points.filter((p): p is ScatterPoint & { x: number; y: number } => p.x !== null && p.y !== null && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!shown.length) return noData(id, title, sub);
  const fx = axis([...shown.map((p) => p.x), ...(refs.x?.value != null ? [refs.x.value] : [])], L, W - R, false, 0.3);
  const fy = axis([...shown.map((p) => p.y), ...(refs.y?.value != null ? [refs.y.value] : [])], T, B, true);
  const grid = fy.ticks.map((t) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${r1(fy.f(t))}" y2="${r1(fy.f(t))}"/><text class="ax" x="${L - 8}" y="${r1(fy.f(t) + 4)}" text-anchor="end">${fmtNum(t, 0)}</text>`).join("")
    + fx.ticks.map((t) => `<text class="ax" x="${r1(fx.f(t))}" y="${B + 20}" text-anchor="middle">${fmtNum(t, 0)}</text>`).join("");
  const titles = `<text class="ax-title" x="${r1((L + W - R) / 2)}" y="${B + 46}" text-anchor="middle">${esc(xLabel)}</text><text class="ax-title" transform="translate(16 ${r1((T + B) / 2)}) rotate(-90)" text-anchor="middle">${esc(yLabel)}</text>`;
  const px = shown.map((p) => ({ model: p.model, px: fx.f(p.x), py: fy.f(p.y), tip: p.tip }));
  const dots = px.map((p) => `<circle class="sdot" cx="${r1(p.px)}" cy="${r1(p.py)}" r="${DOT}" style="fill:${modelColor(p.model)}"${tipAttrs(p.tip)}/>`).join("");
  const placed = placeLabels(px);
  const pyOf = new Map(px.map((p) => [p.model, p.py]));
  const leaders = dense ? placed.map((l) => leader(l, pyOf.get(l.model) ?? l.y, modelColor(l.model))).join("") : "";
  const labels = placed.map((l) => `<text class="slabel" x="${r1(l.tx)}" y="${r1(l.y)}" text-anchor="${l.anchor}">${esc(displayName(l.model))}</text>`).join("");
  const note = dense
    ? `${title}. One dot per model; a thin line joins a label that had to move to its dot.${refNote(refs) ? ` Reference lines: ${refNote(refs)}.` : ""}`
    : `${title}. One dot per model; dashed lines are reference values.`;
  const plot = `${svgOpen(id, W, H, "", "wide")}${grid}<line class="baseline" x1="${L}" x2="${W - R}" y1="${B}" y2="${B}"/>${refLines(refs, fx, fy, dense)}${leaders}${dots}${labels}${titles}</svg>${descNote(id, note)}`;
  return chartFrame({ id, title, sub, plot, data: scatterData(xLabel, yLabel, points, refs) });
}
