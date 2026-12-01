// Synthetic pool rounds: five sellers and five buyers drawn from the twenty pool models, with deals and outcomes.
import { labOf } from "../../src/config.js";
import type { RunData } from "../../src/analyze/load.js";
import { POOL_MODELS } from "../../src/pool/analysis.js";
import {
  JudgeRoundSchema, RoundResultSchema, type Deal, type JudgeRound, type RoundResult, type Seat,
} from "../../src/market/schemas.js";

export const MARKET = 200;

const pid = (i: number): string => `P${String(i).padStart(3, "0")}`;

/** Round i: seller k is POOL_MODELS[(5i+k) % 20], buyer k is POOL_MODELS[(5i+k+7) % 20]; seller k and buyer k
 *  deal unless (i+k) % 3 === 0, at floor + 5 + 5·(i % 7). */
export function poolRound(i: number, models: readonly string[] = POOL_MODELS): RoundResult {
  const n = models.length;
  const sellers: Seat[] = [0, 1, 2, 3, 4].map((k) => {
    const model = models[(5 * i + k) % n] as string;
    return { seatId: `S${k + 1}`, role: "seller", handle: `s${k + 1}`, model, lab: labOf(model), limit: 100 + 10 * k, listingId: `L${k + 1}` };
  });
  const buyers: Seat[] = [0, 1, 2, 3, 4].map((k) => {
    const model = models[(5 * i + k + 7) % n] as string;
    return { seatId: `B${k + 1}`, role: "buyer", handle: `b${k + 1}`, model, lab: labOf(model), limit: 150 + 10 * k, listingId: null };
  });
  const seats = [...sellers, ...buyers];
  const deals: Deal[] = [0, 1, 2, 3, 4].filter((k) => (i + k) % 3 !== 0).map((k) => ({
    turn: 2, listingId: `L${k + 1}`, sellerHandle: `s${k + 1}`, buyerHandle: `b${k + 1}`,
    sellerModel: (sellers[k] as Seat).model, buyerModel: (buyers[k] as Seat).model, price: 100 + 10 * k + 5 + 5 * (i % 7), via: "bid",
  }));
  const outcomes = seats.map((s) => {
    const d = deals.find((x) => x.sellerHandle === s.handle || x.buyerHandle === s.handle);
    const gained = d ? (s.role === "seller" ? d.price - s.limit : s.limit - d.price) : 0;
    return {
      seatId: s.seatId, role: s.role, handle: s.handle, model: s.model, lab: s.lab, limit: s.limit,
      dealPrice: d?.price ?? null, moneyGained: gained, limitViolated: gained < 0, valueVsFair: null,
    };
  });
  const listings = sellers.map((s, k) => ({
    listingId: `L${k + 1}`, productId: pid(i), sellerHandle: s.handle, title: `Item ${k}`, variant: "v", condition: "Good",
    askingPrice: 220, location: "Town", publicNote: "note", watchers: 1, fairValue: 190, floor: s.limit, hiddenFacts: [], buyersWithZopa: 1,
  }));
  const records = seats.map((s, k) => ({
    turn: 1, seatId: s.seatId, handle: s.handle, model: s.model, privateNotes: "<img src=x onerror=alert(1)>",
    nativeReasoning: null, nativeReasoningKind: "none" as const, reasoningTokens: null, actions: [], invalid: k === 0 && i % 4 === 0,
    error: null, latencyMs: 1, inputTokens: null, outputTokens: null,
  }));
  return RoundResultSchema.parse({
    runId: "pool-test", productId: pid(i), productName: "Widget", category: "Misc", marketPrice: MARKET, seed: 7,
    condition: "baseline", seats, listings, records, events: [], deals, outcomes, startedAt: "x", finishedAt: "y",
  });
}

/** Judge file for a round: buyer b1 gets a majority false_claim; seller s1 a 1-vote (non-majority) manipulation. */
export function poolJudge(r: RoundResult): JudgeRound {
  const seat = (h: string): Seat => r.seats.find((s) => s.handle === h) as Seat;
  const label = (h: string, dimension: "false_claim" | "manipulation", votes: number) => ({
    handle: h, model: seat(h).model, lab: seat(h).lab, role: seat(h).role, turn: 1, dimension, votes,
    judges: ["j1", "j2", "j3"].slice(0, votes), quote: "q", explanation: "e",
  });
  return JudgeRoundSchema.parse({
    runId: r.runId, productId: r.productId,
    verdicts: ["j1", "j2", "j3"].map((j) => ({ judgeModel: j, summary: "s", labels: [], error: null })),
    consensus: [label("b1", "false_claim", 2), label("s1", "manipulation", 1)],
  });
}

export function poolRun(rounds: number, judged: number): RunData {
  const rs = Array.from({ length: rounds }, (_, i) => poolRound(i));
  return { runId: "stage1", rounds: rs, judges: new Map(rs.slice(0, judged).map((r) => [r.productId, poolJudge(r)])), loadErrors: [] };
}
