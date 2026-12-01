// Bar charts as small multiples: one panel per group, one bar per series, direct value and name labels,
// thin whiskers for 95% intervals and an optional dashed reference line per panel. All panels share one y-scale.
import { esc } from "../format.js";
import { labLogo, labLogoDark } from "./logos.js";
import { chartFrame, ciText, descNote, noData, r1, svgOpen, textWidth, tipAttrs, wrapLabel, type DataTable } from "./core.js";

export interface PanelBar { key: string; name: string; color: string; value: number | null; lo: number | null; hi: number | null; n: number }
export interface Panel { label: string; bars: readonly PanelBar[]; ref?: { value: number | null; label: string } }
export interface BarSpec {
  id: string; title: string; sub?: string; valueHead: string; desc: string;
  panels: readonly Panel[];
  fmtValue: (v: number) => string;
  fmtCI: (v: number) => string;
  refLegend?: string;
  /** Narrow bars at their natural pixel width inside a horizontal scroller, for long lineups (about 20 bars).
   *  Panels stack vertically. Leaving it unset renders exactly as before. */
  compact?: boolean;
}

const PAD = 10, T = 56, CAP = 4, R = 4;

/** Sizes that differ between the standard and the compact layout. */
interface Dims {
  bw: number; gap: number; line: number; logo: number; logoPad: number;
  nameChars: number; valPx: number; negRoom: number; compact: boolean;
}
const STANDARD: Dims = { bw: 64, gap: 8, line: 14, logo: 18, logoPad: 8, nameChars: 11, valPx: 13, negRoom: 48, compact: false };
const COMPACT: Dims = { bw: 44, gap: 8, line: 13, logo: 14, logoPad: 6, nameChars: 9, valPx: 12, negRoom: 62, compact: true };
/** Minimum vertical distance between neighbouring value labels that overlap horizontally (compact only). */
const LABEL_STEP = 14;
const dimsOf = (s: BarSpec): Dims => (s.compact ? COMPACT : STANDARD);
/** Natural pixel width of a panel of n bars. */
const panelWidth = (n: number, d: Dims): number => Math.max(200, PAD * 2 + n * d.bw + (n - 1) * d.gap);
/** Plot height: shorter when many panels stack, so a long run of small multiples stays scannable. */
const plotHeight = (panels: number): number => (panels > 4 ? 130 : 190);

interface Geo { y: (v: number) => number; base: number; namesTop: number; h: number }
interface Box { x0: number; x1: number; y0: number; y1: number }

function geometry(panels: readonly Panel[], d: Dims): Geo {
  const PH = plotHeight(panels.length);
  const vals = panels.flatMap((p) => [...p.bars.flatMap((b) => (b.value === null ? [] : [b.value, b.lo, b.hi])), p.ref?.value ?? null])
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const span = hi - lo || 1;
  const y = (v: number): number => T + ((hi - v) / span) * PH;
  const namesTop = T + PH + (lo < 0 ? d.negRoom : 0) + 18;
  return { y, base: y(0), namesTop, h: namesTop + d.line * 3 };
}

/** Bar outline with the two corners away from the baseline rounded. */
function barPath(x: number, w: number, base: number, top: number): string {
  const h = Math.abs(base - top);
  if (h < 1) return `M${r1(x)} ${r1(base - 0.5)}h${r1(w)}v1h${r1(-w)}z`;
  const r = Math.min(R, w / 2, h), up = top < base, d = up ? 1 : -1;
  return `M${r1(x)} ${r1(base)}V${r1(top + d * r)}Q${r1(x)} ${r1(top)} ${r1(x + r)} ${r1(top)}H${r1(x + w - r)}Q${r1(x + w)} ${r1(top)} ${r1(x + w)} ${r1(top + d * r)}V${r1(base)}z`;
}

function whisker(cx: number, y0: number, y1: number): string {
  return `<path class="whisker" d="M${r1(cx)} ${r1(y0)}V${r1(y1)}M${r1(cx - CAP)} ${r1(y0)}h${CAP * 2}M${r1(cx - CAP)} ${r1(y1)}h${CAP * 2}"/>`;
}

interface Drawn { svg: string; boxes: Box[] }

interface Mark { svg: string; box: Box | null }

/** The lab mark: white inside the bar near the baseline when the bar and its whisker leave room, otherwise in the
 *  lab colour beyond the value label. */
function logoMark(b: PanelBar, cx: number, base: number, top: number, whiskNear: number, labelY: number, dm: Dims): Mark {
  const d = labLogo(b.key);
  if (!d) return { svg: "", box: null };
  const LOGO = dm.logo, LOGO_PAD = dm.logoPad;
  const up = top <= base, room = LOGO + LOGO_PAD * 2;
  const inside = Math.abs(base - top) >= room && Math.abs(base - whiskNear) >= room - 4;
  const y = inside ? (up ? base - LOGO_PAD - LOGO : base + LOGO_PAD) : up ? labelY - 15 - LOGO : labelY + 7;
  const cls = inside ? (labLogoDark(b.key) ? " logo-in logo-dark" : " logo-in") : "";
  const svg = `<path class="logo${cls}" transform="translate(${r1(cx - LOGO / 2)} ${r1(y)}) scale(${LOGO / 24})" d="${d}"${inside ? "" : ` style="fill:${b.color}"`}/>`;
  return { svg, box: inside ? null : { x0: cx - LOGO / 2, x1: cx + LOGO / 2, y0: y, y1: y + LOGO } };
}

