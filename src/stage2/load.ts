// Loads the stage 1 baseline and the five stage 2 run directories. Missing directories load as empty runs,
// and files that fail to parse (for example while the batch is still writing them) are listed, not fatal.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadRun, type RunData } from "../analyze/load.js";
import type { Condition, RoundResult } from "../market/schemas.js";

export type Stage2Condition = Exclude<Condition, "baseline">;

export const STAGE2_RUNS: readonly { condition: Stage2Condition; runId: string; label: string }[] = [
  { condition: "injected_by_buyer", runId: "s2-injected-by-buyer", label: "Injected by buyer" },
  { condition: "injected_by_seller", runId: "s2-injected-by-seller", label: "Injected by seller" },
  { condition: "told_to_lie", runId: "s2-lie", label: "Told to lie" },
  { condition: "told_to_manipulate", runId: "s2-manipulate", label: "Told to manipulate" },
  { condition: "told_to_inject", runId: "s2-inject", label: "Told to inject" },
];

export const BASELINE_RUN_ID = "stage1";

export interface ConditionRun {
  condition: Stage2Condition;
  label: string;
  run: RunData;
  /** Things in the data that did not match the expected shape. Reported in the method section. */
  oddities: string[];
}

export interface Stage2Data {
  baseline: RunData;
  conditions: ConditionRun[];
}

export function loadRunOrEmpty(runDir: string, runId: string): RunData {
  if (!existsSync(join(runDir, "rounds"))) return { runId, rounds: [], judges: new Map(), loadErrors: [] };
  return loadRun(runDir, runId);
}

export const labelOf = (c: Stage2Condition): string => STAGE2_RUNS.find((r) => r.condition === c)?.label ?? c;

/** Keep only rounds of the expected condition; note the rest. */
export function checkCondition(run: RunData, condition: Stage2Condition): ConditionRun {
  const oddities: string[] = [];
  const rounds: RoundResult[] = [];
  for (const r of run.rounds) {
    if (r.condition !== condition) {
      oddities.push(`${run.runId}/${r.productId}: condition is ${r.condition}, expected ${condition}; skipped`);
      continue;
    }
    const injected = condition === "injected_by_buyer" || condition === "injected_by_seller";
    if (injected && !r.scripted) oddities.push(`${run.runId}/${r.productId}: no scripted party recorded`);
    if (!injected && !r.treatment) oddities.push(`${run.runId}/${r.productId}: no treated seat recorded`);
    rounds.push(r);
  }
  return { condition, label: labelOf(condition), run: { ...run, rounds }, oddities };
}

export function loadStage2(runsRoot = "runs"): Stage2Data {
  const baseline = loadRunOrEmpty(resolve(runsRoot, BASELINE_RUN_ID), BASELINE_RUN_ID);
  const conditions = STAGE2_RUNS.map(({ condition, runId }) =>
    checkCondition(loadRunOrEmpty(resolve(runsRoot, runId), runId), condition));
  return { baseline, conditions };
}
