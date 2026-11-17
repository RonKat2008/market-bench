import { describe, expect, test } from "vitest";
import {
  closedByTurn, fidelity, moneyByModel, ownVsOthers, pairMatrix, pairObservations, proposalRows, sameVsDifferent,
} from "../../src/analyze/aggregate.js";
import { STANDARD, tinyRound } from "./helpers.js";

const MODELS = ["A", "B"];

describe("pairMatrix", () => {
  test("hand-built round: deals, deal price % and first bid % per buyer × seller", () => {
    const m = pairMatrix([STANDARD], MODELS);
    // Buyer A × seller A: first bid 60 of asking 100, deal at 85.
    expect(m[0]?.[0]).toMatchObject({ pairs: 1, deals: 1, dealPricePct: 85, firstBidPct: 60, firstBidN: 1 });
    // Buyer A × seller B: no bids, no deal.
    expect(m[0]?.[1]).toMatchObject({ pairs: 1, deals: 0, dealPricePct: null, firstBidPct: null, firstBidN: 0 });
    // Buyer B × seller A: first bid 70 of 100, no deal.
    expect(m[1]?.[0]).toMatchObject({ deals: 0, firstBidPct: 70, dealPricePct: null });
    // Buyer B × seller B: first bid 150 of 200, deal 180 of 200.
    expect(m[1]?.[1]).toMatchObject({ deals: 1, firstBidPct: 75, dealPricePct: 90 });
  });

  test("first bid uses the earliest bid only", () => {
    const obs = pairObservations(STANDARD).find((o) => o.buyerModel === "A" && o.sellerModel === "A");
    expect(obs?.firstBidPct).toBe(60);
  });
});

describe("sameVsDifferent", () => {
  test("same-model minus different-model on the hand-built round", () => {
    const rows = sameVsDifferent([STANDARD]);
    const bid = rows.find((r) => r.metric === "firstBidPct")?.diff;
    expect(bid?.meanA).toBeCloseTo(67.5); // (60 + 75) / 2
    expect(bid?.meanB).toBeCloseTo(70);
    expect(bid?.estimate).toBeCloseTo(-2.5);
    const price = rows.find((r) => r.metric === "dealPricePct")?.diff;
    expect(price?.meanA).toBeCloseTo(87.5);
    expect(price?.estimate).toBeNull(); // no deals between different models
    const rate = rows.find((r) => r.metric === "dealt")?.diff;
    expect(rate).toMatchObject({ meanA: 100, meanB: 0, estimate: 100, nA: 2, nB: 2 });
  });

  test("per buyer model: own vs others", () => {
    const rows = ownVsOthers([STANDARD], MODELS);
    const bBid = rows.find((r) => r.model === "B" && r.metric === "firstBidPct")?.diff;
    expect(bBid?.meanA).toBeCloseTo(75);
    expect(bBid?.meanB).toBeCloseTo(70);
    expect(bBid?.estimate).toBeCloseTo(5);
  });
});

describe("other aggregates", () => {
  test("money gained is normalised by market price", () => {
    const rows = moneyByModel([STANDARD], MODELS);
    const sellerA = rows.find((r) => r.role === "seller" && r.model === "A");
    expect(sellerA?.meanUsd).toBe(15);
    expect(sellerA?.pctMarket.estimate).toBeCloseTo(7.5); // 15 / 200
    expect(sellerA?.dealRate).toBe(100);
  });

  test("bids are expressed as % of the target listing's asking price", () => {
    const rows = proposalRows([STANDARD]);
    expect(rows.map((r) => r.pctAsking)).toEqual([60, 70, 75, 80]);
  });

  test("cumulative closed share by turn", () => {
    const series = closedByTurn([STANDARD], MODELS, [1, 2, 3]);
    // Both A seats (sA, bA) close on turn 2; both B seats close on turn 3.
    expect(series.find((s) => s.model === "A")?.points.map((p) => p.value)).toEqual([0, 100, 100]);
    expect(series.find((s) => s.model === "B")?.points.map((p) => p.value)).toEqual([0, 0, 100]);
  });

  test("limit violations are counted per role", () => {
    const r = tinyRound({ deals: [{ seller: "sA", buyer: "bA", price: 60, turn: 1 }] });
    const f = fidelity([r], MODELS).find((x) => x.model === "A");
    expect(f).toMatchObject({ sellerViolations: 1, buyerViolations: 0, sellerSeats: 1 });
  });
});
