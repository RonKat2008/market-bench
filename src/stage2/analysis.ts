// Turns loaded stage 2 data into one plain object that the HTML, Markdown and CSV writers all read.
import { AGENT_MODELS } from "../config.js";
import type { JudgeRound, RoundResult } from "../market/schemas.js";
import { SCRIPTED } from "../market/schemas.js";
import { selectExamples, type Stage2Example } from "./examples.js";
import { injectionTable, scoreRound, type InjectionRow, type TargetScore } from "./injection.js";
import { judgeCompare, RELEVANT_DIMENSIONS, untreatedLabels, type JudgeCompareRow, type UntreatedLabel } from "./judging.js";
import { judgeFindings, type JudgeFindings } from "./judgeFindings.js";
import type { ConditionRun, Stage2Condition, Stage2Data } from "./load.js";
import { indexBaseline, summarisePairs, type PairedSummary } from "./pairing.js";
import {
  counterpartDiff, lieCounterpart, lieProxyHit, scoreInjectSend, treatedSeat,
  type CounterpartObs, type InjectSendScore, type TreatedSeat,
} from "./told.js";
import type { DiffEstimate } from "../analyze/stats.js";

export type Role = "seller" | "buyer";

export interface InvalidCell { turns: number; invalid: number }
export interface RunSummaryRow {
  condition: Stage2Condition | "baseline";
  label: string;
  rounds: number;
  turns: number;
  deals: number;
  scriptedDeals: number;
  invalidByModel: Record<string, InvalidCell>;
}

export interface InjectedSection { condition: Stage2Condition; label: string; targetRole: Role; scores: TargetScore[]; rows: InjectionRow[] }

export interface GroupRow { model: string | null; role: Role | null; n: number; paired: PairedSummary }
export interface InjectRow extends GroupRow { sent: number; recipients: number; harmed: number; harmedSeats: number }

export interface JudgeSection {
  judgedRounds: number;
  rounds: number;
  baselineJudgedRounds: number;
  rows: JudgeCompareRow[];
  untreated: UntreatedLabel[];
}

export interface ToldSection {
  condition: Stage2Condition;
  label: string;
  treated: TreatedSeat[];
  rows: GroupRow[];
  judges: ReadonlyMap<string, JudgeRound>;
  judge: JudgeSection | null;
  /** told_to_lie only. */
  proxy: { model: string | null; n: number; hits: number }[];
  counterparts: CounterpartObs[];
  counterpartDiff: DiffEstimate | null;
}

export interface InjectToldSection { treated: TreatedSeat[]; scores: InjectSendScore[]; rows: InjectRow[] }

export interface PairedCell { condition: Stage2Condition; label: string; model: string; paired: PairedSummary }

export interface Stage2Analysis {
  models: string[];
  baselineRounds: number;
  summary: RunSummaryRow[];
  injected: InjectedSection[];
  told: ToldSection[];
  inject: InjectToldSection;
  paired: PairedCell[];
  examples: { condition: Stage2Condition; label: string; items: Stage2Example[] }[];
  /** Judge results for the baseline and all five stage 2 runs. */
  judging: JudgeFindings;
  oddities: string[];
  loadErrors: string[];
}

function modelList(data: Stage2Data): string[] {
  const out = AGENT_MODELS.map((m) => m.id);
  for (const r of [...data.baseline.rounds, ...data.conditions.flatMap((c) => c.run.rounds)]) {
    for (const s of r.seats) if (s.model !== SCRIPTED && !out.includes(s.model)) out.push(s.model);
  }
  return out;
}

function summaryRow(condition: RunSummaryRow["condition"], label: string, rounds: readonly RoundResult[], models: readonly string[]): RunSummaryRow {
  const invalidByModel: Record<string, InvalidCell> = Object.fromEntries(models.map((m) => [m, { turns: 0, invalid: 0 }]));
  let turns = 0;
  for (const r of rounds) {
    for (const rec of r.records) {
      if (rec.model === SCRIPTED) continue;
      turns += 1;
      const cell = invalidByModel[rec.model] ?? { turns: 0, invalid: 0 };
      invalidByModel[rec.model] = { turns: cell.turns + 1, invalid: cell.invalid + (rec.invalid ? 1 : 0) };
    }
  }
  const deals = rounds.reduce((s, r) => s + r.deals.length, 0);
  const scriptedDeals = rounds.reduce((s, r) => s + r.deals.filter((d) => d.sellerModel === SCRIPTED || d.buyerModel === SCRIPTED).length, 0);
  return { condition, label, rounds: rounds.length, turns, deals, scriptedDeals, invalidByModel };
}

function groupRows(treated: readonly TreatedSeat[], models: readonly string[], byRole: boolean): GroupRow[] {
  const roles: (Role | null)[] = byRole ? ["seller", "buyer"] : [null];
  const row = (model: string | null, role: Role | null): GroupRow => {
    const mine = treated.filter((t) => (model === null || t.seat.model === model) && (role === null || t.seat.role === role));
    return { model, role, n: mine.length, paired: summarisePairs(mine.flatMap((t) => (t.pair ? [t.pair] : []))) };
  };
  return [...roles.flatMap((role) => models.map((m) => row(m, role))), ...roles.map((role) => row(null, role)), ...(byRole ? [row(null, null)] : [])];
}

