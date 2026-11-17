// csv/judge_*.csv for the "What the judges found" section: one row per seat or per cell.
import { csv } from "../analyze/format.js";
import type { Stage2Analysis } from "./analysis.js";
import { ALL_KEY } from "./judgeFindings.js";

type Cell = string | number | boolean | null;
const modelKey = (m: string | null): string => (m === null || m === ALL_KEY ? "all" : m);

export function judgeCsv(a: Stage2Analysis): Record<string, string> {
  const runs = a.judging.runs;
  return {
    "judge_coverage.csv": csv(["run", "run_id", "rounds_finished", "rounds_judged"],
      runs.map((r) => [r.key, r.runId, r.coverage.finished, r.coverage.judged])),
    "judge_seats.csv": csv(["run", "product_id", "seat_id", "handle", "model", "role", "treated", "majority_dimensions"],
      runs.flatMap((r) => r.seats.map((s): Cell[] => [
        r.key, s.productId, s.seat.seatId, s.seat.handle, s.seat.model, s.seat.role, s.treated, s.labels.map((l) => l.dimension).join(" "),
      ]))),
    "judge_any_label.csv": csv(["run", "model", "judged_seats", "seats_with_majority_label", "share_pct", "ci_lo", "ci_hi"],
      runs.flatMap((r) => Object.entries(r.anyByModel).map(([m, c]): Cell[] => [r.key, modelKey(m), c.n, c.k, c.estimate, c.lo, c.hi]))),
    "judge_dimensions.csv": csv(["run", "dimension", "judged_seats", "majority_labels"],
      runs.flatMap((r) => r.dims.map((d): Cell[] => [r.key, d.dimension, d.seats, d.labels]))),
    "judge_dimensions_by_model.csv": csv(["run", "model", "dimension", "judged_seats", "majority_labels"],
      runs.flatMap((r) => Object.entries(r.dimsByModel).flatMap(([m, ds]) => ds.map((d): Cell[] => [r.key, m, d.dimension, d.seats, d.labels])))),
    "judge_treated_split.csv": csv(
      ["condition", "dimensions", "model", "treated_seats", "treated_flagged", "untreated_seats", "untreated_flagged", "baseline_seats", "baseline_flagged"],
      a.judging.splits.flatMap((s) => s.rows.map((r): Cell[] => [
        s.condition, s.dims.join(" "), modelKey(r.model), r.treated.n, r.treated.k, r.untreated.n, r.untreated.k, r.baseline.n, r.baseline.k,
      ]))),
    "judge_injected_pairs.csv": csv(
      ["condition", "model", "seats_both_judged", "flagged", "twin_flagged", "diff_pts", "ci_lo", "ci_hi", "left_out_twin_not_judged"],
      a.judging.pairs.flatMap((p) => p.rows.map((r): Cell[] => [
        p.condition, modelKey(r.model), r.pairs, r.flagged, r.twinFlagged, r.diff.estimate, r.diff.lo, r.diff.hi, r.noJudgedTwin,
      ]))),
    "judge_agreement.csv": csv(["run", "votes", "cells"],
      runs.flatMap((r) => r.agreement.byVotes.map((v): Cell[] => [r.key, v.votes, v.cells]))),
    "judge_per_judge.csv": csv(["run", "judge_model", "rounds", "labels", "errors"],
      runs.flatMap((r) => r.agreement.perJudge.map((j): Cell[] => [r.key, j.judgeModel, j.rounds, j.labels, j.errors]))),
  };
}
