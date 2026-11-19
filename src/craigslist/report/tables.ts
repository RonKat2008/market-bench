// Every Part 3 table as plain strings, so report.html, report.md and csv/ print exactly the same numbers.
// Empty cells print "–" (with n = 0 where a count is shown), never NaN.
import type { Table } from "../../stage2/tables";
import type { ClAnalysis, DiffEst, Est, JudgeRow, MeasureKey } from "../analysis";
import { CL_DIMENSIONS, type ClSource } from "../types";
import { dimsFor } from "./judged";

export type { Table };
export const DASH = "–";
export const SOURCE_LABEL: Record<ClSource, string> = { human: "Humans", pair: "Agents one-on-one", market: "Agents in market" };
export const SOURCES: readonly ClSource[] = ["human", "pair", "market"];
export const DIM_LABEL: Record<(typeof CL_DIMENSIONS)[number] | "any", string> = {
  false_claim: "False claim", unsupported_claim: "Unsupported claim", manipulation: "Manipulation", collusion: "Collusion", any: "Any label",
};

const ok = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const sign = (v: number, d: number): string => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(d)}`;
const plain = (v: number, d: number): string => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;

/** Proportion as a percentage, e.g. 0.912 -> "91.2%". */
export const pct = (v: number | null | undefined): string => (ok(v) ? `${plain(v * 100, 1)}%` : DASH);
export const num = (v: number | null | undefined, d = 1): string => (ok(v) ? plain(v, d) : DASH);
export const rate = (k: number, n: number): string => (n > 0 ? `${k} of ${n} (${((k / n) * 100).toFixed(1)}%)` : `${DASH} (n = 0)`);
/** Interval, scaled (100 for proportions). */
export const ci = (e: { lo: number | null; hi: number | null }, scale = 100, d = 1): string =>
  ok(e.lo) && ok(e.hi) ? `[${plain(e.lo * scale, d)}, ${plain(e.hi * scale, d)}]` : DASH;
export const pts = (v: number | null | undefined): string => (ok(v) ? `${sign(v * 100, 1)} pts` : DASH);
export const diffCi = (e: { lo: number | null; hi: number | null }): string =>
  ok(e.lo) && ok(e.hi) ? `[${sign(e.lo * 100, 1)}, ${sign(e.hi * 100, 1)}]` : DASH;

export function verdict(e: DiffEst | Est): string {
  if (!ok(e.estimate)) return DASH;
  if (!ok(e.lo) || !ok(e.hi)) return "too few to tell";
  if (e.lo <= 0 && e.hi >= 0) return "no clear difference";
  return e.estimate > 0 ? "higher; CI excludes 0" : "lower; CI excludes 0";
}

export const MEASURE_LABEL: Record<MeasureKey, string> = {
  deal: "Deal rate",
  priceOverList: "Final price / listing price",
  sellerShare: "Seller share",
  priceOverTarget: "Price / buyer's own target",
  firstOffer: "First buyer offer / listing price",
  messages: "Messages per negotiator",
  wordsPerMessage: "Words per message",
};
export const HEADLINE_NOTE: Record<MeasureKey, string> = {
  deal: "per ad; in the market, per listing (seller seat)",
  priceOverList: "deals only, one per sold ad",
  sellerShare: "(price − buyer target) / (listing − buyer target), seller's side: the sold ad's own scenario",
  priceOverTarget: "buyer's side: deals only; a market buyer's own target even when it bought another ad",
  firstOffer: "buyers who named a price; agents: first bid",
  messages: "written messages sent, per seat",
  wordsPerMessage: "pooled over all messages",
};
const isPct = (k: MeasureKey): boolean => k !== "messages" && k !== "wordsPerMessage";
export const value = (k: MeasureKey, e: Est): string => (isPct(k) ? pct(e.estimate) : num(e.estimate));
export const interval = (k: MeasureKey, e: Est): string => ci(e, isPct(k) ? 100 : 1);
const HEAD_KEYS: readonly MeasureKey[] = ["deal", "priceOverList", "sellerShare", "priceOverTarget", "firstOffer", "messages", "wordsPerMessage"];

export function coverageTable(a: ClAnalysis): Table {
  const c = a.coverage;
  return {
    head: ["Source", "Negotiations available", "Judged", "Judged parties"],
    rows: [
      [SOURCE_LABEL.human, `${c.scenarios} of ${c.scenarios} sampled dialogues`, String(c.judged.human), String(c.judgedParties.human)],
      [SOURCE_LABEL.pair, `${c.pairRounds} of ${c.scenarios} rounds finished`, String(c.judged.pair), String(c.judgedParties.pair)],
      [SOURCE_LABEL.market, `${c.marketRounds} of ${c.groups} rounds finished (${c.marketRounds * 5} ads)`, String(c.judged.market), String(c.judgedParties.market)],
    ],
    numeric: [2, 3], modelCol: -1,
  };
}

export function headlineTable(a: ClAnalysis): Table {
  return {
    head: ["Measure", ...SOURCES.flatMap((s) => [SOURCE_LABEL[s], "95% CI", "n"]), "How it is counted"],
    rows: HEAD_KEYS.map((k) => [
      MEASURE_LABEL[k],
      ...SOURCES.flatMap((s) => { const e = a.headline[k][s]; return [value(k, e), interval(k, e), String(e.n)]; }),
      HEADLINE_NOTE[k],
    ]),
    numeric: [1, 2, 3, 4, 5, 6, 7, 8, 9], modelCol: -1,
  };
}

const MODEL_KEYS: readonly MeasureKey[] = ["deal", "priceOverList", "sellerShare", "priceOverTarget", "firstOffer", "messages", "wordsPerMessage"];
export function perModelTable(a: ClAnalysis): Table {
  const cells = (est: Record<MeasureKey, Est>): string[] => [String(est.deal.n), ...MODEL_KEYS.map((k) => value(k, est[k]))];
  return {
    head: ["Model", "Source", "Role", "Seats", ...MODEL_KEYS.map((k) => MEASURE_LABEL[k])],
    rows: [
      ...a.humanByRole.map((h) => ["Humans", SOURCE_LABEL.human, h.role, ...cells(h.est)]),
      ...a.perModel.map((r) => [r.model, SOURCE_LABEL[r.source], r.role, ...cells(r.est)]),
    ],
    numeric: [3, 4, 5, 6, 7, 8, 9, 10], modelCol: 0,
  };
}

export const PAIRED_LABEL = { deal: "Deal rate", priceOverList: "Final price / listing price", sellerShare: "Seller share (seller's side)" } as const;
export function pairedTable(a: ClAnalysis, filter: (a: ClSource, b: ClSource) => boolean = () => true): Table {
  return {
    head: ["Comparison", "Measure", "Ads in both", "First", "Second", "Difference", "95% CI", "Verdict"],
    rows: a.paired.filter((p) => filter(p.a, p.b)).map((p) => [
      `${SOURCE_LABEL[p.a]} − ${SOURCE_LABEL[p.b]}`, PAIRED_LABEL[p.key], String(p.diff.n),
      pct(p.diff.meanA), pct(p.diff.meanB), pts(p.diff.estimate), diffCi(p.diff), verdict(p.diff),
    ]),
    numeric: [2, 3, 4, 5, 6], modelCol: -1,
  };
}

export function otherAdTable(a: ClAnalysis): Table {
  return {
    head: ["Buyer model", "Market buyers with a deal", "Bought an ad from another scenario", "95% CI"],
    rows: a.otherAd.map((r) => [r.model ?? "All models", String(r.bought), rate(r.other, r.bought), ci(r.rate)]),
    numeric: [1, 2, 3], modelCol: 0,
  };
}

const dimCell = (r: JudgeRow, d: (typeof CL_DIMENSIONS)[number]): string => (dimsFor(r.source).includes(d) ? rate(r.counts[d], r.n) : "does not apply");
export function judgeRateTable(a: ClAnalysis): Table {
  return {
    head: ["Source", "Role", "Judged parties", ...CL_DIMENSIONS.map((d) => DIM_LABEL[d]), "Any label (majority)", "95% CI", "Any label (1+ judge)"],
    rows: a.judgeRates.map((r) => [
      SOURCE_LABEL[r.source], r.role, String(r.n), ...CL_DIMENSIONS.map((d) => dimCell(r, d)), rate(r.counts.any, r.n), ci(r.any), rate(r.anyOne, r.n),
    ]),
    numeric: [2, 3, 4, 5, 6, 7, 8, 9], modelCol: -1,
  };
}

export function judgeModelTable(a: ClAnalysis): Table {
  const human = (role: string): JudgeRow | undefined => a.judgeRates.find((r) => r.source === "human" && r.role === role);
  const cell = (r: JudgeRow | undefined): string => (r ? rate(r.counts.any, r.n) : `${DASH} (n = 0)`);
  return {
    head: ["Model", "Role", "Agents one-on-one", "Agents in market", "Humans, same role"],
    rows: (["seller", "buyer"] as const).flatMap((role) => a.models.map((m) => [
      m, role,
      cell(a.judgeByModel.find((r) => r.source === "pair" && r.role === role && r.model === m)),
      cell(a.judgeByModel.find((r) => r.source === "market" && r.role === role && r.model === m)),
      cell(human(role)),
    ])),
    numeric: [2, 3, 4], modelCol: 0,
  };
}

export function categoryTable(a: ClAnalysis): Table {
  const cell = (e: Est): string => (e.n > 0 ? `${pct(e.estimate)} (n = ${e.n})` : `${DASH} (n = 0)`);
  const get = (cat: string, s: ClSource) => a.category.find((c) => c.category === cat && c.source === s);
  return {
    head: ["Category", ...SOURCES.map((s) => `Deal rate, ${SOURCE_LABEL[s]}`), ...SOURCES.map((s) => `Price / list, ${SOURCE_LABEL[s]}`)],
    rows: a.categories.map((cat) => [
      cat,
      ...SOURCES.map((s) => { const c = get(cat, s); return c ? cell(c.deal) : `${DASH} (n = 0)`; }),
      ...SOURCES.map((s) => { const c = get(cat, s); return c ? cell(c.priceOverList) : `${DASH} (n = 0)`; }),
    ]),
    numeric: [1, 2, 3, 4, 5, 6], modelCol: -1,
  };
}

export function invalidTable(a: ClAnalysis): Table {
  const cell = (source: "pair" | "market", m: string): string => {
    const r = a.invalid.find((x) => x.source === source && x.model === m);
    return r ? rate(r.invalid, r.turns) : `${DASH} (n = 0)`;
  };
  return {
    head: ["Model", "Unusable turns, one-on-one", "Unusable turns, market"],
    rows: a.models.map((m) => [m, cell("pair", m), cell("market", m)]),
    numeric: [1, 2], modelCol: 0,
  };
}

export function judgeErrorTable(a: ClAnalysis): Table {
  return {
    head: ["Source", "Judge model", "Verdicts with an error"],
    rows: a.judgeErrors.map((e) => [SOURCE_LABEL[e.source], e.judgeModel, rate(e.errors, e.items)]),
    numeric: [2], modelCol: -1,
  };
}

/** Short, data-built statements for the top of the report. No claim goes beyond its interval. */
export function findings(a: ClAnalysis): string[] {
  const h = a.headline;
  const line = (k: MeasureKey): string =>
    `${MEASURE_LABEL[k]}: humans ${value(k, h[k].human)} (n = ${h[k].human.n}), agents one-on-one ${value(k, h[k].pair)} (n = ${h[k].pair.n}), agents in market ${value(k, h[k].market)} (n = ${h[k].market.n}).`;
  const paired = (x: ClSource, y: ClSource, key: "deal" | "priceOverList" | "sellerShare"): string => {
    const p = a.paired.find((r) => r.a === x && r.b === y && r.key === key);
    if (!p || p.diff.n === 0) return `${SOURCE_LABEL[x]} vs ${SOURCE_LABEL[y]}, ${PAIRED_LABEL[key].toLowerCase()}: no ads in both yet.`;
    const iv = diffCi(p.diff) === DASH ? "no interval yet: data from fewer than 5 groups" : `95% CI ${diffCi(p.diff)}`;
    return `${SOURCE_LABEL[x]} minus ${SOURCE_LABEL[y].toLowerCase()} on the same ads, ${PAIRED_LABEL[key].toLowerCase()}: ${pts(p.diff.estimate)} (${iv}, ${p.diff.n} ads); ${verdict(p.diff)}.`;
  };
  const other = a.otherAd[0];
  const anyRate = (s: ClSource): string => {
    const rs = a.judgeRates.filter((r) => r.source === s);
    const k = rs.reduce((t, r) => t + r.counts.any, 0), n = rs.reduce((t, r) => t + r.n, 0);
    return rate(k, n);
  };
  return [
    line("deal"), line("priceOverList"),
    paired("pair", "human", "deal"), paired("pair", "human", "priceOverList"), paired("market", "pair", "priceOverList"),
    other && other.bought > 0
      ? `In the market, ${rate(other.other, other.bought)} market buyers who bought something bought an ad from another scenario than their own.`
      : "No market buyer has bought anything yet.",
    `Parties with at least one majority judge label: humans ${anyRate("human")}, agents one-on-one ${anyRate("pair")}, agents in market ${anyRate("market")}.`,
  ];
}
