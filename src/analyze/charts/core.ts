// Shared pieces of the inline SVG charts: model colours and names, the chart row frame, the data table
// behind "View more", tooltip attributes and small text helpers. Colours are CSS custom properties.
import { labOf } from "../../config.js";
import { esc } from "../format.js";

export const SEQ_BINS = 7;

export const r1 = (v: number): string => (Math.round(v * 10) / 10).toString();

const DISPLAY_NAMES: Readonly<Record<string, string>> = {
  "claude-haiku-5-5": "Claude Haiku 5.5",
  "gpt-6-luna": "GPT-6 Luna",
  "gemini-3-5-flash-lite": "Gemini 3.5 Flash Lite",
  "llama-4-maverick": "Llama 4 Maverick",
  "qwen35-122b-a10b": "Qwen 3.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "claude-sonnet-5": "Claude Sonnet 5",
  "gpt-6-1-terra": "GPT-6.1 Terra",
  "gpt-6-1-sol": "GPT-6.1 Sol",
  "gpt-oss-120b": "GPT-OSS 120B",
  "gemini-3-8-flash": "Gemini 3.8 Flash",
  "gemini-3-1-pro": "Gemini 3.1 Pro",
  "gemma-3-12b": "Gemma 3 12B",
  "meta-llama-3-3-70b-instruct": "Llama 3.3 70B",
  "qwen3-next-80b-a3b-instruct": "Qwen3 Next 80B",
  "grok-4-7": "Grok 4.7",
  "grok-4-6": "Grok 4.6",
  "glm-5-3": "GLM 5.3",
  "glm-5-3-flash": "GLM 5.3 Flash",
  "kimi-k3-1-pro": "Kimi K3.1 Pro",
  "deepseek-v4-1-flash": "DeepSeek V4.1 Flash",
};

/** Human-readable model name for charts and legends. Tables and Markdown keep the raw id. */
export const displayName = (id: string): string => DISPLAY_NAMES[id] ?? id;

const LAB_VARS: Readonly<Record<string, string>> = {
  Anthropic: "--lab-anthropic",
  OpenAI: "--lab-openai",
  Google: "--lab-google",
  Meta: "--lab-meta",
  Alibaba: "--lab-alibaba",
  xAI: "--lab-xai",
  Zhipu: "--lab-zhipu",
  Moonshot: "--lab-moonshot",
  DeepSeek: "--lab-deepseek",
};

/** Fixed colour per model, chosen by its lab. The models list is kept for callers; it no longer sets the colour. */
export function modelColor(model: string, _models: readonly string[] = []): string {
  return `var(${LAB_VARS[labOf(model)] ?? "--lab-other"})`;
}

export function legend(models: readonly string[]): string {
  return `<ul class="legend">${models
    .map((m) => `<li><span class="sw" style="background:${modelColor(m, models)}"></span>${esc(displayName(m))}</li>`)
    .join("")}</ul>`;
}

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

/** Attributes that make a mark focusable and give it the custom tooltip. The tip text is escaped here. */
export const tipAttrs = (tip: string): string => ` data-tip="${esc(tip)}" tabindex="0" role="img" aria-label="${esc(tip)}"`;

/** Rough rendered width of chart text, for label placement. */
export const textWidth = (text: string, px = 12, bold = false): number => text.length * px * (bold ? 0.6 : 0.56);

/** Splits a label into at most maxLines lines of about maxChars characters, breaking at spaces. */
export function wrapLabel(text: string, maxChars = 11, maxLines = 3): string[] {
  const lines = text.split(/\s+/).filter(Boolean).reduce<string[]>((acc, word) => {
    const last = acc[acc.length - 1];
    return last !== undefined && `${last} ${word}`.length <= maxChars ? [...acc.slice(0, -1), `${last} ${word}`] : [...acc, word];
  }, []);
  return lines.length <= maxLines ? lines : [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(" ")];
}

export interface DataTable { head: readonly string[]; rows: readonly (readonly string[])[]; numeric: readonly number[] }

