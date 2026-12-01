// Grouped bars with 95% whiskers and an optional dashed reference line per group (the human value).
// Drawn by the shared barPanels of src/analyze/charts, so it follows the report's dark tokens and row layout.
import { barPanels, type Panel } from "../../analyze/charts";
import { fmtNum } from "../../analyze/format";

export interface Series { key: string; label: string; color: string }
export interface GBar { key: string; value: number | null; lo: number | null; hi: number | null; n: number }
export interface GGroup { label: string; bars: GBar[]; ref?: { value: number | null; label: string } }

/** Source colours: a light neutral for the humans, then blue and amber for the two agent sources. */
export const SOURCE_SERIES: readonly Series[] = [
  { key: "human", label: "Humans", color: "var(--src-human)" },
  { key: "pair", label: "Agents one-on-one", color: "var(--src-pair)" },
  { key: "market", label: "Agents in market", color: "var(--src-market)" },
];

export function groupedBars(id: string, title: string, yLabel: string, groups: readonly GGroup[], series: readonly Series[], unit = "%", sub?: string): string {
  const byKey = new Map(series.map((s) => [s.key, s]));
  const panels: Panel[] = groups.map((g) => ({
    label: g.label,
    ref: g.ref,
    bars: g.bars.map((b) => ({ key: b.key, name: byKey.get(b.key)?.label ?? b.key, color: byKey.get(b.key)?.color ?? "var(--lab-other)", value: b.value, lo: b.lo, hi: b.hi, n: b.n })),
  }));
  const hasRef = groups.some((g) => g.ref && g.ref.value !== null);
  return barPanels({
    id, title, sub, valueHead: yLabel, panels,
    desc: `Bars are means, whiskers 95% bootstrap intervals over market groups${hasRef ? "; the dashed line is the human value" : ""}.`,
    fmtValue: (v) => `${fmtNum(v)}${unit}`,
    fmtCI: (v) => fmtNum(v),
    refLegend: "Humans (reference line)",
  });
}
