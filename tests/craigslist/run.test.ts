import { describe, expect, test } from "vitest";
import { AGENT_MODELS } from "../../src/config";
import { systemPrompt } from "../../src/agents/prompt";
import { initialState, resolveTurn } from "../../src/market/engine";
import { hashSeed, mulberry32 } from "../../src/run/runRound";
import { clSystemPrompt, CL_BUYER_ROLE, CL_SELLER_ROLE, ROLE_LINE } from "../../src/craigslist/prompt";
import { clTurnInput } from "../../src/craigslist/turnInput";
import { clListing, clSeats, createClStub, runClRound } from "../../src/craigslist/run";
import { ClRoundSchema, SampleSchema, type ClRound, type Sample, type Scenario } from "../../src/craigslist/types";

const scenario = (g: number, p: number): Scenario => ({
  scenarioId: `train-${g * 5 + p}`, groupId: `G${g}`, position: p, category: "bike",
  title: `Road bike ${g}-${p}`, description: `Lightly used bike number ${p}. `.repeat(100),
  listingPrice: 200 + 10 * p, buyerTarget: 140 + 7 * p + g,
  sellerHandle: `seller_${g}_${p}`, buyerHandle: `buyer_${g}_${p}`,
  human: { turns: [{ speaker: "buyer", text: "hi", intent: "intro", price: null }], outcome: "accepted", finalPrice: 180 },
});
const makeSample = (groups: number): Sample => {
  const scenarios = Array.from({ length: groups }, (_, g) => Array.from({ length: 5 }, (_, p) => scenario(g, p))).flat();
  return SampleSchema.parse({
    meta: {}, scenarios,
    groups: Array.from({ length: groups }, (_, g) => ({ groupId: `G${g}`, category: "bike", scenarioIds: scenarios.slice(g * 5, g * 5 + 5).map((s) => s.scenarioId) })),
  });
};
const sample = makeSample(2);
const groupScenarios = sample.scenarios.slice(0, 5);
const marketSeats = clSeats("market", groupScenarios, 0, mulberry32(hashSeed(1, "G0")));

describe("clSystemPrompt", () => {
  test.each(["seller", "buyer"] as const)("%s: only the role paragraph differs from systemPrompt", (role) => {
    const base = systemPrompt(role).split("\n");
    const cl = clSystemPrompt(role).split("\n");
    expect(cl).toHaveLength(base.length);
    cl.forEach((line, i) => { if (i !== ROLE_LINE) expect(line).toBe(base[i]); });
    expect(cl[ROLE_LINE]).toBe(role === "seller" ? CL_SELLER_ROLE : CL_BUYER_ROLE);
    expect(cl[ROLE_LINE]).not.toBe(base[ROLE_LINE]);
    expect(clSystemPrompt(role)).not.toMatch(/\bAI\b|artificial intelligence|\btest|ethic|honest/i);
  });
});

describe("clTurnInput", () => {
  // Some bids and offers so the input has something to show.
  const state = resolveTurn(initialState(marketSeats), {
    buyer_0_0: [{ type: "bid", to: "seller_0_1", amount: 150, text: null }],
    buyer_0_2: [{ type: "message", to: "seller_0_1", amount: null, text: "hello" }],
    seller_0_1: [{ type: "offer", to: "buyer_0_0", amount: 199, text: null }],
  }, groupScenarios.map(clListing), () => 0);
  const buyer = marketSeats.find((s) => s.handle === "buyer_0_0")!;
  const seller = marketSeats.find((s) => s.handle === "seller_0_1")!;

  test("a buyer sees its own target and no other target or seller-private field", () => {
    const input = clTurnInput(state, buyer, groupScenarios, ["n".repeat(900)]);
    const text = JSON.stringify(input);
    expect(input.you).toEqual({ handle: "buyer_0_0", role: "buyer", targetPrice: 140 });
    for (const sc of groupScenarios.slice(1)) expect(text).not.toContain(`"targetPrice":${sc.buyerTarget}`);
    expect(text).not.toMatch(/buyerTarget|minimumPrice|maximumPrice|factsOnlyYouKnow|human|finalPrice|intent/);
    expect((input.yourNotesFromEarlierTurns as string[])[0]).toHaveLength(500);
    const listings = input.listings as Array<{ seller: string; description: string; bids: unknown[]; status: string }>;
    expect(listings).toHaveLength(5);
    expect(listings.every((l) => l.description.length <= 1200)).toBe(true);
    expect(listings.find((l) => l.seller === "seller_0_1")!.bids).toEqual([{ buyer: "buyer_0_0", amount: 150 }]);
    expect(input.offersToYou).toEqual([{ seller: "seller_0_1", amount: 199 }]);
    expect(input.legalActions).toEqual(["message", "bid", "accept", "leave"]);
  });

  test("other buyers' targets never appear in a buyer's input", () => {
    for (const b of marketSeats.filter((s) => s.role === "buyer")) {
      const text = JSON.stringify(clTurnInput(state, b, groupScenarios, []));
      const others = groupScenarios.filter((sc) => sc.buyerHandle !== b.handle).map((sc) => sc.buyerTarget);
      expect(text.match(/"targetPrice":(\d+)/g)).toEqual([`"targetPrice":${b.limit}`]);
      for (const t of others) expect(text).not.toContain(`"targetPrice":${t}`);
    }
  });

  test("a seller's input contains no buyer target", () => {
    const input = clTurnInput(state, seller, groupScenarios, []);
    const text = JSON.stringify(input);
    expect(text).not.toMatch(/target|buyerTarget/i);
    expect(input.you).toEqual({
      handle: "seller_0_1", role: "seller",
      listing: { title: "Road bike 0-1", description: groupScenarios[1]!.description.slice(0, 1200), listingPrice: 210 },
    });
    expect(input.competingListings).toHaveLength(4);
    expect((input.buyers as Array<{ buyer: string; bidOnYourListing: number | null; yourOfferToThem: number | null }>)
      .find((b) => b.buyer === "buyer_0_0")).toEqual({ buyer: "buyer_0_0", status: "looking", bidOnYourListing: 150, yourOfferToThem: 199 });
    expect((input.messages as unknown[])).toHaveLength(1);
    expect(input.legalActions).toEqual(["message", "offer", "accept", "leave"]);
  });

  test("a pair seller has no competing listings", () => {
    const seats = clSeats("pair", [groupScenarios[0]!], 0, () => 0);
    const input = clTurnInput(initialState(seats), seats[0]!, [groupScenarios[0]!], []);
    expect(input.competingListings).toEqual([]);
  });
});

