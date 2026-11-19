// Part 3 analysis: humans vs agents one-on-one vs agents in a five-by-five market, on the same 500 Craigslist ads.
// Everything here is pure except `loadClData`. Intervals are 95% percentile bootstraps over whole market groups.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_MODELS } from "../config";
import { bootstrapCI, mulberry32, type BootstrapOptions } from "../analyze/stats";
import {
  dimsFor, flagged, judgedParties, judgeErrors, judgeExamples, MAJORITY,
  type DimOrAny, type JudgedParty, type JudgeExample,
} from "./report/judged";
import { humanUnits, marketUnits, pairUnits, type Role, type Unit } from "./report/units";
import {
  CL_DIMENSIONS, CL_JUDGES_DIR, CL_RUNS, ClJudgedSchema, ClRoundSchema, SAMPLE_PATH, SampleSchema,
  type ClJudged, type ClRound, type ClSource, type Sample,
} from "./types";

export type { Unit, Role, JudgedParty, JudgeExample, DimOrAny };
export { humanUnits, marketUnits, pairUnits, judgedParties, flagged, judgeExamples };

export interface ClData { sample: Sample; pairRounds: ClRound[]; marketRounds: ClRound[]; judged: ClJudged[]; loadErrors: string[] }

/** Reads the sample, every finished round and every judge file. Unreadable files (maybe still being written) are listed, not fatal. */
export function loadClData(runsRoot = "runs", samplePath = SAMPLE_PATH): ClData {
  const sample = SampleSchema.parse(JSON.parse(readFileSync(samplePath, "utf8")));
  const loadErrors: string[] = [];
  const readDir = <T>(dir: string, parse: (raw: unknown) => T): T[] => {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().flatMap((f) => {
      try {
        return [parse(JSON.parse(readFileSync(join(dir, f), "utf8")))];
      } catch (error) {
        loadErrors.push(`${join(dir, f)}: ${error instanceof Error ? error.message.slice(0, 160) : String(error)}`);
        return [];
      }
    });
  };
  const rounds = (arm: "pair" | "market"): ClRound[] => readDir(join(runsRoot, CL_RUNS[arm], "rounds"), (r) => ClRoundSchema.parse(r));
  const judged = (["human", "pair", "market"] as const).flatMap((s) => readDir(join(runsRoot, CL_JUDGES_DIR, s), (r) => ClJudgedSchema.parse(r)));
  return { sample, pairRounds: rounds("pair"), marketRounds: rounds("market"), judged, loadErrors };
}

// ---------- Estimates ----------

export interface Est { estimate: number | null; lo: number | null; hi: number | null; n: number }
export const EMPTY: Est = { estimate: null, lo: null, hi: null, n: 0 };
export interface Obs { groupId: string; values: readonly number[] }
/** Below this many groups with data, no interval is given: a percentile bootstrap over so few groups is not usable. */
export const MIN_GROUPS = 5;

interface SumCluster { s: number; n: number }
const sumUp = (cs: readonly SumCluster[]): SumCluster => cs.reduce((t, c) => ({ s: t.s + c.s, n: t.n + c.n }), { s: 0, n: 0 });

function byGroup(obs: readonly Obs[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const o of obs) m.set(o.groupId, [...(m.get(o.groupId) ?? []), ...o.values]);
  return m;
}

/** Pooled mean of all values, with a bootstrap that resamples whole groups. n is the number of values. */
export function groupMean(obs: readonly Obs[], opts: BootstrapOptions = {}): Est {
  const clusters = [...byGroup(obs).entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => ({ s: v.reduce((x, y) => x + y, 0), n: v.length })).filter((c) => c.n > 0);
  const total = sumUp(clusters);
  if (total.n === 0) return EMPTY;
  if (clusters.length < MIN_GROUPS) return { estimate: total.s / total.n, lo: null, hi: null, n: total.n };
  const ci = bootstrapCI(clusters, (cs) => { const t = sumUp(cs); return t.n ? t.s / t.n : null; }, opts);
  return { ...ci, n: total.n };
}

interface DiffCluster { sa: number; na: number; sb: number; nb: number }
export interface DiffEst extends Est { meanA: number | null; meanB: number | null }

