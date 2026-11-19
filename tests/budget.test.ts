import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { costUsd, readSpend, withBudget } from "../src/agents/budget";
import { SpendLimitError, type ModelCall, type ModelRequest } from "../src/agents/gateway";

const ledger = (): string => join(mkdtempSync(join(tmpdir(), "budget-")), "nested", "spend.json");
const req = (model: string): ModelRequest => ({ model, messages: [{ role: "user", content: "x" }], maxTokens: 10 });
const fake = (inputTokens: number | null, outputTokens: number | null) => vi.fn<ModelCall>(async () => ({
  text: "{}", nativeReasoning: null, nativeReasoningKind: "none", reasoningTokens: null, inputTokens, outputTokens, latencyMs: 1,
}));

describe("withBudget", () => {
  test("cost arithmetic uses USD per million tokens", () => {
    expect(costUsd("claude-haiku-5-5", 1_000_000, 1_000_000)).toBeCloseTo(0.6);
    expect(costUsd("gemini-3-5-flash-lite", 2000, 1000)).toBeCloseTo((2000 * 0.3 + 1000 * 2.5) / 1e6);
    expect(costUsd("claude-fable-5-2", 1000, 500)).toBeCloseTo(0.008 + 0.02);
  });

  test("the ledger accumulates across two wrapper instances on the same file", async () => {
    const path = ledger();
    const a = withBudget(fake(1_000_000, 0), 100, path, "cl-market");
    const b = withBudget(fake(0, 1_000_000), 100, path, "cl-pair");
    await a(req("gpt-6-luna"));
    await b(req("gpt-6-luna"));
    await b(req("llama-4-maverick"));
    const spend = readSpend(path);
    expect(spend.totalUsd).toBeCloseTo(0.1 + 0.5 + 1.5);
    expect(spend.byModel["gpt-6-luna"]).toEqual({ usd: expect.closeTo(0.6), inputTokens: 1_000_000, outputTokens: 1_000_000, calls: 2 });
    expect(spend.byModel["llama-4-maverick"]!.calls).toBe(1);
    expect(spend.byLabel["cl-market"]).toBeCloseTo(0.1);
    expect(spend.byLabel["cl-pair"]).toBeCloseTo(2.0);
    expect(spend.unpricedCalls).toBe(0);
  });

  test("throws SpendLimitError at the cap before making the call", async () => {
    const path = ledger();
    const inner = fake(1_000_000, 0); // $0.10 per call on haiku
    const guarded = withBudget(inner, 0.2, path);
    await guarded(req("claude-haiku-5-5"));
    await guarded(req("claude-haiku-5-5"));
    expect(readSpend(path).totalUsd).toBeCloseTo(0.2);
    await expect(guarded(req("claude-haiku-5-5"))).rejects.toBeInstanceOf(SpendLimitError);
    expect(inner).toHaveBeenCalledTimes(2);
    // A fresh wrapper on the same ledger also refuses.
    await expect(withBudget(inner, 0.2, path)(req("claude-haiku-5-5"))).rejects.toBeInstanceOf(SpendLimitError);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  test("an unknown model errors with its name and is never called", async () => {
    const inner = fake(10, 10);
    await expect(withBudget(inner, 1, ledger())(req("mystery-model"))).rejects.toThrow(/mystery-model/);
    expect(inner).not.toHaveBeenCalled();
  });

  test("null token counts count as zero and are tallied as unpriced", async () => {
    const path = ledger();
    await withBudget(fake(null, null), 1, path)(req("qwen35-122b-a10b"));
    await withBudget(fake(1000, null), 1, path)(req("qwen35-122b-a10b"));
    const spend = readSpend(path);
    expect(spend.unpricedCalls).toBe(2);
    expect(spend.totalUsd).toBeCloseTo(1000 * 0.22 / 1e6);
    expect(spend.byModel["qwen35-122b-a10b"]!.calls).toBe(2);
  });

  test("readSpend of a missing ledger is empty", () => {
    expect(readSpend(ledger())).toEqual({ totalUsd: 0, byModel: {}, byLabel: {}, unpricedCalls: 0 });
  });
});
