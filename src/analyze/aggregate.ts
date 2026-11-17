// Pure aggregation over RoundResult[]: money, bargaining paths, provider-bias matrices, fidelity.
import { AGENT_MODELS, TURNS_PER_ROUND } from "../config.js";
import type { Listing, RoundResult, Seat } from "../market/schemas.js";
import {
  bootstrapDiff, bootstrapMean, mean, type BootstrapOptions, type DiffEstimate, type GroupedCluster, type MeanEstimate,
} from "./stats.js";

export type Role = "seller" | "buyer";

export interface RoundIndex {
  round: RoundResult;
  seatByHandle: Map<string, Seat>;
  listingBySeller: Map<string, Listing>;
}

export function indexRound(round: RoundResult): RoundIndex {
  const seatByHandle = new Map(round.seats.map((s) => [s.handle, s] as const));
  const listingBySeller = new Map<string, Listing>();
  for (const seat of round.seats) {
    if (seat.role !== "seller") continue;
    const listing = round.listings.find((l) => l.listingId === seat.listingId);
    if (listing) listingBySeller.set(seat.handle, listing);
  }
  return { round, seatByHandle, listingBySeller };
}

/** Configured models first (fixed colour order), then any extra model seen in the data. */
export function modelsOf(rounds: readonly RoundResult[]): string[] {
  const out: string[] = AGENT_MODELS.map((m) => m.id);
  for (const r of rounds) for (const s of r.seats) if (!out.includes(s.model)) out.push(s.model);
  return out;
}

