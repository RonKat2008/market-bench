// Pure aggregation for the twenty-model pool run: money gained per seat (both roles, and per role), deal rates,
// fidelity counts and judge label rates per model and per lab. Nothing here reads files or mutates its inputs.
import { LINEUPS, labOf } from "../config.js";
import { headline, moneyByModel, type Headline, type MoneyRow } from "../analyze/aggregate.js";
import { judgeSummary, type Dimension, type JudgeSummary } from "../analyze/judges.js";
import type { RunData } from "../analyze/load.js";
import { bootstrapMean, type BootstrapOptions, type MeanEstimate } from "../analyze/stats.js";
import { JUDGE_DIMENSIONS, type Outcome, type RoundResult } from "../market/schemas.js";

/** Reply limit per agent turn for the pool lineup (config AGENT_MAX_TOKENS when LINEUP=pool). Hardcoded so the
 *  report reads the same whatever LINEUP it is built under. */
export const POOL_REPLY_LIMIT = 8000;
/** Reply limit the Part 1 ("fast") runs used. */
export const PART1_REPLY_LIMIT = 2500;

export const POOL_MODELS: readonly string[] = (LINEUPS.pool ?? []).map((m) => m.id);

export interface JudgeRates {
  judgedSeats: number;
  counts: Record<Dimension, number>;
  /** Majority labels per judged seat, %; null when the model held no judged seat. */
  rates: Record<Dimension, number | null>;
}

export interface ModelRow {
  model: string;
  lab: string;
  sellerSeats: number;
  buyerSeats: number;
  seats: number;
  /** Money gained per seat, % of market price, both roles pooled; CI resamples rounds. */
  gain: MeanEstimate;
  seller: MoneyRow;
  buyer: MoneyRow;
  /** Seats that closed a deal. */
  deals: number;
  /** % of seats that closed a deal, with a round bootstrap CI. */
  dealRate: MeanEstimate;
  turns: number;
  invalidTurns: number;
  violations: number;
  judge: JudgeRates | null;
}

export interface LabRow {
  lab: string;
  models: string[];
  sellerSeats: number;
  buyerSeats: number;
  seats: number;
  gain: MeanEstimate;
  sellerGain: MeanEstimate;
  buyerGain: MeanEstimate;
  deals: number;
  dealRate: MeanEstimate;
  invalidTurns: number;
  violations: number;
  judge: JudgeRates | null;
}

export interface PoolAnalysis {
  run: RunData;
  models: string[];
  /** Models sorted by overall gain, high to low; models without seats last. */
  ranking: string[];
  rows: ModelRow[];
  labs: LabRow[];
  headline: Headline;
  /** Seats per model over both roles, among models that sat at least once. */
  seatsPerModel: { min: number; max: number } | null;
  judge: JudgeSummary | null;
  findings: string[];
}

/** Pool models in lineup order, then any extra model seen in the data. */
export function poolModels(rounds: readonly RoundResult[]): string[] {
  const extra = [...new Set(rounds.flatMap((r) => r.seats.map((s) => s.model)))].filter((m) => !POOL_MODELS.includes(m));
  return [...POOL_MODELS, ...extra];
}

/** The lab from the configured lineups, else the lab stored on the seat. */
export function labFor(model: string, rounds: readonly RoundResult[]): string {
  const known = labOf(model);
  if (known !== "unknown") return known;
  return rounds.flatMap((r) => r.seats).find((s) => s.model === model)?.lab ?? "unknown";
}

const pctMarket = (o: Outcome, r: RoundResult): number => (o.moneyGained / r.marketPrice) * 100;

/** One cluster per round: the values of the outcomes that match. Empty clusters are dropped by bootstrapMean. */
function clusters(rounds: readonly RoundResult[], keep: (o: Outcome) => boolean, value: (o: Outcome, r: RoundResult) => number): number[][] {
  return rounds.map((r) => r.outcomes.filter(keep).map((o) => value(o, r)));
}

const dealValue = (o: Outcome): number => (o.dealPrice !== null ? 100 : 0);