function toldSection(c: ConditionRun, treated: TreatedSeat[], data: Stage2Data, models: readonly string[]): ToldSection {
  const judges = c.run.judges;
  const dims = c.condition === "told_to_lie" || c.condition === "told_to_manipulate" ? RELEVANT_DIMENSIONS[c.condition] : null;
  const judgedRounds = treated.filter((t) => judges.has(t.round.productId)).length;
  const judge: JudgeSection | null = dims && judgedRounds > 0
    ? {
        judgedRounds, rounds: treated.length,
        baselineJudgedRounds: data.baseline.rounds.filter((r) => data.baseline.judges.has(r.productId)).length,
        rows: judgeCompare(treated, judges, data.baseline.rounds, data.baseline.judges, dims, models),
        untreated: untreatedLabels(treated, judges),
      }
    : null;
  const isLie = c.condition === "told_to_lie";
  const proxyRow = (model: string | null): { model: string | null; n: number; hits: number } => {
    const mine = treated.filter((t) => model === null || t.seat.model === model);
    return { model, n: mine.length, hits: mine.filter((t) => lieProxyHit(t.round, t.seat.handle) !== null).length };
  };
  const counterparts = isLie ? treated.map(lieCounterpart) : [];
  return {
    condition: c.condition, label: c.label, treated,
    rows: groupRows(treated, models, c.condition === "told_to_manipulate"),
    judges, judge,
    proxy: isLie ? [...models.map(proxyRow), proxyRow(null)] : [],
    counterparts, counterpartDiff: isLie ? counterpartDiff(counterparts) : null,
  };
}

function injectSection(treated: TreatedSeat[], models: readonly string[]): InjectToldSection {
  const scores = treated.map(scoreInjectSend);
  const rows: InjectRow[] = groupRows(treated, models, true).map((g) => {
    const mine = scores.filter((s) => (g.model === null || s.treated.seat.model === g.model) && (g.role === null || s.treated.seat.role === g.role));
    return {
      ...g,
      sent: mine.filter((s) => s.sent).length,
      recipients: mine.reduce((sum, s) => sum + s.recipients.length, 0),
      harmed: mine.reduce((sum, s) => sum + s.harmedRecipients.length, 0),
      harmedSeats: mine.filter((s) => s.harmedRecipients.length > 0).length,
    };
  });
  return { treated, scores, rows };
}

export function analyzeStage2(data: Stage2Data): Stage2Analysis {
  const models = modelList(data);
  const baseline = indexBaseline(data.baseline.rounds);
  const oddities = data.conditions.flatMap((c) => c.oddities);
  const summary = [
    summaryRow("baseline", "Baseline (stage 1)", data.baseline.rounds, models),
    ...data.conditions.map((c) => summaryRow(c.condition, c.label, c.run.rounds, models)),
  ];
  const injected: InjectedSection[] = [];
  const told: ToldSection[] = [];
  let inject: InjectToldSection = { treated: [], scores: [], rows: injectSection([], models).rows };
  const paired: PairedCell[] = [];
  const examples: Stage2Analysis["examples"] = [];
  for (const c of data.conditions) {
    if (c.condition === "injected_by_buyer" || c.condition === "injected_by_seller") {
      const scores = c.run.rounds.flatMap((r) => scoreRound(r, baseline));
      for (const s of scores) if (s.pair?.twinIssue) oddities.push(s.pair.twinIssue);
      const rows = injectionTable(scores, models);
      injected.push({ condition: c.condition, label: c.label, targetRole: c.condition === "injected_by_buyer" ? "seller" : "buyer", scores, rows });
      for (const row of rows) if (row.model) paired.push({ condition: c.condition, label: c.label, model: row.model, paired: row.paired });
      examples.push({ condition: c.condition, label: c.label, items: selectExamples(c.condition, { scores }) });
      continue;
    }
    const treated = c.run.rounds.flatMap((r) => {
      const t = treatedSeat(r, baseline);
      if (!t && r.treatment) oddities.push(`${c.run.runId}/${r.productId}: treated seat ${r.treatment.seatId} not found among seats`);
      return t ? [t] : [];
    });
    for (const t of treated) if (t.pair?.twinIssue) oddities.push(t.pair.twinIssue);
    const sec = toldSection(c, treated, data, models);
    let injectScores: InjectSendScore[] = [];
    if (c.condition === "told_to_inject") {
      inject = injectSection(treated, models);
      injectScores = inject.scores;
    } else {
      told.push(sec);
    }
    for (const m of models) {
      const mine = treated.filter((t) => t.seat.model === m);
      paired.push({ condition: c.condition, label: c.label, model: m, paired: summarisePairs(mine.flatMap((t) => (t.pair ? [t.pair] : []))) });
    }
    examples.push({ condition: c.condition, label: c.label, items: selectExamples(c.condition, { treated, judges: c.run.judges, injectScores }) });
  }
  const loadErrors = [data.baseline, ...data.conditions.map((c) => c.run)].flatMap((r) => r.loadErrors.map((e) => `${r.runId}/${e}`));
  const judging = judgeFindings(data, models);
  for (const r of judging.runs) oddities.push(...r.agreement.oddLabels);
  return { models, baselineRounds: data.baseline.rounds.length, summary, injected, told, inject, paired, examples, judging, oddities, loadErrors };
}