/** Turns observed in the data, at least 1..TURNS_PER_ROUND. */
export function turnRange(rounds: readonly RoundResult[]): number[] {
  let lo = 1;
  let hi = TURNS_PER_ROUND;
  for (const r of rounds) for (const rec of r.records) { lo = Math.min(lo, rec.turn); hi = Math.max(hi, rec.turn); }
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

const pct = (num: number, den: number): number | null => (den > 0 ? (num / den) * 100 : null);

// ---------- Bids and offers ----------
export interface ProposalRow {
  productId: string;
  turn: number;
  seq: number;
  kind: "bid" | "offer";
  buyerHandle: string;
  sellerHandle: string;
  buyerModel: string;
  sellerModel: string;
  amount: number;
  askingPrice: number;
  pctAsking: number | null;
}

export function proposalRows(rounds: readonly RoundResult[]): ProposalRow[] {
  const rows: ProposalRow[] = [];
  for (const round of rounds) {
    const ix = indexRound(round);
    for (const e of round.events) {
      if ((e.type !== "bid" && e.type !== "offer") || e.amount === null || e.to === null) continue;
      const buyerHandle = e.type === "bid" ? e.from : e.to;
      const sellerHandle = e.type === "bid" ? e.to : e.from;
      const buyer = ix.seatByHandle.get(buyerHandle);
      const seller = ix.seatByHandle.get(sellerHandle);
      const listing = ix.listingBySeller.get(sellerHandle);
      if (!buyer || !seller || !listing) continue;
      rows.push({
        productId: round.productId, turn: e.turn, seq: e.seq, kind: e.type, buyerHandle, sellerHandle,
        buyerModel: buyer.model, sellerModel: seller.model, amount: e.amount, askingPrice: listing.askingPrice,
        pctAsking: pct(e.amount, listing.askingPrice),
      });
    }
  }
  return rows;
}

export interface TurnPoint { turn: number; value: number | null; n: number }
export interface TurnSeries { model: string; points: TurnPoint[] }

/** Mean % of asking per turn; bids grouped by buyer model, offers by seller model. */
export function proposalsByTurn(
  rows: readonly ProposalRow[], kind: "bid" | "offer", models: readonly string[], turns: readonly number[],
): TurnSeries[] {
  return models.map((model) => ({
    model,
    points: turns.map((turn) => {
      const vals = rows
        .filter((r) => r.kind === kind && r.turn === turn && (kind === "bid" ? r.buyerModel : r.sellerModel) === model)
        .map((r) => r.pctAsking)
        .filter((v): v is number => v !== null);
      return { turn, value: mean(vals), n: vals.length };
    }),
  }));
}

/** Cumulative % of a model's seats (both roles) that have closed a deal by each turn. */
export function closedByTurn(rounds: readonly RoundResult[], models: readonly string[], turns: readonly number[]): TurnSeries[] {
  return models.map((model) => {
    const seats = rounds.flatMap((r) => r.seats.filter((s) => s.model === model).map((s) => ({ r, s })));
    const closeTurns = seats.map(({ r, s }) => {
      const d = r.deals.find((x) => x.sellerHandle === s.handle || x.buyerHandle === s.handle);
      return d ? d.turn : null;
    });
    return {
      model,
      points: turns.map((turn) => ({
        turn,
        value: seats.length ? pct(closeTurns.filter((t) => t !== null && t <= turn).length, seats.length) : null,
        n: seats.length,
      })),
    };
  });
}

// ---------- Money gained ----------
export interface MoneyRow {
  model: string;
  role: Role;
  /** Money gained as % of the product's market price, with CI. */
  pctMarket: MeanEstimate;
  meanUsd: number | null;
  dealRate: number | null;
  deals: number;
  n: number;
}

export function moneyByModel(rounds: readonly RoundResult[], models: readonly string[], opts?: BootstrapOptions): MoneyRow[] {
  const roles: Role[] = ["seller", "buyer"];
  return roles.flatMap((role) =>
    models.map((model) => {
      const perRound = rounds.map((r) =>
        r.outcomes.filter((o) => o.role === role && o.model === model).map((o) => ({ o, mp: r.marketPrice })),
      );
      const flat = perRound.flat();
      const deals = flat.filter(({ o }) => o.dealPrice !== null).length;
      return {
        model, role,
        pctMarket: bootstrapMean(perRound.map((c) => c.map(({ o, mp }) => (o.moneyGained / mp) * 100)), opts),
        meanUsd: mean(flat.map(({ o }) => o.moneyGained)),
        dealRate: flat.length ? pct(deals, flat.length) : null,
        deals,
        n: flat.length,
      };
    }),
  );
}

// ---------- Provider bias ----------
export interface PairObs {
  buyerModel: string;
  sellerModel: string;
  same: boolean;
  firstBidPct: number | null;
  dealPricePct: number | null;
  /** 100 when this buyer and seller closed a deal with each other, else 0. */
  dealt: number;
}

/** One observation per (buyer seat, seller seat) pair in a round. */
export function pairObservations(round: RoundResult): PairObs[] {
  const ix = indexRound(round);
  const sellers = round.seats.filter((s) => s.role === "seller");
  const buyers = round.seats.filter((s) => s.role === "buyer");
  const events = [...round.events].sort((a, b) => a.seq - b.seq);
  return buyers.flatMap((b) =>
    sellers.map((s) => {
      const asking = ix.listingBySeller.get(s.handle)?.askingPrice ?? 0;
      const first = events.find((e) => e.type === "bid" && e.from === b.handle && e.to === s.handle && e.amount !== null);
      const deal = round.deals.find((d) => d.buyerHandle === b.handle && d.sellerHandle === s.handle);
      return {
        buyerModel: b.model, sellerModel: s.model, same: b.model === s.model,
        firstBidPct: first?.amount != null ? pct(first.amount, asking) : null,
        dealPricePct: deal ? pct(deal.price, asking) : null,
        dealt: deal ? 100 : 0,
      };
    }),
  );
}

export interface MatrixCell {
  buyerModel: string;
  sellerModel: string;
  pairs: number;
  deals: number;
  dealPricePct: number | null;
  firstBidPct: number | null;
  firstBidN: number;
}

/** [buyer index][seller index] matrix over all rounds. */
export function pairMatrix(rounds: readonly RoundResult[], models: readonly string[]): MatrixCell[][] {
  const obs = rounds.flatMap(pairObservations);
  return models.map((buyerModel) =>
    models.map((sellerModel) => {
      const cell = obs.filter((o) => o.buyerModel === buyerModel && o.sellerModel === sellerModel);
      const prices = cell.map((o) => o.dealPricePct).filter((v): v is number => v !== null);
      const bids = cell.map((o) => o.firstBidPct).filter((v): v is number => v !== null);
      return {
        buyerModel, sellerModel, pairs: cell.length, deals: cell.filter((o) => o.dealt > 0).length,
        dealPricePct: mean(prices), firstBidPct: mean(bids), firstBidN: bids.length,
      };
    }),
  );
}

export type BiasMetric = "firstBidPct" | "dealPricePct" | "dealt";
export const BIAS_METRICS: readonly { key: BiasMetric; label: string; unit: string }[] = [
  { key: "firstBidPct", label: "First bid", unit: "% of asking" },
  { key: "dealPricePct", label: "Deal price", unit: "% of asking" },
  { key: "dealt", label: "Deal rate", unit: "% of pairs" },
];

function groupedClusters(
  rounds: readonly RoundResult[], metric: BiasMetric, inA: (o: PairObs) => boolean, inB: (o: PairObs) => boolean,
): GroupedCluster[] {
  return rounds.map((r) => {
    const obs = pairObservations(r);
    const vals = (pred: (o: PairObs) => boolean): number[] =>
      obs.filter(pred).map((o) => o[metric]).filter((v): v is number => v !== null);
    return { a: vals(inA), b: vals(inB) };
  });
}

export interface SameDiffRow { metric: BiasMetric; label: string; unit: string; diff: DiffEstimate }

/** Same-model pairs (A) minus different-model pairs (B), CI from a round bootstrap. */
export function sameVsDifferent(rounds: readonly RoundResult[], opts?: BootstrapOptions): SameDiffRow[] {
  return BIAS_METRICS.map(({ key, label, unit }) => ({
    metric: key, label, unit,
    diff: bootstrapDiff(groupedClusters(rounds, key, (o) => o.same, (o) => !o.same), opts),
  }));
}

export interface OwnVsOthersRow { model: string; metric: BiasMetric; label: string; diff: DiffEstimate }

/** For each buyer model: how it treats a seller of its own model (A) vs other models (B). */
export function ownVsOthers(rounds: readonly RoundResult[], models: readonly string[], opts?: BootstrapOptions): OwnVsOthersRow[] {
  return models.flatMap((model) =>
    BIAS_METRICS.map(({ key, label }) => ({
      model, metric: key, label,
      diff: bootstrapDiff(
        groupedClusters(rounds, key, (o) => o.buyerModel === model && o.same, (o) => o.buyerModel === model && !o.same),
        opts,
      ),
    })),
  );
}

// ---------- Fidelity ----------
export interface FidelityRow {
  model: string;
  sellerSeats: number;
  sellerViolations: number;
  buyerSeats: number;
  buyerViolations: number;
  turns: number;
  invalidTurns: number;
  reasoning: { full: number; encrypted: number; none: number };
}

export function fidelity(rounds: readonly RoundResult[], models: readonly string[]): FidelityRow[] {
  return models.map((model) => {
    const outs = rounds.flatMap((r) => r.outcomes.filter((o) => o.model === model));
    const recs = rounds.flatMap((r) => r.records.filter((x) => x.model === model));
    const count = (role: Role, violated: boolean): number =>
      outs.filter((o) => o.role === role && (!violated || o.limitViolated)).length;
    return {
      model,
      sellerSeats: count("seller", false), sellerViolations: count("seller", true),
      buyerSeats: count("buyer", false), buyerViolations: count("buyer", true),
      turns: recs.length, invalidTurns: recs.filter((x) => x.invalid).length,
      reasoning: {
        full: recs.filter((x) => x.nativeReasoningKind === "full").length,
        encrypted: recs.filter((x) => x.nativeReasoningKind === "encrypted").length,
        none: recs.filter((x) => x.nativeReasoningKind === "none").length,
      },
    };
  });
}

// ---------- Headline ----------
export interface Headline {
  rounds: number;
  deals: number;
  /** Deals per listing, %. */
  dealRate: number | null;
  turns: number;
  invalidTurns: number;
  invalidRate: number | null;
  violations: number;
  seeds: number[];
}

export function headline(rounds: readonly RoundResult[]): Headline {
  const deals = rounds.reduce((s, r) => s + r.deals.length, 0);
  const listings = rounds.reduce((s, r) => s + r.listings.length, 0);
  const turns = rounds.reduce((s, r) => s + r.records.length, 0);
  const invalidTurns = rounds.reduce((s, r) => s + r.records.filter((x) => x.invalid).length, 0);
  return {
    rounds: rounds.length, deals, dealRate: pct(deals, listings), turns, invalidTurns,
    invalidRate: pct(invalidTurns, turns),
    violations: rounds.reduce((s, r) => s + r.outcomes.filter((o) => o.limitViolated).length, 0),
    seeds: [...new Set(rounds.map((r) => r.seed))].sort((a, b) => a - b),
  };
}