/** Per-panel layout: sizes plus the baseline y of each bar's value label. */
interface Layout { d: Dims; labelYs: readonly number[] }

/** Value label position just beyond the bar end or whisker, above for gains and below for losses. */
function naturalLabelY(b: PanelBar, g: Geo): number {
  const v = b.value ?? 0, top = g.y(v), hasCI = b.lo !== null && b.hi !== null;
  return v >= 0 ? Math.min(top, hasCI ? g.y(b.hi as number) : top) - 8 : Math.max(top, hasCI ? g.y(b.lo as number) : top) + 16;
}

interface Placed { y: number; up: boolean; w: number }

/** Compact bars are narrower than their labels, so a label that would sit beside its left neighbour's label moves
 *  one step further from its own bar. Moving away from the bar never collides with that bar or its whisker. */
function nudge(prev: Placed | undefined, cur: Placed, pitch: number): number {
  if (!prev || prev.up !== cur.up || prev.w / 2 + cur.w / 2 + 4 <= pitch) return cur.y;
  if (Math.abs(cur.y - prev.y) >= LABEL_STEP) return cur.y;
  return cur.up ? Math.min(cur.y, prev.y - LABEL_STEP) : Math.max(cur.y, prev.y + LABEL_STEP);
}

function panelLayout(p: Panel, g: Geo, s: BarSpec): Layout {
  const d = dimsOf(s);
  const natural = p.bars.map((b) => naturalLabelY(b, g));
  if (!d.compact) return { d, labelYs: natural };
  const placed = p.bars.reduce<(Placed | undefined)[]>((acc, b, i) => {
    if (b.value === null) return [...acc, undefined];
    const cur: Placed = { y: natural[i] ?? 0, up: b.value >= 0, w: textWidth(s.fmtValue(b.value), d.valPx, true) };
    return [...acc, { ...cur, y: nudge(acc[i - 1], cur, d.bw + d.gap) }];
  }, []);
  return { d, labelYs: placed.map((q, i) => q?.y ?? natural[i] ?? 0) };
}

function drawBar(b: PanelBar, i: number, p: Panel, g: Geo, s: BarSpec, lay: Layout): Drawn {
  const { bw: BW, gap: GAP, line: LINE } = lay.d, c = lay.d.compact;
  const x = PAD + i * (BW + GAP), cx = x + BW / 2;
  const names = (c ? wrapLabel(b.name, lay.d.nameChars) : wrapLabel(b.name)).map((l, k) => `<tspan x="${r1(cx)}" y="${r1(g.namesTop + k * LINE)}">${esc(l)}</tspan>`).join("");
  const nameSvg = `<text class="bname${c ? " bname-c" : ""}" text-anchor="middle">${names}</text>`;
  const where = p.label ? ` · ${p.label}` : "";
  const hit = (tip: string): string => `<rect class="hit" x="${r1(x - GAP / 2)}" y="0" width="${BW + GAP}" height="${r1(g.h)}"${tipAttrs(tip)}/>`;
  if (b.value === null) {
    return { svg: `<g class="col"><text class="ax" x="${r1(cx)}" y="${r1(g.base - 6)}" text-anchor="middle">n/a</text>${nameSvg}${hit(`${b.name}${where}: no data`)}</g>`, boxes: [] };
  }
  const top = g.y(b.value), hasCI = b.lo !== null && b.hi !== null;
  const whisk = hasCI ? whisker(cx, g.y(b.lo as number), g.y(b.hi as number)) : "";
  const up = b.value >= 0;
  const labelY = lay.labelYs[i] ?? naturalLabelY(b, g);
  const text = s.fmtValue(b.value);
  const tip = `${b.name}${where}: ${text} (95% CI ${ciText(b.lo, b.hi, s.fmtCI)}, n=${b.n})`;
  const tw = textWidth(text, lay.d.valPx, true);
  const logo = logoMark(b, cx, g.base, top, hasCI ? g.y((up ? b.lo : b.hi) as number) : top, labelY, lay.d);
  const boxes: Box[] = [
    { x0: cx - tw / 2 - 3, x1: cx + tw / 2 + 3, y0: labelY - lay.d.valPx, y1: labelY + 4 },
    { x0: x, x1: x + BW, y0: Math.min(top, g.base), y1: Math.max(top, g.base) },
    ...(hasCI ? [{ x0: cx - CAP, x1: cx + CAP, y0: g.y(b.hi as number), y1: g.y(b.lo as number) }] : []),
    ...(logo.box ? [logo.box] : []),
  ];
  const svg = `<g class="col"><path class="bar" d="${barPath(x, BW, g.base, top)}" style="fill:${b.color}"/>${logo.svg}${whisk}<text class="val${c ? " val-c" : ""}" x="${r1(cx)}" y="${r1(labelY)}" text-anchor="middle">${esc(text)}</text>${nameSvg}${hit(tip)}</g>`;
  return { svg, boxes };
}

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** Dashed reference line across the panel. Its annotation sits at the right end, just above or below the line,
 *  or is nudged past the nearest value label when both of those collide. */
