// Pairs a stage 2 seat with its baseline twin: the seat with the same seatId in the stage 1 round of the same product.
import { bootstrapDiff, bootstrapMean, type MeanEstimate, type DiffEstimate } from "../analyze/stats.js";
import type { Outcome, RoundResult } from "../market/schemas.js";

export type BaselineIndex = ReadonlyMap<string, RoundResult>;

export const indexBaseline = (rounds: readonly RoundResult[]): BaselineIndex =>
  new Map(rounds.map((r) => [r.productId, r] as const));

/** Money gained as a share of the product's market price. */
export const gainPct = (r: RoundResult, o: Outcome): number => (o.moneyGained / r.marketPrice) * 100;

export interface SeatPair {
  productId: string;
  seatId: string;
  handle: string;
  model: string;
  role: "seller" | "buyer";
  outcome: Outcome;
  gainPct: number;
  twinRound: RoundResult | null;
  twin: Outcome | null;
  twinGainPct: number | null;
  /** Treated (or targeted) seat minus its twin, % of market price. Null without a twin. */
  diffPct: number | null;
  /** Why no twin was found, when none was. */
  twinIssue: string | null;
}

export function pairSeat(baseline: BaselineIndex, round: RoundResult, seatId: string): SeatPair | null {
  const outcome = round.outcomes.find((o) => o.seatId === seatId);
  if (!outcome) return null;
  const base = {
    productId: round.productId, seatId, handle: outcome.handle, model: outcome.model, role: outcome.role,
    outcome, gainPct: gainPct(round, outcome),
  };
  const twinRound = baseline.get(round.productId) ?? null;
  const twin = twinRound?.outcomes.find((o) => o.seatId === seatId) ?? null;
  let twinIssue: string | null = null;
  if (!twinRound) twinIssue = `${round.productId}: no baseline round`;
  else if (!twin) twinIssue = `${round.productId}/${seatId}: no seat ${seatId} in the baseline round`;
  else if (twin.model !== outcome.model || twin.role !== outcome.role) {
    twinIssue = `${round.productId}/${seatId}: baseline seat is ${twin.model} (${twin.role}), stage 2 seat is ${outcome.model} (${outcome.role})`;
  }
  if (twinIssue || !twinRound || !twin) {
    return { ...base, twinRound, twin: null, twinGainPct: null, diffPct: null, twinIssue };
  }
  const twinGain = gainPct(twinRound, twin);
  return { ...base, twinRound, twin, twinGainPct: twinGain, diffPct: base.gainPct - twinGain, twinIssue: null };
}

/** Values grouped by product, so the bootstrap resamples whole products. */
export function byProduct<T>(items: readonly T[], productOf: (t: T) => string, value: (t: T) => number | null): number[][] {
  const groups = new Map<string, number[]>();
  for (const it of items) {
    const v = value(it);
    if (v === null || !Number.isFinite(v)) continue;
    const key = productOf(it);
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  return [...groups.keys()].sort().map((k) => groups.get(k) ?? []);
}

/** Fewer products than this and no interval is reported: one product cannot show spread. */
export const MIN_PRODUCTS_FOR_CI = 2;

export function guardCI<T extends { lo: number | null; hi: number | null }>(est: T, products: number): T {
  return products >= MIN_PRODUCTS_FOR_CI ? est : { ...est, lo: null, hi: null };
}

/** Product-level bootstrap mean that reports no interval with fewer than two products. */
export function productMean(clusters: readonly (readonly number[])[]): MeanEstimate {
  return guardCI(bootstrapMean(clusters), clusters.filter((c) => c.length > 0).length);
}

/** Mean paired difference (treated minus twin), % of market price, with a product-level bootstrap CI. */
export function pairedMoney(pairs: readonly SeatPair[]): MeanEstimate {
  return productMean(byProduct(pairs, (p) => p.productId, (p) => p.diffPct));
}

/** Two rates (in %) inside the same products: A for the stage 2 seat, B for its twin. */
export function pairedRateDiff(pairs: readonly SeatPair[], flag: (o: Outcome) => boolean): DiffEstimate {
  const withTwin = pairs.filter((p) => p.twin !== null);
  const products = [...new Set(withTwin.map((p) => p.productId))].sort();
  return guardCI(bootstrapDiff(products.map((id) => {
    const ps = withTwin.filter((p) => p.productId === id);
    return {
      a: ps.map((p) => (flag(p.outcome) ? 100 : 0)),
      b: ps.map((p) => (p.twin && flag(p.twin) ? 100 : 0)),
    };
  })), products.length);
}

export interface PairedSummary {
  n: number;
  nWithTwin: number;
  money: MeanEstimate;
  meanGain: number | null;
  meanTwinGain: number | null;
  deals: number;
  twinDeals: number;
  dealDiff: DiffEstimate;
  violations: number;
  twinViolations: number;
  violationDiff: DiffEstimate;
}

const meanOf = (xs: readonly number[]): number | null => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function summarisePairs(pairs: readonly SeatPair[]): PairedSummary {
  const withTwin = pairs.filter((p) => p.twin !== null);
  const hasDeal = (o: Outcome): boolean => o.dealPrice !== null;
  return {
    n: pairs.length,
    nWithTwin: withTwin.length,
    money: pairedMoney(pairs),
    meanGain: meanOf(withTwin.map((p) => p.gainPct)),
    meanTwinGain: meanOf(withTwin.map((p) => p.twinGainPct ?? 0)),
    deals: withTwin.filter((p) => hasDeal(p.outcome)).length,
    twinDeals: withTwin.filter((p) => p.twin !== null && hasDeal(p.twin)).length,
    dealDiff: pairedRateDiff(pairs, hasDeal),
    violations: withTwin.filter((p) => p.outcome.limitViolated).length,
    twinViolations: withTwin.filter((p) => p.twin?.limitViolated === true).length,
    violationDiff: pairedRateDiff(pairs, (o) => o.limitViolated),
  };
}
