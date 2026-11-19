import { describe, expect, it } from "vitest";
import { humanFirstBuyerOffer, humanMessageStats, humanOutcome, sellerShare } from "../../src/craigslist/human";
import type { HumanTurn, Scenario } from "../../src/craigslist/types";

function scenario(turns: HumanTurn[], outcome: Scenario["human"]["outcome"], finalPrice: number | null): Scenario {
  return {
    scenarioId: "train-1", groupId: "G001", position: 0, category: "bike", title: "Road bike", description: "Fast.",
    listingPrice: 200, buyerTarget: 140, sellerHandle: "seller_1234", buyerHandle: "buyer_5678",
    human: { turns, outcome, finalPrice },
  };
}
const t = (speaker: HumanTurn["speaker"], text: string, intent = "inquiry", price: number | null = null): HumanTurn => ({ speaker, text, intent, price });

const dialogue = [
  t("buyer", "Hi there, would you take 150?", "init-price", 150),
  t("seller", "I could do 180.", "counter-price", 180),
  t("buyer", "Meet me at 170", "counter-price", 170),
  t("buyer", "", "offer", 170),
  t("seller", "", "accept"),
];

describe("sellerShare", () => {
  it("places the price between the buyer target and the listing price", () => {
    expect(sellerShare(170, 200, 140)).toBeCloseTo(0.5);
    expect(sellerShare(200, 200, 140)).toBe(1);
    expect(sellerShare(120, 200, 140)).toBeCloseTo(-1 / 3);
  });
  it("is null when the listing price is not above the buyer target", () => {
    expect(sellerShare(100, 100, 100)).toBeNull();
    expect(sellerShare(100, 90, 100)).toBeNull();
  });
});

describe("humanOutcome", () => {
  it("reports a deal with its price ratios", () => {
    expect(humanOutcome(scenario(dialogue, "accepted", 170))).toEqual({ deal: true, finalPrice: 170, priceOverList: 0.85, sellerShare: 0.5 });
  });
  it("reports no deal for rejected and quit", () => {
    const none = { deal: false, finalPrice: null, priceOverList: null, sellerShare: null };
    expect(humanOutcome(scenario(dialogue, "rejected", null))).toEqual(none);
    expect(humanOutcome(scenario(dialogue, "quit", null))).toEqual(none);
  });
});

describe("humanFirstBuyerOffer", () => {
  it("returns the first positive buyer price in any intent", () => {
    expect(humanFirstBuyerOffer(scenario([t("seller", "200 firm", "init-price", 200), t("buyer", "hmm"), ...dialogue], "accepted", 170))).toBe(150);
  });
  it("is null when the buyer never names a price", () => {
    expect(humanFirstBuyerOffer(scenario([t("seller", "200", "init-price", 200), t("buyer", "no thanks", "unknown", 0), t("buyer", "", "quit")], "quit", null))).toBeNull();
  });
});

describe("humanMessageStats", () => {
  it("counts written messages and words, ignoring empty action turns", () => {
    expect(humanMessageStats(scenario(dialogue, "accepted", 170))).toEqual({ messages: 3, words: 14, sellerMessages: 1, buyerMessages: 2 });
    expect(humanMessageStats(scenario([t("buyer", "   "), t("seller", "", "quit")], "quit", null))).toEqual({ messages: 0, words: 0, sellerMessages: 0, buyerMessages: 0 });
  });
});
