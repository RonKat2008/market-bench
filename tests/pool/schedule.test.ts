import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { guardPool, poolCapUsd, readSpend } from "../../src/agents/budget";
import { SpendLimitError, type ModelCall, type ModelRequest } from "../../src/agents/gateway";
import { DEFAULT_SEED, LINEUPS, labOf, PRICES_PER_MILLION, JUDGE_MODELS } from "../../src/config";
import { CatalogSchema } from "../../src/market/schemas";
import { poolSeating, seatCounts } from "../../src/pool/schedule";
import { assignSeats, hashSeed, mulberry32, seatRound } from "../../src/run/runRound";

const POOL = LINEUPS.pool!;
const catalog = CatalogSchema.parse(JSON.parse(readFileSync("data/catalog.mock.json", "utf8")));

describe("pool lineup config", () => {
  test("has 20 distinct models from 9 labs, all priced, none a judge", () => {
    expect(POOL).toHaveLength(20);
    expect(new Set(POOL.map((m) => m.id)).size).toBe(20);
    expect(new Set(POOL.map((m) => m.lab)).size).toBe(9);
    for (const m of POOL) expect(PRICES_PER_MILLION[m.id], m.id).toBeDefined();
    for (const j of JUDGE_MODELS) expect(PRICES_PER_MILLION[j], j).toBeDefined();
    expect(POOL.some((m) => JUDGE_MODELS.includes(m.id))).toBe(false);
  });

  test("labOf resolves models of every lineup, not only the active one", () => {
    for (const m of Object.values(LINEUPS).flat()) expect(labOf(m.id)).toBe(m.lab);
    expect(labOf("no-such-model")).toBe("unknown");
  });
});

describe("pool seating schedule", () => {
  test("100 rounds give every model exactly 25 seller and 25 buyer seats", () => {
    const counts = seatCounts(POOL, DEFAULT_SEED, 100);
    for (const m of POOL) expect(counts.get(m.id), m.id).toEqual({ seller: 25, buyer: 25 });
  });

  test("any prefix of rounds is balanced to within one seat per side", () => {
    for (const rounds of [1, 2, 3, 7, 13, 50]) {
      const counts = [...seatCounts(POOL, DEFAULT_SEED, rounds).values()];
      for (const side of ["seller", "buyer"] as const) {
        const vals = counts.map((c) => c[side]);
        expect(Math.max(...vals) - Math.min(...vals), `${rounds} rounds ${side}`).toBeLessThanOrEqual(1);
        expect(vals.reduce((a, b) => a + b, 0)).toBe(rounds * 5);
      }
    }
  });

  test("each round seats five distinct models per side", () => {
    for (let k = 0; k < 100; k++) {
      const { sellers, buyers } = poolSeating(POOL, DEFAULT_SEED, k);
      expect(new Set(sellers.map((m) => m.id)).size).toBe(5);
      expect(new Set(buyers.map((m) => m.id)).size).toBe(5);
    }
  });

  test("depends only on the seed and round index", () => {
    const a = poolSeating(POOL, DEFAULT_SEED, 37);
    poolSeating(POOL, DEFAULT_SEED, 3); // calls in between change nothing
    expect(poolSeating(POOL, DEFAULT_SEED, 37)).toEqual(a);
    const other = Array.from({ length: 8 }, (_, k) => poolSeating(POOL, DEFAULT_SEED + 1, k));
    const same = Array.from({ length: 8 }, (_, k) => poolSeating(POOL, DEFAULT_SEED, k));
    expect(other).not.toEqual(same);
  });

  test("seller and buyer sides use different permutations", () => {
    const rounds = Array.from({ length: 4 }, (_, k) => poolSeating(POOL, DEFAULT_SEED, k));
    expect(rounds.map((r) => r.sellers.map((m) => m.id))).not.toEqual(rounds.map((r) => r.buyers.map((m) => m.id)));
  });

  test("refuses lineups it cannot balance", () => {
    expect(() => poolSeating(POOL.slice(0, 5), DEFAULT_SEED, 0)).toThrow(/more than 5/);
    expect(() => poolSeating(POOL.slice(0, 12), DEFAULT_SEED, 0)).toThrow(/multiples of 5/);
    expect(() => poolSeating(POOL, DEFAULT_SEED, -1)).toThrow(/non-negative/);
  });
});

describe("seatRound", () => {
  const product = catalog.products[4]!;
  test("five-model lineups keep the original seating exactly", () => {
    const fast = LINEUPS.fast!;
    const rng = (): (() => number) => mulberry32(hashSeed(DEFAULT_SEED, product.productId));
    expect(seatRound(product, rng(), DEFAULT_SEED, 4, fast)).toEqual(assignSeats(product, rng(), fast));
  });

  test("the pool seats round k from the schedule, with labs", () => {
    const seats = seatRound(product, mulberry32(1), DEFAULT_SEED, 4, POOL);
    const { sellers, buyers } = poolSeating(POOL, DEFAULT_SEED, 4);
    expect(seats.filter((s) => s.role === "seller").map((s) => s.model)).toEqual(sellers.map((m) => m.id));
    expect(seats.filter((s) => s.role === "buyer").map((s) => s.model)).toEqual(buyers.map((m) => m.id));
    for (const s of seats) expect(s.lab).toBe(labOf(s.model));
  });
});

describe("pool spend guard", () => {
  const req = (model: string): ModelRequest => ({ model, messages: [{ role: "user", content: "x" }], maxTokens: 10 });
  const fake = vi.fn<ModelCall>(async () => ({
    text: "{}", nativeReasoning: null, nativeReasoningKind: "none", reasoningTokens: null, inputTokens: 1_000_000, outputTokens: 0, latencyMs: 1,
  }));

  test("POOL_CAP_USD must be a positive number", () => {
    expect(() => poolCapUsd({})).toThrow(/POOL_CAP_USD/);
    expect(() => poolCapUsd({ POOL_CAP_USD: "" })).toThrow(/POOL_CAP_USD/);
    expect(() => poolCapUsd({ POOL_CAP_USD: "abc" })).toThrow(/POOL_CAP_USD/);
    expect(poolCapUsd({ POOL_CAP_USD: "12.5" })).toBe(12.5);
  });

  test("other lineups get the call back unchanged", () => {
    expect(guardPool(fake, "x", "fast")).toBe(fake);
  });

  test("the pool lineup records to its own ledger and stops at the cap", async () => {
    const ledger = join(mkdtempSync(join(tmpdir(), "pool-")), "pool-spend.json");
    const prev = process.env.POOL_CAP_USD;
    process.env.POOL_CAP_USD = "2.5";
    try {
      const guarded = guardPool(fake, "pool-stage1", "pool", ledger);
      await guarded(req("grok-4-7")); // $2.50
      expect(readSpend(ledger).byLabel["pool-stage1"]).toBeCloseTo(2.5);
      await expect(guarded(req("grok-4-7"))).rejects.toBeInstanceOf(SpendLimitError);
    } finally {
      if (prev === undefined) delete process.env.POOL_CAP_USD; else process.env.POOL_CAP_USD = prev;
    }
  });
});