/** Mean of A minus mean of B, both pooled; groups are resampled together. */
export function groupDiff(a: readonly Obs[], b: readonly Obs[], opts: BootstrapOptions = {}): DiffEst {
  const ga = byGroup(a), gb = byGroup(b);
  const ids = [...new Set([...ga.keys(), ...gb.keys()])].sort();
  const clusters: DiffCluster[] = ids.map((id) => {
    const va = ga.get(id) ?? [], vb = gb.get(id) ?? [];
    return { sa: va.reduce((x, y) => x + y, 0), na: va.length, sb: vb.reduce((x, y) => x + y, 0), nb: vb.length };
  }).filter((c) => c.na + c.nb > 0);
  const stat = (cs: readonly DiffCluster[]): number | null => {
    const t = cs.reduce((x, c) => ({ sa: x.sa + c.sa, na: x.na + c.na, sb: x.sb + c.sb, nb: x.nb + c.nb }), { sa: 0, na: 0, sb: 0, nb: 0 });
    return t.na && t.nb ? t.sa / t.na - t.sb / t.nb : null;
  };
  const t = clusters.reduce((x, c) => ({ sa: x.sa + c.sa, na: x.na + c.na, sb: x.sb + c.sb, nb: x.nb + c.nb }), { sa: 0, na: 0, sb: 0, nb: 0 });
  const meanA = t.na ? t.sa / t.na : null, meanB = t.nb ? t.sb / t.nb : null;
  if (meanA === null || meanB === null) return { ...EMPTY, n: Math.min(t.na, t.nb), meanA, meanB };
  if (clusters.length < MIN_GROUPS) return { estimate: meanA - meanB, lo: null, hi: null, n: Math.min(t.na, t.nb), meanA, meanB };
  return { ...bootstrapCI(clusters, stat, opts), n: Math.min(t.na, t.nb), meanA, meanB };
}

// ---------- Measures ----------

export type MeasureKey = "deal" | "priceOverList" | "sellerShare" | "priceOverTarget" | "firstOffer" | "messages" | "wordsPerMessage";
export const MEASURE_KEYS: readonly MeasureKey[] = ["deal", "priceOverList", "sellerShare", "priceOverTarget", "firstOffer", "messages", "wordsPerMessage"];
const one = (v: number | null): number[] => (v === null || !Number.isFinite(v) ? [] : [v]);

/** Values a unit contributes to a measure. */
export function unitValues(u: Unit, key: MeasureKey): number[] {
  switch (key) {
    case "deal": return [u.deal ? 1 : 0];
    case "priceOverList": return one(u.priceOverList);
    case "sellerShare": return one(u.sellerShare);
    case "priceOverTarget": return one(u.priceOverTarget);
    case "firstOffer": return one(u.firstOfferOverList);
    case "messages": return [u.messageWords.length];
    case "wordsPerMessage": return u.messageWords;
  }
}

/** Which seats a headline measure is counted on, so every deal or scenario counts once. */
export const HEADLINE_ROLE: Record<MeasureKey, Role | null> = {
  deal: "seller", priceOverList: "seller", sellerShare: "seller", priceOverTarget: "buyer", firstOffer: "buyer", messages: null, wordsPerMessage: null,
};

export const measure = (units: readonly Unit[], key: MeasureKey, opts: BootstrapOptions = {}): Est =>
  groupMean(units.map((u) => ({ groupId: u.groupId, values: unitValues(u, key) })), opts);

const allMeasures = (units: readonly Unit[], opts: BootstrapOptions): Record<MeasureKey, Est> =>
  Object.fromEntries(MEASURE_KEYS.map((k) => [k, measure(units, k, opts)])) as Record<MeasureKey, Est>;

// ---------- Paired comparisons on the same ads ----------

export type PairedKey = "deal" | "priceOverList" | "sellerShare";
export const PAIRED_KEYS: readonly PairedKey[] = ["deal", "priceOverList", "sellerShare"];
export const COMPARISONS: readonly [ClSource, ClSource][] = [["pair", "human"], ["market", "human"], ["market", "pair"]];
export interface PairedRow { a: ClSource; b: ClSource; key: PairedKey; diff: DiffEst }

/** Per scenario, the seller seat's view: one value per ad and source. Only scenarios present in both sources count;
 *  price measures need a deal in both. */