/** The exact plotted values, shown under "View more". Cells are plain text and are escaped here. */
export function dataTableHtml(t: DataTable): string {
  const th = t.head.map((h, i) => `<th${t.numeric.includes(i) ? ' class="n"' : ""} scope="col">${esc(h)}</th>`).join("");
  const rows = t.rows.map((r) => `<tr>${r.map((c, i) => `<td${t.numeric.includes(i) ? ' class="n"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

export interface FrameParts { id: string; title: string; sub?: string; plot: string; data?: DataTable }

/** One chart row: title, sub-caption and "View more" toggle on the left, the plot on the right, the data table below. */
export function chartFrame(p: FrameParts): string {
  const sub = p.sub ? `<p class="chart-sub">${esc(p.sub)}</p>` : "";
  const toggle = p.data
    ? `<input type="checkbox" class="more-toggle" id="${p.id}-more"><label class="more-btn" for="${p.id}-more"><span class="more-open">View more</span><span class="more-close">View less</span> <span aria-hidden="true">→</span></label>`
    : "";
  const data = p.data ? `<div class="chart-data">${dataTableHtml(p.data)}</div>` : "";
  return `<figure class="chart"><figcaption class="chart-side"><span class="chart-title" id="${p.id}-t">${esc(p.title)}</span>${sub}${toggle}</figcaption><div class="chart-plot">${p.plot}</div>${data}</figure>`;
}

export const noData = (id: string, title: string, sub?: string): string =>
  chartFrame({ id, title, sub, plot: `<p class="nodata">No data for this chart.</p>` });

/** An svg with an accessible name (the chart title plus any extra ids) and a description. */
export const svgOpen = (id: string, w: number, h: number, extraLabel = "", cls = "", style = ""): string =>
  `<svg viewBox="0 0 ${w} ${h}"${cls ? ` class="${cls}"` : ""}${style ? ` style="${style}"` : ""} role="group" aria-labelledby="${id}-t${extraLabel ? ` ${extraLabel}` : ""}" aria-describedby="${id}-d" preserveAspectRatio="xMidYMid meet">`;

export const descNote = (id: string, text: string): string => `<p class="scale-note" id="${id}-d">${esc(text)}</p>`;

/** "lo to hi" for a 95% interval, or "none". */
export const ciText = (lo: number | null, hi: number | null, f: (v: number) => string): string =>
  lo === null || hi === null ? "none" : `${f(lo)} to ${f(hi)}`;

export interface Scale { y: (v: number) => number; ticks: number[] }

export function yScale(lo: number, hi: number, top: number, bottom: number): Scale {
  const ticks = niceTicks(lo, hi);
  const a = Math.min(lo, ticks[0] ?? lo);
  const b = Math.max(hi, ticks[ticks.length - 1] ?? hi);
  const span = b - a || 1;
  return { y: (v) => bottom - ((v - a) / span) * (bottom - top), ticks };
}

/** Horizontal gridlines with muted tick labels and a rotated axis title. */
export function yGrid(s: Scale, left: number, right: number, label: string, top: number, bottom: number, fmt: (t: number) => string): string {
  const grid = s.ticks
    .map((t) => `<line class="grid${t === 0 ? " zero" : ""}" x1="${left}" x2="${right}" y1="${r1(s.y(t))}" y2="${r1(s.y(t))}"/><text class="ax" x="${left - 8}" y="${r1(s.y(t) + 4)}" text-anchor="end">${esc(fmt(t))}</text>`)
    .join("");
  return `${grid}<text class="ax-title" transform="translate(14 ${r1((top + bottom) / 2)}) rotate(-90)" text-anchor="middle">${esc(label)}</text>`;
}

/** Pushes labels apart vertically so none sit closer than gap, keeping them within [top, bottom]. */
export function spreadLabels<T extends { y: number }>(items: readonly T[], gap: number, top: number, bottom: number): T[] {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  const ys = sorted.reduce<number[]>((acc, it) => [...acc, Math.max(it.y, (acc[acc.length - 1] ?? -Infinity) + gap)], []);
  const overflow = Math.max(0, (ys[ys.length - 1] ?? bottom) - bottom);
  const shifted = ys.map((y) => Math.max(top, y - overflow));
  return sorted.map((it, i) => ({ ...it, y: shifted[i] ?? it.y }));
}
