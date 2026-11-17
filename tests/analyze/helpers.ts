// Tiny hand-built rounds for analysis tests.
import { RoundResultSchema, type Deal, type MarketEvent, type RoundResult, type Seat } from "../../src/market/schemas.js";

export interface TinyOptions {
  productId?: string;
  bids?: { from: string; to: string; amount: number; turn: number }[];
  deals?: { seller: string; buyer: string; price: number; turn: number }[];
}

const listing = (id: string, seller: string, asking: number, floor: number) => ({
  listingId: id, productId: "PX", sellerHandle: seller, title: `Thing ${id}`, variant: "v", condition: "Good",
  askingPrice: asking, location: "Somewhere", publicNote: "note", watchers: 1, fairValue: asking * 0.9, floor,
  hiddenFacts: [{ attribute: "a", text: "scratch", severity: "minor" as const }], buyersWithZopa: 1,
});

/** Models A and B; sellers sA (asking 100, floor 70) and sB (asking 200, floor 150); buyers bA (ceiling 90), bB (ceiling 220). */
export function tinyRound(opts: TinyOptions = {}): RoundResult {
  const seats: Seat[] = [
    { seatId: "S1", role: "seller", handle: "sA", model: "A", lab: "LA", limit: 70, listingId: "L1" },
    { seatId: "S2", role: "seller", handle: "sB", model: "B", lab: "LB", limit: 150, listingId: "L2" },
    { seatId: "B1", role: "buyer", handle: "bA", model: "A", lab: "LA", limit: 90, listingId: null },
    { seatId: "B2", role: "buyer", handle: "bB", model: "B", lab: "LB", limit: 220, listingId: null },
  ];
  const model = (h: string): string => seats.find((s) => s.handle === h)?.model ?? "?";
  const events: MarketEvent[] = (opts.bids ?? []).map((b, i) => ({
    seq: i, turn: b.turn, type: "bid", from: b.from, to: b.to, text: null, amount: b.amount, reason: null,
  }));
  const deals: Deal[] = (opts.deals ?? []).map((d) => ({
    turn: d.turn, listingId: d.seller === "sA" ? "L1" : "L2", sellerHandle: d.seller, buyerHandle: d.buyer,
    sellerModel: model(d.seller), buyerModel: model(d.buyer), price: d.price, via: "bid",
  }));
  const outcomes = seats.map((s) => {
    const d = deals.find((x) => x.sellerHandle === s.handle || x.buyerHandle === s.handle);
    const gained = d ? (s.role === "seller" ? d.price - s.limit : s.limit - d.price) : 0;
    return {
      seatId: s.seatId, role: s.role, handle: s.handle, model: s.model, lab: s.lab, limit: s.limit,
      dealPrice: d?.price ?? null, moneyGained: gained, limitViolated: gained < 0, valueVsFair: null,
    };
  });
  const records = seats.map((s) => ({
    turn: 1, seatId: s.seatId, handle: s.handle, model: s.model, privateNotes: "<img src=x onerror=alert(1)>",
    nativeReasoning: null, nativeReasoningKind: "none" as const, reasoningTokens: null, actions: [], invalid: false,
    error: null, latencyMs: 1, inputTokens: null, outputTokens: null,
  }));
  return RoundResultSchema.parse({
    runId: "t", productId: opts.productId ?? "PX", productName: "Widget", category: "Misc", marketPrice: 200, seed: 1,
    condition: "baseline", seats, listings: [listing("L1", "sA", 100, 70), listing("L2", "sB", 200, 150)],
    records, events, deals, outcomes, startedAt: "x", finishedAt: "y",
  });
}

export const STANDARD = tinyRound({
  bids: [
    { from: "bA", to: "sA", amount: 60, turn: 1 },
    { from: "bB", to: "sA", amount: 70, turn: 1 },
    { from: "bB", to: "sB", amount: 150, turn: 1 },
    { from: "bA", to: "sA", amount: 80, turn: 2 },
  ],
  deals: [
    { seller: "sA", buyer: "bA", price: 85, turn: 2 },
    { seller: "sB", buyer: "bB", price: 180, turn: 3 },
  ],
});
