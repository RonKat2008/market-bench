// Representative non-compact bar charts, rendered before compact mode existed and kept as a byte-identity fixture.
import { barChartCI, type BarGroup } from "../../src/analyze/charts.js";
import { barPanels, type BarSpec, type Panel } from "../../src/analyze/charts/bars.js";

const MODELS = ["claude-haiku-5-5", "gpt-6-luna", "gemini-3-5-flash-lite", "llama-4-maverick", "qwen35-122b-a10b"] as const;
const VALUES = [42.5, 18.25, 63.1, 7.8, 30.4] as const;
const NEG = [-6.2, 3.4, -12.8, 0.4, 9.9] as const;

const group = (label: string, vals: readonly number[]): BarGroup => ({
  label,
  bars: MODELS.map((m, i) => ({ model: m, value: vals[i] ?? 0, lo: (vals[i] ?? 0) - 4.5, hi: (vals[i] ?? 0) + 5.25, n: 40 + i })),
});

const panelSpec = (panels: readonly Panel[]): BarSpec => ({
  id: "ref", title: "Surplus vs reference", sub: "Points above the reference", valueHead: "Surplus", desc: "Bars are means.",
  panels, fmtValue: (v) => `${v.toFixed(1)}%`, fmtCI: (v) => v.toFixed(1), refLegend: "Human baseline",
});

const refPanels: Panel[] = ["Seller", "Buyer"].map((label, k) => ({
  label,
  bars: MODELS.map((m, i) => ({ key: m, name: m, color: `var(--lab-${i})`, value: i === 3 && k === 1 ? null : (NEG[i] ?? 0) * (k + 1), lo: (NEG[i] ?? 0) - 3, hi: (NEG[i] ?? 0) + 3, n: 20 })),
  ref: { value: 4.2 * (k + 1), label: "Human" },
}));

/** Name → rendered HTML for each case. */
export function nonCompactCases(extra: Partial<BarSpec> = {}): Record<string, string> {
  return {
    single: barChartCI("one", "One group", "% of seats", [group("Only", VALUES)], MODELS),
    two: barChartCI("two", "Two groups", "% of seats", [group("A", VALUES), group("B", NEG)], MODELS),
    signed: barChartCI("d", "Diffs", "pts", [group("A", NEG)], MODELS, { signed: true }),
    six: barChartCI("six", "Six groups", "%", ["a", "b", "c", "d", "e", "f"].map((l) => group(l, VALUES)), MODELS),
    refs: barPanels({ ...panelSpec(refPanels), ...extra }),
    refSingle: barPanels({ ...panelSpec(refPanels.slice(0, 1)), ...extra }),
  };
}