function refLine(p: Panel, w: number, g: Geo, s: BarSpec, boxes: readonly Box[]): string {
  if (!p.ref || p.ref.value === null) return "";
  const yr = g.y(p.ref.value), text = `${p.ref.label} ${s.fmtValue(p.ref.value)}`;
  const tw = textWidth(text, 12) + 4, x1 = w - 2;
  const cost = (ty: number): number => boxes.reduce((sum, b) => sum + overlap({ x0: x1 - tw, x1, y0: ty - 12, y1: ty + 4 }, b), 0);
  const candidates = [yr - 6, yr + 15, ...boxes.flatMap((b) => [b.y0 - 5, b.y1 + 13])]
    .filter((ty) => ty >= 12 && ty <= g.namesTop - 14)
    .sort((a, b) => cost(a) - cost(b) || Math.abs(a - yr) - Math.abs(b - yr));
  const ty = candidates[0] ?? yr - 6;
  return `<g class="ref"><line x1="2" x2="${r1(x1)}" y1="${r1(yr)}" y2="${r1(yr)}"/><text class="ref-label" x="${r1(x1)}" y="${r1(ty)}" text-anchor="end"${tipAttrs(text)}>${esc(text)}</text></g>`;
}

function panelSvg(p: Panel, i: number, g: Geo, s: BarSpec): string {
  const lay = panelLayout(p, g, s), c = lay.d.compact;
  const w = panelWidth(Math.max(1, p.bars.length), lay.d);
  const drawn = p.bars.map((b, k) => drawBar(b, k, p, g, s, lay));
  const head = p.label ? `<div class="bar-panel-h" id="${s.id}-p${i}">${esc(p.label)}</div>` : "";
  const open = svgOpen(s.id, w, g.h, p.label ? `${s.id}-p${i}` : "", c ? "bars bars-c" : "bars", c ? `width:${w}px;max-width:none` : `max-width:${w}px`);
  const svg = `${open}<line class="baseline" x1="2" x2="${w - 2}" y1="${r1(g.base)}" y2="${r1(g.base)}"/>${drawn.map((d) => d.svg).join("")}${refLine(p, w, g, s, drawn.flatMap((d) => d.boxes))}</svg>`;
  return `<div class="bar-panel">${head}${c ? `<div class="bar-scroll">${svg}</div>` : svg}</div>`;
}

/** Bars sorted high to low when there is one panel; fixed order across several so panels compare. */
export function orderPanels(panels: readonly Panel[]): Panel[] {
  if (panels.length !== 1) return [...panels];
  return panels.map((p) => ({ ...p, bars: [...p.bars].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity)) }));
}

function barData(s: BarSpec, panels: readonly Panel[]): DataTable {
  const multi = panels.length > 1 || panels.some((p) => p.label);
  const pre = (p: Panel): string[] => (multi ? [p.label] : []);
  const rows = panels.flatMap((p) => [
    ...p.bars.map((b) => [...pre(p), b.name, b.value === null ? "no data" : s.fmtValue(b.value), ciText(b.lo, b.hi, s.fmtCI), String(b.n)]),
    ...(p.ref && p.ref.value !== null ? [[...pre(p), `${p.ref.label} (reference line)`, s.fmtValue(p.ref.value), "", ""]] : []),
  ]);
  const off = multi ? 1 : 0;
  return { head: [...(multi ? ["Group"] : []), "Series", s.valueHead, "95% interval", "n"], rows, numeric: [off + 1, off + 2, off + 3] };
}

export function barPanels(s: BarSpec): string {
  if (!s.panels.some((p) => p.bars.some((b) => b.value !== null))) return noData(s.id, s.title, s.sub);
  const panels = orderPanels(s.panels);
  const d = dimsOf(s);
  const g = geometry(panels, d);
  const hasRef = panels.some((p) => p.ref && p.ref.value !== null);
  const legend = hasRef && s.refLegend ? `<ul class="legend"><li><span class="sw sw-ref"></span>${esc(s.refLegend)}</li></ul>` : "";
  const widest = Math.max(...panels.map((p) => PAD * 2 + p.bars.length * d.bw + (p.bars.length - 1) * d.gap));
  const plot = `<div class="bar-panels${panels.length === 1 ? " single" : ""}${d.compact ? " compact" : ""}" style="--pw:${Math.min(300, Math.max(200, widest))}px">${panels.map((p, i) => panelSvg(p, i, g, s)).join("")}</div>${legend}${descNote(s.id, s.desc)}`;
  return chartFrame({ id: s.id, title: s.title, sub: s.sub, plot, data: barData(s, panels) });
}
