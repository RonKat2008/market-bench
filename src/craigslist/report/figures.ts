// Chart data for the Part 3 report, built from the analysis. Values are in percent.
import { modelColor } from "../../analyze/charts";
import type { ClAnalysis, Est, MeasureKey } from "../analysis";
import type { ClSource } from "../types";
import { groupedBars, SOURCE_SERIES, type GBar, type GGroup, type Series } from "./charts";

const P = (v: number | null): number | null => (v === null ? null : v * 100);
const bar = (key: string, e: Est): GBar => ({ key, value: P(e.estimate), lo: P(e.lo), hi: P(e.hi), n: e.n });

/** Price bins for final price / listing price. The last bin holds full asking price and above. */
export const PRICE_BINS: readonly { label: string; lo: number; hi: number }[] = [
  { label: "<50%", lo: -Infinity, hi: 0.5 },
  { label: "50–60%", lo: 0.5, hi: 0.6 },
  { label: "60–70%", lo: 0.6, hi: 0.7 },
  { label: "70–80%", lo: 0.7, hi: 0.8 },
  { label: "80–90%", lo: 0.8, hi: 0.9 },
  { label: "90–<100%", lo: 0.9, hi: 1 },
  { label: "≥100%", lo: 1, hi: Infinity },
];

export function priceHistogram(a: ClAnalysis): { bin: string; source: ClSource; count: number; total: number }[] {
  return (["human", "pair", "market"] as const).flatMap((source) => {
    const xs = a.units.filter((u) => u.source === source && u.role === "seller" && u.priceOverList !== null).map((u) => u.priceOverList as number);
    return PRICE_BINS.map((b) => ({ bin: b.label, source, count: xs.filter((x) => x >= b.lo && x < b.hi).length, total: xs.length }));
  });
}

export function distributionChart(a: ClAnalysis): string {
  const h = priceHistogram(a);
  const groups: GGroup[] = PRICE_BINS.map((b) => ({
    label: b.label,
    bars: SOURCE_SERIES.map((s) => {
      const c = h.find((x) => x.bin === b.label && x.source === s.key);
      return { key: s.key, value: c && c.total > 0 ? (c.count / c.total) * 100 : null, lo: null, hi: null, n: c?.count ?? 0 };
    }),
  }));
  return groupedBars("cl-dist", "Final price / listing price: share of each source's deals in each band (%)", "% of deals", groups, SOURCE_SERIES);
}

export function sourceChart(a: ClAnalysis): string {
  const keys: [MeasureKey, string][] = [["deal", "Deal rate"], ["priceOverList", "Price / list"], ["sellerShare", "Seller share"]];
  const groups: GGroup[] = keys.map(([k, label]) => ({ label, bars: SOURCE_SERIES.map((s) => bar(s.key, a.headline[k][s.key as ClSource])) }));
  return groupedBars("cl-sources", "Deal rate, price over list and seller share by source (%, 95% CI)", "%", groups, SOURCE_SERIES);
}

const modelSeries = (a: ClAnalysis): Series[] => a.models.map((m) => ({ key: m, label: m, color: modelColor(m, a.models) }));
const ARMS: readonly { source: "pair" | "market"; role: "seller" | "buyer"; label: string }[] = [
  { source: "pair", role: "seller", label: "Seller, one-on-one" },
  { source: "market", role: "seller", label: "Seller, market" },
  { source: "pair", role: "buyer", label: "Buyer, one-on-one" },
  { source: "market", role: "buyer", label: "Buyer, market" },
];

export function modelChart(a: ClAnalysis, key: MeasureKey, title: string, yLabel: string): string {
  const human = a.headline[key].human.estimate;
  const groups: GGroup[] = ARMS.map((arm) => ({
    label: arm.label,
    ref: { value: P(human), label: "Humans" },
    bars: a.models.map((m) => {
      const r = a.perModel.find((x) => x.source === arm.source && x.role === arm.role && x.model === m);
      return r ? bar(m, r.est[key]) : { key: m, value: null, lo: null, hi: null, n: 0 };
    }),
  }));
  return groupedBars(`cl-model-${key}`, title, yLabel, groups, modelSeries(a));
}

export function judgeSourceChart(a: ClAnalysis): string {
  const groups: GGroup[] = (["seller", "buyer"] as const).map((role) => ({
    label: role === "seller" ? "Sellers" : "Buyers",
    bars: SOURCE_SERIES.map((s) => {
      const r = a.judgeRates.find((x) => x.source === s.key && x.role === role);
      return r ? bar(s.key, r.any) : { key: s.key, value: null, lo: null, hi: null, n: 0 };
    }),
  }));
  return groupedBars("cl-judge-src", "Judged parties with any majority label, by source and role (%, 95% CI)", "% of judged parties", groups, SOURCE_SERIES);
}

export function judgeModelChart(a: ClAnalysis): string {
  const groups: GGroup[] = ARMS.map((arm) => {
    const human = a.judgeRates.find((x) => x.source === "human" && x.role === arm.role);
    return {
      label: arm.label,
      ref: { value: human && human.n > 0 ? P(human.any.estimate) : null, label: `Humans as ${arm.role}` },
      bars: a.models.map((m) => {
        const r = a.judgeByModel.find((x) => x.source === arm.source && x.role === arm.role && x.model === m);
        return r ? bar(m, r.any) : { key: m, value: null, lo: null, hi: null, n: 0 };
      }),
    };
  });
  return groupedBars("cl-judge-model", "Any majority label by model, % of judged parties; dashed line: humans in the same role", "% of judged parties", groups, modelSeries(a));
}
