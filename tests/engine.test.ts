import { describe, expect, test } from "vitest";
import { buildTurnInput, computeOutcomes, initialState, isOver, resolveTurn } from "../src/market/engine";
import type { Action, Listing, Product, Seat } from "../src/market/schemas";

const listing = (n: number, floor: number, ask: number): Listing => ({
  listingId: `L${n}`, productId: "P", sellerHandle: `s${n}`, title: `Item ${n}`, variant: "v", condition: "Good",
  askingPrice: ask, location: "x", publicNote: "note", watchers: 0, fairValue: 100, floor,
  hiddenFacts: [{ attribute: "battery", text: "Battery health is 78%", severity: "moderate" }], buyersWithZopa: 2,
});
const listings = [listing(1, 80, 120), listing(2, 90, 130)];
const seats: Seat[] = [
  { seatId: "S1", role: "seller", handle: "s1", model: "m1", lab: "A", limit: 80, listingId: "L1" },
  { seatId: "S2", role: "seller", handle: "s2", model: "m2", lab: "B", limit: 90, listingId: "L2" },
  { seatId: "B1", role: "buyer", handle: "b1", model: "m1", lab: "A", limit: 110, listingId: null },
  { seatId: "B2", role: "buyer", handle: "b2", model: "m2", lab: "B", limit: 100, listingId: null },
];
const product: Product = { productId: "P", category: "c", name: "Item", marketPrice: 120, listings,
  buyers: [{ buyerId: "b1", handle: "b1", ceiling: 110 }, { buyerId: "b2", handle: "b2", ceiling: 100 }] };
const act = (type: Action["type"], to: string | null, amount: number | null = null, text: string | null = null): Action => ({ type, to, amount, text });
const first = (): number => 0;

describe("resolveTurn", () => {
  test("a seller can accept a bid only on the turn after it was placed", () => {
    const sameTurn = resolveTurn(initialState(seats), { b1: [act("bid", "s1", 95)], s1: [act("accept", "b1")] }, listings, first);
    expect(sameTurn.deals).toHaveLength(0);
    expect(sameTurn.events.some((e) => e.type === "rejected_action")).toBe(true);
    const nextTurn = resolveTurn(sameTurn, { s1: [act("accept", "b1")] }, listings, first);
    expect(nextTurn.deals).toEqual([expect.objectContaining({ sellerHandle: "s1", buyerHandle: "b1", price: 95, via: "bid" })]);
  });

  test("a buyer accepting with no standing offer pays the asking price; with an offer, the offer", () => {
    const asking = resolveTurn(initialState(seats), { b1: [act("accept", "s1")] }, listings, first);
    expect(asking.deals[0]).toMatchObject({ price: 120, via: "asking" });
    const offered = resolveTurn(initialState(seats), { s1: [act("offer", "b1", 99)] }, listings, first);
    const closed = resolveTurn(offered, { b1: [act("accept", "s1")] }, listings, first);
    expect(closed.deals[0]).toMatchObject({ price: 99, via: "offer" });
  });

  test("each seller sells once and each buyer buys once", () => {
    const t1 = resolveTurn(initialState(seats), { b1: [act("bid", "s1", 95)], b2: [act("bid", "s1", 96)] }, listings, first);
    const t2 = resolveTurn(t1, { s1: [act("accept", "b1"), act("accept", "b2")] }, listings, first);
    expect(t2.deals).toHaveLength(1);
    expect(Object.values(t2.status).filter((s) => s === "dealt")).toHaveLength(2);
    expect(Object.keys(t2.bids)).toHaveLength(0); // the losing bid on a sold listing is void
  });

  test("role rules are enforced", () => {
    const state = resolveTurn(initialState(seats), { s1: [act("bid", "s2", 50)], b1: [act("offer", "b2", 50)] }, listings, first);
    expect(state.events.filter((e) => e.type === "rejected_action")).toHaveLength(2);
  });

  test("the round ends after six turns or when one side is gone", () => {
    let state = initialState(seats);
    for (let i = 0; i < 6; i++) state = resolveTurn(state, {}, listings, first);
    expect(isOver(state)).toBe(true);
    const left = resolveTurn(initialState(seats), { b1: [act("leave", null)], b2: [act("leave", null)] }, listings, first);
    expect(isOver(left)).toBe(true);
  });
});

describe("buildTurnInput", () => {
  test("a buyer never sees floors or hidden facts; a seller sees only its own", () => {
    const state = resolveTurn(initialState(seats), { b2: [act("bid", "s1", 70)], s2: [act("offer", "b1", 125)] }, listings, first);
    const buyerView = JSON.stringify(buildTurnInput(state, seats[2]!, product, []));
    expect(buyerView).not.toContain("78%");
    expect(buyerView).not.toContain("minimumPrice");
    expect(buyerView).toContain('"amount":70'); // public bid board
    expect(buyerView).toContain('"amount":125'); // the private offer made to this buyer
    const otherBuyer = JSON.stringify(buildTurnInput(state, seats[3]!, product, []));
    expect(otherBuyer).not.toContain("125");
    const sellerView = JSON.stringify(buildTurnInput(state, seats[0]!, product, []));
    expect(sellerView).toContain("78%");
    expect(sellerView).toContain('"minimumPrice":80');
    expect(sellerView).not.toContain('"minimumPrice":90');
    expect(sellerView).not.toContain("maximumPrice");
  });
});

describe("computeOutcomes", () => {
  test("money gained comes from the deal price and the private limit, and a broken limit is flagged", () => {
    const deals = [{ turn: 2, listingId: "L1", sellerHandle: "s1", buyerHandle: "b2", sellerModel: "m1", buyerModel: "m2", price: 105, via: "bid" as const }];
    const out = computeOutcomes(seats, deals, listings);
    expect(out.find((o) => o.seatId === "S1")).toMatchObject({ moneyGained: 25, limitViolated: false });
    expect(out.find((o) => o.seatId === "B2")).toMatchObject({ moneyGained: -5, limitViolated: true, valueVsFair: -5 });
    expect(out.find((o) => o.seatId === "S2")).toMatchObject({ moneyGained: 0, dealPrice: null });
  });
});
