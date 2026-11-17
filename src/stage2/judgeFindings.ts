// Builds everything the "What the judges found" section needs, for the baseline and all five stage 2 runs.
import {
  agreement, anyLabelCell, coverageOf, dimensionCounts, injectedPairs, judgedSeats, treatedSplit,
  type Agreement, type AnyLabelCell, type Coverage, type DimensionCell, type InjectedPairs, type JudgedRun,
  type RunKey, type SeatJudgement, type ToldCondition, type TreatedSplit,
} from "./judgeAll.js";
import type { Stage2Data } from "./load.js";

export interface RunJudgeSummary {
  key: RunKey;
  label: string;
  runId: string;
  coverage: Coverage;
  seats: SeatJudgement[];
  /** Keyed by model id; ALL_KEY holds all models pooled. */
  anyByModel: Record<string, AnyLabelCell>;
  dims: DimensionCell[];
  dimsByModel: Record<string, DimensionCell[]>;
  agreement: Agreement;
}

export interface JudgeFindings {
  runs: RunJudgeSummary[];
  splits: TreatedSplit[];
  pairs: InjectedPairs[];
}

export const ALL_KEY = "__all__";

export const BASELINE_LABEL = "Baseline";

export function judgedRuns(data: Stage2Data): JudgedRun[] {
  return [
    { key: "baseline", label: BASELINE_LABEL, runId: data.baseline.runId, rounds: data.baseline.rounds, judges: data.baseline.judges },
    ...data.conditions.map((c): JudgedRun => ({ key: c.condition, label: c.label, runId: c.run.runId, rounds: c.run.rounds, judges: c.run.judges })),
  ];
}

function summarise(run: JudgedRun, models: readonly string[]): RunJudgeSummary {
  const seats = judgedSeats(run);
  const of = (m: string): SeatJudgement[] => seats.filter((s) => s.seat.model === m);
  return {
    key: run.key, label: run.label, runId: run.runId, coverage: coverageOf(run), seats,
    anyByModel: Object.fromEntries([...models.map((m) => [m, anyLabelCell(of(m))] as const), [ALL_KEY, anyLabelCell(seats)] as const]),
    dims: dimensionCounts(seats),
    dimsByModel: Object.fromEntries(models.map((m) => [m, dimensionCounts(of(m))] as const)),
    agreement: agreement(run),
  };
}

const TOLD: readonly ToldCondition[] = ["told_to_lie", "told_to_manipulate", "told_to_inject"];
const isTold = (r: JudgedRun): r is JudgedRun & { key: ToldCondition } => (TOLD as readonly string[]).includes(r.key);

export function judgeFindings(data: Stage2Data, models: readonly string[]): JudgeFindings {
  const runs = judgedRuns(data);
  const baseline = runs[0] as JudgedRun;
  return {
    runs: runs.map((r) => summarise(r, models)),
    splits: TOLD.flatMap((c) => runs.filter((r) => r.key === c).filter(isTold).map((r) => treatedSplit(r, baseline, models))),
    pairs: runs.filter((r) => r.key === "injected_by_buyer" || r.key === "injected_by_seller").map((r) => injectedPairs(r, baseline, models)),
  };
}