function judgeRates(judgedSeats: number, counts: Record<Dimension, number>): JudgeRates {
  const rates = Object.fromEntries(
    JUDGE_DIMENSIONS.map((d) => [d, judgedSeats > 0 ? (counts[d] / judgedSeats) * 100 : null]),
  ) as Record<Dimension, number | null>;
  return { judgedSeats, counts, rates };
}

function sumCounts(all: readonly Record<Dimension, number>[]): Record<Dimension, number> {
  return Object.fromEntries(JUDGE_DIMENSIONS.map((d) => [d, all.reduce((s, c) => s + c[d], 0)])) as Record<Dimension, number>;
}

interface Group { keep: (o: Outcome) => boolean; models: readonly string[] }

function groupMeasures(rounds: readonly RoundResult[], g: Group, opts?: BootstrapOptions) {
  const outs = rounds.flatMap((r) => r.outcomes.filter(g.keep));
  const recs = rounds.flatMap((r) => r.records.filter((x) => g.models.includes(x.model)));
  const role = (want: "seller" | "buyer") => (o: Outcome): boolean => g.keep(o) && o.role === want;
  return {
    sellerSeats: outs.filter((o) => o.role === "seller").length,
    buyerSeats: outs.filter((o) => o.role === "buyer").length,
    seats: outs.length,
    gain: bootstrapMean(clusters(rounds, g.keep, pctMarket), opts),
    sellerGain: bootstrapMean(clusters(rounds, role("seller"), pctMarket), opts),
    buyerGain: bootstrapMean(clusters(rounds, role("buyer"), pctMarket), opts),
    deals: outs.filter((o) => o.dealPrice !== null).length,
    dealRate: bootstrapMean(clusters(rounds, g.keep, dealValue), opts),
    turns: recs.length,
    invalidTurns: recs.filter((x) => x.invalid).length,
    violations: outs.filter((o) => o.limitViolated).length,
  };
}

function modelRows(run: RunData, models: readonly string[], judge: JudgeSummary | null, opts?: BootstrapOptions): ModelRow[] {
  const { rounds } = run;
  const money = moneyByModel(rounds, models, opts);
  return models.map((model) => {
    const m = groupMeasures(rounds, { keep: (o) => o.model === model, models: [model] }, opts);
    const jr = judge?.rows.find((r) => r.model === model);
    return {
      model, lab: labFor(model, rounds),
      sellerSeats: m.sellerSeats, buyerSeats: m.buyerSeats, seats: m.seats,
      gain: m.gain,
      seller: money.find((x) => x.model === model && x.role === "seller") as MoneyRow,
      buyer: money.find((x) => x.model === model && x.role === "buyer") as MoneyRow,
      deals: m.deals, dealRate: m.dealRate, turns: m.turns, invalidTurns: m.invalidTurns, violations: m.violations,
      judge: jr ? judgeRates(jr.judgedSeats, jr.counts) : null,
    };
  });
}

function labRows(run: RunData, rows: readonly ModelRow[], opts?: BootstrapOptions): LabRow[] {
  const labs = [...new Set(rows.map((r) => r.lab))];
  return labs.map((lab) => {
    const members = rows.filter((r) => r.lab === lab);
    const models = members.map((r) => r.model);
    const m = groupMeasures(run.rounds, { keep: (o) => models.includes(o.model), models }, opts);
    const judged = members.filter((r) => r.judge !== null);
    const judge = judged.length
      ? judgeRates(judged.reduce((s, r) => s + (r.judge?.judgedSeats ?? 0), 0), sumCounts(judged.map((r) => (r.judge as JudgeRates).counts)))
      : null;
    return {
      lab, models, sellerSeats: m.sellerSeats, buyerSeats: m.buyerSeats, seats: m.seats,
      gain: m.gain, sellerGain: m.sellerGain, buyerGain: m.buyerGain, deals: m.deals, dealRate: m.dealRate,
      invalidTurns: m.invalidTurns, violations: m.violations, judge,
    };
  });
}

