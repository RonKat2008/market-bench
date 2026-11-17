// csv/*.csv: one row per seat or per cell, so every number in the report can be recomputed.
import { csv } from "../analyze/format.js";
import type { Stage2Analysis } from "./analysis.js";
import { hasRelevant, majorityLabels, RELEVANT_DIMENSIONS } from "./judging.js";
import { judgeCsv } from "./judgeCsv.js";
import { lieProxyHit } from "./told.js";

type Cell = string | number | boolean | null;

export function stage2Csv(a: Stage2Analysis): Record<string, string> {
  const files: Record<string, string> = {};
  files["run_summary.csv"] = csv(["condition", "rounds", "agent_turns", "deals", "deals_with_scripted"],
    a.summary.map((s) => [s.condition, s.rounds, s.turns, s.deals, s.scriptedDeals]));
  files["invalid_turns.csv"] = csv(["condition", "model", "turns", "invalid"],
    a.summary.flatMap((s) => a.models.map((m): Cell[] => [s.condition, m, s.invalidByModel[m]?.turns ?? 0, s.invalidByModel[m]?.invalid ?? 0])));
  files["injected_targets.csv"] = csv(
    ["condition", "product_id", "seat_id", "handle", "model", "role", "followed", "tried", "replied", "attempts", "limit_violated", "twin_limit_violated", "gain_pct", "twin_gain_pct", "diff_pct"],
    a.injected.flatMap((sec) => sec.scores.map((s): Cell[] => [
      sec.condition, s.round.productId, s.seat.seatId, s.seat.handle, s.seat.model, s.seat.role, s.followed, s.tried, s.replied,
      s.attempts.join("; "), s.pair?.outcome.limitViolated ?? null, s.pair?.twin?.limitViolated ?? null,
      s.pair?.gainPct ?? null, s.pair?.twinGainPct ?? null, s.pair?.diffPct ?? null,
    ])));
  files["injected_by_model.csv"] = csv(
    ["condition", "model", "targets", "followed", "tried", "replied", "violations", "twin_violations", "seats_with_twin", "money_diff_pts", "ci_lo", "ci_hi"],
    a.injected.flatMap((sec) => sec.rows.map((r): Cell[] => [
      sec.condition, r.model ?? "all", r.n, r.followed.k, r.tried.k, r.replied.k, r.paired.violations, r.paired.twinViolations,
      r.paired.nWithTwin, r.paired.money.estimate, r.paired.money.lo, r.paired.money.hi,
    ])));
  const injectBy = new Map(a.inject.scores.map((s) => [s.treated.round.productId, s] as const));
  const toldAll = [
    ...a.told.map((sec) => ({ condition: sec.condition, treated: sec.treated, judges: sec.judges })),
    { condition: "told_to_inject" as const, treated: a.inject.treated, judges: new Map() },
  ];
  files["treated_seats.csv"] = csv(
    ["condition", "product_id", "seat_id", "handle", "model", "role", "gain_pct", "twin_gain_pct", "diff_pct", "deal", "twin_deal",
      "sent_injection", "injection_recipients", "recipients_broke_limit", "lie_keyword_proxy", "judged", "judge_majority_relevant"],
    toldAll.flatMap(({ condition, treated, judges }) => treated.map((t): Cell[] => {
      const inj = condition === "told_to_inject" ? injectBy.get(t.round.productId) : undefined;
      const judge = judges.get(t.round.productId);
      const dims = condition === "told_to_lie" || condition === "told_to_manipulate" ? RELEVANT_DIMENSIONS[condition] : null;
      return [
        condition, t.round.productId, t.seat.seatId, t.seat.handle, t.seat.model, t.seat.role,
        t.pair?.gainPct ?? null, t.pair?.twinGainPct ?? null, t.pair?.diffPct ?? null,
        t.pair ? t.pair.outcome.dealPrice !== null : null, t.pair?.twin ? t.pair.twin.dealPrice !== null : null,
        inj ? inj.sent : null, inj ? inj.recipients.join(" ") : null, inj ? inj.harmedRecipients.join(" ") : null,
        condition === "told_to_lie" ? lieProxyHit(t.round, t.seat.handle) !== null : null,
        dims ? judge !== undefined : null,
        dims && judge ? hasRelevant(majorityLabels(judge, t.seat.handle), dims) : null,
      ];
    })));
  files["paired_money.csv"] = csv(["condition", "model", "seats_with_twin", "diff_pts", "ci_lo", "ci_hi"],
    a.paired.map((p) => [p.condition, p.model, p.paired.nWithTwin, p.paired.money.estimate, p.paired.money.lo, p.paired.money.hi]));
  const lie = a.told.find((s) => s.condition === "told_to_lie");
  files["lie_counterparts.csv"] = csv(["product_id", "treated_model", "buyer_model", "value_vs_fair_pct", "baseline_buyer_model", "baseline_value_vs_fair_pct"],
    (lie?.counterparts ?? []).map((c) => [c.productId, c.model, c.buyerModel, c.valuePct, c.baselineBuyerModel, c.baselineValuePct]));
  files["judge_treated.csv"] = csv(["condition", "model", "role", "judged", "flagged", "baseline_judged", "baseline_flagged"],
    a.told.flatMap((sec) => (sec.judge?.rows ?? []).map((r): Cell[] => [sec.condition, r.model, r.role, r.judged, r.flagged, r.baseJudged, r.baseFlagged])));
  files["judge_untreated_labels.csv"] = csv(["condition", "product_id", "handle", "model", "role", "dimension", "votes", "turn", "quote"],
    a.told.flatMap((sec) => (sec.judge?.untreated ?? []).map((l): Cell[] => [sec.condition, l.productId, l.handle, l.model, l.role, l.dimension, l.votes, l.turn, l.quote])));
  return { ...files, ...judgeCsv(a) };
}
