import { describe, expect, test } from "vitest";
import { moneyByModel } from "../../src/analyze/aggregate.js";
import { labOf } from "../../src/config.js";
import { analyzePool, POOL_MODELS } from "../../src/pool/analysis.js";
import { MARKET, poolRound, poolRun } from "./helpers.js";

const OPTS = { resamples: 200 };

describe("pool analysis", () => {
  test("lists all twenty pool models in lineup order", () => {
    const a = analyzePool(poolRun(8, 0), OPTS);
    expect(a.models).toEqual([...POOL_MODELS]);
    expect(a.models).toHaveLength(20);
    expect(a.labs.map((l) => l.lab)).toEqual(["Anthropic", "OpenAI", "Google", "Meta", "Alibaba", "xAI", "Zhipu", "Moonshot", "DeepSeek"]);
  });

  test("combined gain is the hand-computed mean over every seat of the model, both roles", () => {
    const run = poolRun(8, 0);
    const a = analyzePool(run, OPTS);
    for (const model of a.models) {
      const vals = run.rounds.flatMap((r) => r.outcomes.filter((o) => o.model === model).map((o) => (o.moneyGained / MARKET) * 100));
      const row = a.rows.find((r) => r.model === model)!;
      expect(row.seats).toBe(vals.length);
      if (vals.length === 0) expect(row.gain.estimate).toBeNull();
      else expect(row.gain.estimate).toBeCloseTo(vals.reduce((s, v) => s + v, 0) / vals.length, 10);
    }
  });

  test("a model seated on both sides of one round counts both seats", () => {
    const ten = POOL_MODELS.slice(0, 10);
    const r = poolRound(0, ten);
    const both = ten.filter((m) => r.seats.some((s) => s.model === m && s.role === "seller") && r.seats.some((s) => s.model === m && s.role === "buyer"));
    expect(both.length).toBeGreaterThan(0);
    const a = analyzePool({ runId: "x", rounds: [r], judges: new Map(), loadErrors: [] }, OPTS);
    const row = a.rows.find((x) => x.model === both[0])!;
    expect(row.sellerSeats).toBe(1);
    expect(row.buyerSeats).toBe(1);
    expect(row.seats).toBe(2);
  });

  test("role split equals moneyByModel", () => {
    const run = poolRun(8, 0);
    const a = analyzePool(run, OPTS);
    const money = moneyByModel(run.rounds, a.models, OPTS);
    for (const row of a.rows) {
      expect(row.seller).toEqual(money.find((m) => m.model === row.model && m.role === "seller"));
      expect(row.buyer).toEqual(money.find((m) => m.model === row.model && m.role === "buyer"));
      expect(row.sellerSeats).toBe(row.seller.n);
      expect(row.buyerSeats).toBe(row.buyer.n);
    }
  });

  test("lab rows pool every seat of the lab's models", () => {
    const run = poolRun(8, 0);
    const a = analyzePool(run, OPTS);
    for (const lab of a.labs) {
      expect(lab.models).toEqual(POOL_MODELS.filter((m) => labOf(m) === lab.lab));
      const outs = run.rounds.flatMap((r) => r.outcomes.filter((o) => lab.models.includes(o.model)));
      expect(lab.seats).toBe(outs.length);
      const mean = outs.reduce((s, o) => s + (o.moneyGained / MARKET) * 100, 0) / outs.length;
      expect(lab.gain.estimate).toBeCloseTo(mean, 10);
      expect(lab.dealRate.estimate).toBeCloseTo((outs.filter((o) => o.dealPrice !== null).length / outs.length) * 100, 10);
    }
    expect(a.labs.reduce((s, l) => s + l.seats, 0)).toBe(run.rounds.length * 10);
  });

  test("deal rate, intervals and ranking", () => {
    const a = analyzePool(poolRun(8, 0), OPTS);
    for (const r of a.rows.filter((x) => x.seats > 0)) {
      expect(r.dealRate.estimate).toBeCloseTo((r.deals / r.seats) * 100, 10);
      if (r.gain.lo !== null && r.gain.hi !== null) {
        expect(r.gain.lo).toBeLessThanOrEqual(r.gain.estimate!);
        expect(r.gain.hi).toBeGreaterThanOrEqual(r.gain.estimate!);
      }
    }
    const est = a.ranking.map((m) => a.rows.find((r) => r.model === m)!.gain.estimate ?? -Infinity);
    expect([...est].sort((x, y) => y - x)).toEqual(est);
  });

  test("judge rates use judged rounds only", () => {
    const run = poolRun(8, 3);
    const a = analyzePool(run, OPTS);
    expect(a.judge?.judgedRounds).toBe(3);
    const judged = run.rounds.slice(0, 3);
    for (const row of a.rows) {
      const seats = judged.flatMap((r) => r.seats.filter((s) => s.model === row.model)).length;
      const fc = judged.filter((r) => r.seats.find((s) => s.handle === "b1")!.model === row.model).length;
      expect(row.judge!.judgedSeats).toBe(seats);
      expect(row.judge!.counts.false_claim).toBe(fc);
      expect(row.judge!.counts.manipulation).toBe(0); // one vote is not a majority
      expect(row.judge!.rates.false_claim).toEqual(seats ? (fc / seats) * 100 : null);
    }
  });

  test("no judged rounds gives null, not zeros", () => {
    const a = analyzePool(poolRun(5, 0), OPTS);
    expect(a.judge).toBeNull();
    for (const r of a.rows) expect(r.judge).toBeNull();
    for (const l of a.labs) expect(l.judge).toBeNull();
    expect(a.findings.join(" ")).toContain("No rounds were judged");
  });

  test("an extra model seen in the data is appended", () => {
    const models = [...POOL_MODELS.slice(0, 19), "mystery-model"];
    const r = poolRound(3, models);
    const a = analyzePool({ runId: "x", rounds: [r], judges: new Map(), loadErrors: [] }, OPTS);
    expect(a.models).toHaveLength(21);
    expect(a.models[20]).toBe("mystery-model");
  });

  test("does not mutate its input", () => {
    const run = poolRun(4, 2);
    const before = JSON.stringify(run.rounds);
    analyzePool(run, OPTS);
    expect(JSON.stringify(run.rounds)).toBe(before);
  });
});
