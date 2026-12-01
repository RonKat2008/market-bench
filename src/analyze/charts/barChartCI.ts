// Model bar charts with 95% whiskers (stages 1 and 2), drawn as small multiples by barPanels.
import { fmtNum, fmtPts } from "../format.js";
import { barPanels, type Panel } from "./bars.js";
import { displayName, modelColor } from "./core.js";

export interface Bar { model: string; value: number | null; lo: number | null; hi: number | null; n: number }
export interface BarGroup { label: string; bars: Bar[] }
export interface BarOptions {
  /** Muted one-line caption under the title. */
  sub?: string;
  /** Values are differences: labels read as signed points ("+2.3 pts") rather than percent. */
  signed?: boolean;
}

export function barChartCI(id: string, title: string, yLabel: string, groups: readonly BarGroup[], models: readonly string[], opts: BarOptions = {}): string {
  const panels: Panel[] = groups.map((g) => ({
    label: g.label,
    bars: g.bars.map((b) => ({ key: b.model, name: displayName(b.model), color: modelColor(b.model, models), value: b.value, lo: b.lo, hi: b.hi, n: b.n })),
  }));
  return barPanels({
    id, title, sub: opts.sub, valueHead: yLabel, panels,
    desc: "Bars are means, whiskers 95% bootstrap intervals.",
    fmtValue: opts.signed ? (v) => fmtPts(v) : (v) => `${fmtNum(v)}%`,
    fmtCI: (v) => fmtNum(v),
  });
}