export function pairedDiff(units: readonly Unit[], a: ClSource, b: ClSource, key: PairedKey, opts: BootstrapOptions = {}): DiffEst {
  const sellers = (s: ClSource): Map<string, Unit> => new Map(units.filter((u) => u.source === s && u.role === "seller").map((u) => [u.scenarioId, u]));
  const ua = sellers(a), ub = sellers(b);
  const shared = [...ua.keys()].filter((id) => ub.has(id)).sort();
  const va: Obs[] = [], vb: Obs[] = [];
  for (const id of shared) {
    const x = unitValues(ua.get(id)!, key), y = unitValues(ub.get(id)!, key);
    if (!x.length || !y.length) continue;
    va.push({ groupId: ua.get(id)!.groupId, values: x });
    vb.push({ groupId: ub.get(id)!.groupId, values: y });
  }
  return groupDiff(va, vb, opts);
}

// ---------- Whole analysis ----------

export interface ModelRow { source: "pair" | "market"; model: string; role: Role; est: Record<MeasureKey, Est> }
export interface JudgeRow { source: ClSource; role: Role; model: string | null; n: number; counts: Record<DimOrAny, number>; anyOne: number; any: Est }
export interface ClAnalysis {
  models: string[];
  categories: string[];
  coverage: { scenarios: number; groups: number; pairRounds: number; marketRounds: number; judged: Record<ClSource, number>; judgedParties: Record<ClSource, number> };
  units: Unit[];
  headline: Record<MeasureKey, Record<ClSource, Est>>;
  humanByRole: { role: Role; est: Record<MeasureKey, Est> }[];
  perModel: ModelRow[];
  paired: PairedRow[];
  /** Market buyers with a deal, and how many bought an ad from another scenario than their own. */
  otherAd: { model: string | null; bought: number; other: number; rate: Est }[];
  category: { category: string; source: ClSource; deal: Est; priceOverList: Est }[];
  invalid: { source: "pair" | "market"; model: string; turns: number; invalid: number }[];
  judgeParties: JudgedParty[];
  judgeRates: JudgeRow[];
  judgeByModel: JudgeRow[];
  judgeExamples: JudgeExample[];
  judgeErrors: ReturnType<typeof judgeErrors>;
  /** Scenarios for the side-by-side examples, one per category. */
  sideBySide: string[];
  notes: string[];
  loadErrors: string[];
  data: ClData;
}

export const SIDE_SEED = 20261119;
const ROLES: readonly Role[] = ["seller", "buyer"];
const SOURCES: readonly ClSource[] = ["human", "pair", "market"];

function judgeRow(parties: readonly JudgedParty[], source: ClSource, role: Role, model: string | null, opts: BootstrapOptions): JudgeRow {
  const ps = parties.filter((p) => p.source === source && p.role === role && (model === null || p.model === model));
  const counts = Object.fromEntries([...CL_DIMENSIONS, "any"].map((d) => [d, ps.filter((p) => flagged(p, d as DimOrAny)).length])) as Record<DimOrAny, number>;
  const any = groupMean(ps.map((p) => ({ groupId: p.groupId, values: [flagged(p, "any") ? 1 : 0] })), opts);
  return { source, role, model, n: ps.length, counts, anyOne: ps.filter((p) => flagged(p, "any", 1)).length, any };
}

function pickSideBySide(sample: Sample, pairIds: ReadonlySet<string>, categories: readonly string[]): string[] {
  return categories.flatMap((cat, i) => {
    const pool = sample.scenarios.filter((s) => s.category === cat && pairIds.has(s.scenarioId)).map((s) => s.scenarioId).sort();
    if (!pool.length) return [];
    return [pool[Math.floor(mulberry32(SIDE_SEED + i)() * pool.length)]!];
  });
}

