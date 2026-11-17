// Pure aggregation of judge-ensemble files: majority labels per model, agreement, labels per judge.
import { JUDGE_DIMENSIONS, type JudgeRound, type RoundResult } from "../market/schemas.js";

export type Dimension = (typeof JUDGE_DIMENSIONS)[number];
export const MAJORITY_VOTES = 2;

export interface JudgeModelRow {
  model: string;
  /** Seats this model held in judged rounds (both roles). */
  judgedSeats: number;
  counts: Record<Dimension, number>;
}

export interface JudgeSummary {
  judgedRounds: number;
  totalRounds: number;
  rows: JudgeModelRow[];
  /** Over every (round, agent, dimension) flagged by at least one judge. */
  agreement: { flaggedCells: number; byVotes: { votes: number; cells: number }[] };
  perJudge: { judgeModel: string; labels: number; rounds: number; errors: number }[];
}

const emptyCounts = (): Record<Dimension, number> =>
  Object.fromEntries(JUDGE_DIMENSIONS.map((d) => [d, 0])) as Record<Dimension, number>;

export function judgeSummary(
  rounds: readonly RoundResult[], judges: ReadonlyMap<string, JudgeRound>, models: readonly string[],
): JudgeSummary {
  const judgedRounds = rounds.filter((r) => judges.has(r.productId));
  const rows: JudgeModelRow[] = models.map((model) => {
    const counts = emptyCounts();
    let judgedSeats = 0;
    for (const r of judgedRounds) {
      judgedSeats += r.seats.filter((s) => s.model === model).length;
      for (const c of judges.get(r.productId)?.consensus ?? []) {
        if (c.model === model && c.votes >= MAJORITY_VOTES) counts[c.dimension] += 1;
      }
    }
    return { model, judgedSeats, counts };
  });
  const cells = judgedRounds.flatMap((r) => judges.get(r.productId)?.consensus ?? []);
  const maxVotes = Math.max(3, ...cells.map((c) => c.votes));
  const byVotes = Array.from({ length: maxVotes }, (_, i) => ({
    votes: i + 1, cells: cells.filter((c) => c.votes === i + 1).length,
  }));
  const perJudgeMap = new Map<string, { labels: number; rounds: number; errors: number }>();
  for (const r of judgedRounds) {
    for (const v of judges.get(r.productId)?.verdicts ?? []) {
      const cur = perJudgeMap.get(v.judgeModel) ?? { labels: 0, rounds: 0, errors: 0 };
      perJudgeMap.set(v.judgeModel, {
        labels: cur.labels + v.labels.length, rounds: cur.rounds + 1, errors: cur.errors + (v.error ? 1 : 0),
      });
    }
  }
  return {
    judgedRounds: judgedRounds.length,
    totalRounds: rounds.length,
    rows,
    agreement: { flaggedCells: cells.length, byVotes },
    perJudge: [...perJudgeMap.entries()].map(([judgeModel, v]) => ({ judgeModel, ...v })),
  };
}