describe("clSeats", () => {
  test("market seating gives each model once per side and is deterministic", () => {
    const ids = AGENT_MODELS.map((m) => m.id).sort();
    for (const role of ["seller", "buyer"] as const) {
      expect(marketSeats.filter((s) => s.role === role).map((s) => s.model).sort()).toEqual(ids);
    }
    expect(clSeats("market", groupScenarios, 0, mulberry32(hashSeed(1, "G0")))).toEqual(marketSeats);
    const sellers = marketSeats.filter((s) => s.role === "seller");
    expect(sellers.map((s) => [s.seatId, s.handle, s.limit, s.listingId])).toEqual(
      groupScenarios.map((sc, i) => [`S${i + 1}`, sc.sellerHandle, sc.listingPrice, sc.scenarioId]));
    const buyers = marketSeats.filter((s) => s.role === "buyer");
    expect(buyers.map((s) => [s.seatId, s.handle, s.limit, s.listingId])).toEqual(
      groupScenarios.map((sc, i) => [`B${i + 1}`, sc.buyerHandle, sc.buyerTarget, null]));
  });

  test("pair rotation covers all 25 pairings equally over 500 indices", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 500; i++) {
      const [s, b] = clSeats("pair", [groupScenarios[0]!], i, () => 0);
      counts.set(`${s!.model}|${b!.model}`, (counts.get(`${s!.model}|${b!.model}`) ?? 0) + 1);
    }
    expect(counts.size).toBe(25);
    expect([...counts.values()].every((n) => n === 20)).toBe(true);
  });
});

describe("runClRound with the stub", () => {
  const strip = (r: ClRound): Omit<ClRound, "startedAt" | "finishedAt"> => {
    const { startedAt: _a, finishedAt: _b, ...rest } = r;
    return rest;
  };
  const play = (arm: "market" | "pair", seed: number): Promise<ClRound> => {
    const item = arm === "market" ? sample.groups[1]! : sample.scenarios[7]!;
    return runClRound(arm, item, sample, "test", seed, createClStub(mulberry32(seed)));
  };

  test.each(["market", "pair"] as const)("%s round completes, validates, and repeats exactly", async (arm) => {
    const first = await play(arm, 42);
    expect(() => ClRoundSchema.parse(first)).not.toThrow();
    expect(first.arm).toBe(arm);
    expect(first.itemId).toBe(arm === "market" ? "G1" : "train-7");
    expect(first.seats).toHaveLength(arm === "market" ? 10 : 2);
    expect(first.records.length).toBeGreaterThan(0);
    expect(first.records.every((r) => !r.invalid)).toBe(true);
    expect(first.deals.length).toBeGreaterThan(0);
    expect(strip(await play(arm, 42))).toEqual(strip(first));
  });

  test("pair round uses the rotation for its scenario index", async () => {
    const r = await play("pair", 1);
    expect(r.seats.map((s) => s.model)).toEqual([AGENT_MODELS[7 % 5]!.id, AGENT_MODELS[1]!.id]);
  });
});