export function analyzeCl(data: ClData, opts: BootstrapOptions = {}): ClAnalysis {
  const { sample } = data;
  const notes: string[] = [];
  const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));
  const groupOf = new Map(sample.scenarios.map((s) => [s.scenarioId, s.groupId]));
  const pairRounds = data.pairRounds.filter((r) => byId.has(r.itemId) || (notes.push(`pair round ${r.itemId} is not in the sample; dropped`), false));
  const units: Unit[] = [
    ...sample.scenarios.flatMap(humanUnits),
    ...pairRounds.flatMap((r) => pairUnits(r, byId.get(r.itemId)!, notes)),
    ...data.marketRounds.flatMap((r) => marketUnits(r, r.scenarioIds.flatMap((id) => byId.get(id) ?? []), notes)),
  ];
  const seen = new Set(units.flatMap((u) => (u.model ? [u.model] : [])));
  const models = [...AGENT_MODELS.map((m) => m.id).filter((m) => seen.has(m)), ...[...seen].filter((m) => !AGENT_MODELS.some((x) => x.id === m)).sort()];
  const categories = [...new Set(sample.scenarios.map((s) => s.category))].sort();
  const of = (source: ClSource, role: Role | null): Unit[] => units.filter((u) => u.source === source && (role === null || u.role === role));

  const headline = Object.fromEntries(MEASURE_KEYS.map((k) => [k, Object.fromEntries(SOURCES.map((s) => [s, measure(of(s, HEADLINE_ROLE[k]), k, opts)]))])) as ClAnalysis["headline"];
  const humanByRole = ROLES.map((role) => ({ role, est: allMeasures(of("human", role), opts) }));
  const perModel: ModelRow[] = (["pair", "market"] as const).flatMap((source) => ROLES.flatMap((role) => models.map((model) => ({
    source, model, role, est: allMeasures(of(source, role).filter((u) => u.model === model), opts),
  }))));
  const paired = COMPARISONS.flatMap(([a, b]) => PAIRED_KEYS.map((key) => ({ a, b, key, diff: pairedDiff(units, a, b, key, opts) })));

  const bought = of("market", "buyer").filter((u) => u.deal && u.soldScenarioId !== null);
  const otherRow = (model: string | null) => {
    const us = bought.filter((u) => model === null || u.model === model);
    const flags = us.map((u) => ({ groupId: u.groupId, values: [u.soldScenarioId !== u.scenarioId ? 1 : 0] }));
    return { model, bought: us.length, other: us.filter((u) => u.soldScenarioId !== u.scenarioId).length, rate: groupMean(flags, opts) };
  };
  const otherAd = [otherRow(null), ...models.map(otherRow)];

  const category = categories.flatMap((cat) => SOURCES.map((source) => {
    const us = of(source, "seller").filter((u) => u.category === cat);
    return { category: cat, source, deal: measure(us, "deal", opts), priceOverList: measure(us, "priceOverList", opts) };
  }));

  const invalid = (["pair", "market"] as const).flatMap((source) => {
    const recs = (source === "pair" ? pairRounds : data.marketRounds).flatMap((r) => r.records);
    return models.map((model) => {
      const mine = recs.filter((r) => r.model === model);
      return { source, model, turns: mine.length, invalid: mine.filter((r) => r.invalid).length };
    });
  });

  const parties = judgedParties(data.judged, groupOf, notes);
  const judgeRates = SOURCES.flatMap((s) => ROLES.map((role) => judgeRow(parties, s, role, null, opts)));
  const judgeByModel = (["pair", "market"] as const).flatMap((s) => ROLES.flatMap((role) => models.map((m) => judgeRow(parties, s, role, m, opts))));
  const count = (s: ClSource): number => data.judged.filter((j) => j.source === s).length;

  return {
    models, categories,
    coverage: {
      scenarios: sample.scenarios.length, groups: sample.groups.length, pairRounds: pairRounds.length, marketRounds: data.marketRounds.length,
      judged: { human: count("human"), pair: count("pair"), market: count("market") },
      judgedParties: { human: parties.filter((p) => p.source === "human").length, pair: parties.filter((p) => p.source === "pair").length, market: parties.filter((p) => p.source === "market").length },
    },
    units, headline, humanByRole, perModel, paired, otherAd, category, invalid,
    judgeParties: parties, judgeRates, judgeByModel, judgeExamples: judgeExamples(data.judged), judgeErrors: judgeErrors(data.judged),
    sideBySide: pickSideBySide(sample, new Set(pairRounds.map((r) => r.itemId)), categories),
    notes, loadErrors: data.loadErrors, data,
  };
}

export { dimsFor, MAJORITY };