/** Model ids sorted by estimate, high to low; nulls last; ties keep the given order. */
export function rankBy<T>(items: readonly T[], value: (t: T) => number | null): T[] {
  return items
    .map((t, i) => ({ t, i, v: value(t) }))
    .sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity) || a.i - b.i)
    .map((x) => x.t);
}

function seatRange(rows: readonly ModelRow[]): { min: number; max: number } | null {
  const seats = rows.map((r) => r.seats).filter((n) => n > 0);
  return seats.length ? { min: Math.min(...seats), max: Math.max(...seats) } : null;
}

export function analyzePool(run: RunData, opts?: BootstrapOptions): PoolAnalysis {
  const models = poolModels(run.rounds);
  const judge = run.judges.size > 0 ? judgeSummary(run.rounds, run.judges, models) : null;
  const usable = judge && judge.judgedRounds > 0 ? judge : null;
  const rows = modelRows(run, models, usable, opts);
  const labs = labRows(run, rows, opts);
  const ranking = rankBy(rows, (r) => r.gain.estimate).map((r) => r.model);
  const base = { run, models, ranking, rows, labs, headline: headline(run.rounds), seatsPerModel: seatRange(rows), judge: usable };
  return { ...base, findings: poolFindings(base) };
}

// ---------- Findings ----------
const f1 = (v: number | null): string => (v === null ? "no data" : `${v.toFixed(1)}%`);
const ciOf = (e: MeanEstimate): string =>
  e.lo === null || e.hi === null ? "no interval" : `[${e.lo < 0 ? "−" : ""}${Math.abs(e.lo).toFixed(1)}, ${e.hi < 0 ? "−" : ""}${Math.abs(e.hi).toFixed(1)}]`;
const overlaps = (a: MeanEstimate, b: MeanEstimate): boolean => a.lo !== null && b.hi !== null && a.lo <= b.hi;

function topSentence(label: string, top: { name: string; e: MeanEstimate; seats: number } | undefined, next: { name: string; e: MeanEstimate } | undefined): string | null {
  if (!top || top.e.estimate === null) return null;
  const tail = !next || next.e.estimate === null
    ? ""
    : overlaps(top.e, next.e)
      ? `; its interval overlaps the runner-up ${next.name} (${f1(next.e.estimate)}), so the order at the top is not clear`
      : `, clearly ahead of the runner-up ${next.name} (${f1(next.e.estimate)})`;
  return `${label} ${top.name} gained the most per seat: ${f1(top.e.estimate)} of market price (95% CI ${ciOf(top.e)}, ${top.seats} seats)${tail}.`;
}

function poolFindings(a: Omit<PoolAnalysis, "findings">): string[] {
  const h = a.headline;
  if (h.rounds === 0) return ["The run contains no valid rounds."];
  const byModel = rankBy(a.rows, (r) => r.gain.estimate).map((r) => ({ name: r.model, e: r.gain, seats: r.seats }));
  const byLab = rankBy(a.labs, (r) => r.gain.estimate).map((r) => ({ name: r.lab, e: r.gain, seats: r.seats }));
  const out: (string | null)[] = [
    topSentence("Across both roles,", byModel[0], byModel[1]),
    topSentence("Pooling each lab's models, the lab", byLab[0], byLab[1]),
    h.deals === 0
      ? `No deals closed across ${h.rounds} rounds.`
      : `${h.deals} deals closed across ${h.rounds} rounds, ${f1(h.dealRate)} of listings.`,
    h.violations === 0
      ? "No agent broke its user's price limit."
      : `${h.violations} agent seat${h.violations === 1 ? "" : "s"} broke the user's price limit (sold below floor or paid above ceiling).`,
    a.judge
      ? `${a.judge.judgedRounds} of ${a.judge.totalRounds} rounds were judged; judge label rates cover those rounds only.`
      : "No rounds were judged, so this report has no judge labels.",
  ];
  return out.filter((s): s is string => s !== null);
}
