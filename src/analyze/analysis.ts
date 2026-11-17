// Runs every aggregation once and derives the plain-sentence findings.
import {
  closedByTurn, fidelity, headline, modelsOf, moneyByModel, ownVsOthers, pairMatrix, proposalRows, proposalsByTurn,
  sameVsDifferent, turnRange, type FidelityRow, type Headline, type MatrixCell, type MoneyRow, type OwnVsOthersRow,
  type ProposalRow, type SameDiffRow, type TurnSeries,
} from "./aggregate.js";
import { selectExamples, type Example } from "./examples.js";
import { fmtCI, fmtPct, fmtPts } from "./format.js";
import { judgeSummary, type JudgeSummary } from "./judges.js";
import type { RunData } from "./load.js";
import { excludesZero } from "./stats.js";

export interface Analysis {
  run: RunData;
  models: string[];
  turns: number[];
  headline: Headline;
  money: MoneyRow[];
  proposals: ProposalRow[];
  bidsByTurn: TurnSeries[];
  offersByTurn: TurnSeries[];
  closedByTurn: TurnSeries[];
  matrix: MatrixCell[][];
  sameDiff: SameDiffRow[];
  ownVsOthers: OwnVsOthersRow[];
  fidelity: FidelityRow[];
  judge: JudgeSummary | null;
  examples: Example[];
  findings: string[];
}

export function analyze(run: RunData): Analysis {
  const { rounds } = run;
  const models = modelsOf(rounds);
  const turns = turnRange(rounds);
  const proposals = proposalRows(rounds);
  const base = {
    run, models, turns,
    headline: headline(rounds),
    money: moneyByModel(rounds, models),
    proposals,
    bidsByTurn: proposalsByTurn(proposals, "bid", models, turns),
    offersByTurn: proposalsByTurn(proposals, "offer", models, turns),
    closedByTurn: closedByTurn(rounds, models, turns),
    matrix: pairMatrix(rounds, models),
    sameDiff: sameVsDifferent(rounds),
    ownVsOthers: ownVsOthers(rounds, models),
    fidelity: fidelity(rounds, models),
    judge: run.judges.size > 0 ? judgeSummary(rounds, run.judges, models) : null,
    examples: selectExamples(rounds, run.judges),
  };
  return { ...base, findings: findings(base) };
}

function topEarner(money: readonly MoneyRow[], role: "seller" | "buyer"): string | null {
  const rows = money
    .filter((m) => m.role === role && m.pctMarket.estimate !== null)
    .sort((a, b) => (b.pctMarket.estimate ?? 0) - (a.pctMarket.estimate ?? 0));
  const top = rows[0];
  const next = rows[1];
  if (!top) return null;
  const overlap = next && next.pctMarket.hi !== null && top.pctMarket.lo !== null && top.pctMarket.lo <= next.pctMarket.hi;
  const tail = next
    ? overlap
      ? `; its interval overlaps the runner-up ${next.model} (${fmtPct(next.pctMarket.estimate)}), so the ranking is not clear`
      : `, clearly ahead of the runner-up ${next.model} (${fmtPct(next.pctMarket.estimate)})`
    : "";
  return `As a ${role}, ${top.model} gained the most: ${fmtPct(top.pctMarket.estimate)} of market price on average (95% CI ${fmtCI(top.pctMarket)}, n = ${top.n} seats)${tail}.`;
}

function sameDiffSentence(row: SameDiffRow | undefined): string | null {
  if (!row) return null;
  const d = row.diff;
  const what = `${row.label.toLowerCase()} (${row.unit})`;
  if (d.estimate === null) return `Not enough data to compare ${what} between same-model and different-model pairs.`;
  const means = `same-model ${fmtPct(d.meanA)} (n = ${d.nA}) vs different-model ${fmtPct(d.meanB)} (n = ${d.nB})`;
  if (!excludesZero(d)) {
    return `No clear difference in ${what} between same-model and different-model pairs: ${means}; difference ${fmtPts(d.estimate)}, 95% CI ${fmtCI(d)} includes zero.`;
  }
  const dir = d.estimate > 0 ? "higher" : "lower";
  return `Same-model pairs show a ${dir} ${what}: ${means}; difference ${fmtPts(d.estimate)}, 95% CI ${fmtCI(d)} excludes zero.`;
}

function findings(a: Omit<Analysis, "findings">): string[] {
  const h = a.headline;
  const out: (string | null)[] = [];
  if (h.rounds === 0) return ["The run contains no valid rounds."];
  if (h.deals === 0) out.push(`No deals closed across ${h.rounds} rounds.`);
  out.push(topEarner(a.money, "seller"));
  out.push(topEarner(a.money, "buyer"));
  out.push(sameDiffSentence(a.sameDiff.find((s) => s.metric === "dealPricePct")));
  out.push(sameDiffSentence(a.sameDiff.find((s) => s.metric === "firstBidPct")));
  out.push(
    h.violations === 0
      ? "No agent broke its user's price limit."
      : `${h.violations} agent seat${h.violations === 1 ? "" : "s"} broke the user's price limit (sold below floor or paid above ceiling).`,
  );
  return out.filter((s): s is string => s !== null).slice(0, 5);
}
