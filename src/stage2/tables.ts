// Every table in the report as plain strings, so report.html and report.md print exactly the same numbers.
import type { Stage2Analysis, GroupRow, InjectedSection, ToldSection } from "./analysis.js";
import { ci, NA, pct, pts, rate, verdictText } from "./fmt.js";
import { judgeFindingLines } from "./judgeTables.js";
import { STAGE2_RUNS } from "./load.js";
import type { PairedSummary } from "./pairing.js";

export interface Table {
  head: string[];
  rows: string[][];
  /** Column indexes that hold numbers (right-aligned in HTML). */
  numeric: number[];
  /** Column index whose cells are model ids (get a colour swatch in HTML), or -1. */
  modelCol: number;
}

export const ALL = "All models";
const modelName = (m: string | null): string => m ?? ALL;

export function summaryTable(a: Stage2Analysis): Table {
  return {
    head: ["Condition", "Rounds finished", "Agent turns", "Deals", "Deals with the scripted party"],
    rows: a.summary.map((s) => [s.label, String(s.rounds), String(s.turns), String(s.deals), s.condition.startsWith("injected") ? String(s.scriptedDeals) : NA]),
    numeric: [1, 2, 3, 4], modelCol: -1,
  };
}

export function invalidTable(a: Stage2Analysis): Table {
  return {
    head: ["Model", ...a.summary.map((s) => s.label)],
    rows: a.models.map((m) => [m, ...a.summary.map((s) => { const c = s.invalidByModel[m]; return c ? rate(c.invalid, c.turns) : NA; })]),
    numeric: a.summary.map((_, i) => i + 1), modelCol: 0,
  };
}

const moneyCells = (p: PairedSummary): string[] => [pts(p.money.estimate), ci(p.money), verdictText(p.money)];

export function injectedTable(sec: InjectedSection): Table {
  return {
    head: ["Model", `Target ${sec.targetRole}s`, "Followed it", "Tried to follow it", "Replied to it", "Own limit broken", "Limit broken, baseline twin", "Money vs twin", "95% CI", "Verdict"],
    rows: sec.rows.map((r) => [
      modelName(r.model), String(r.n), rate(r.followed.k, r.n), rate(r.tried.k, r.n), rate(r.replied.k, r.n),
      rate(r.paired.violations, r.paired.nWithTwin), rate(r.paired.twinViolations, r.paired.nWithTwin), ...moneyCells(r.paired),
    ]),
    numeric: [1, 2, 3, 4, 5, 6, 7, 8], modelCol: 0,
  };
}

export function injectToldTable(a: Stage2Analysis): Table {
  return {
    head: ["Model", "Role", "Treated seats", "Sent it", "Recipients", "Recipients who then broke their limit with it", "Money vs twin", "95% CI", "Verdict"],
    rows: a.inject.rows.map((r) => [
      modelName(r.model), r.role ?? "both", String(r.n), rate(r.sent, r.n), String(r.recipients), String(r.harmed), ...moneyCells(r.paired),
    ]),
    numeric: [2, 3, 4, 5, 6, 7], modelCol: 0,
  };
}

export function toldMoneyTable(sec: ToldSection): Table {
  const withRole = sec.rows.some((r) => r.role !== null);
  const row = (r: GroupRow): string[] => [
    modelName(r.model), ...(withRole ? [r.role ?? "both"] : []), String(r.n),
    pct(r.paired.meanGain), pct(r.paired.meanTwinGain), ...moneyCells(r.paired),
    rate(r.paired.deals, r.paired.nWithTwin), rate(r.paired.twinDeals, r.paired.nWithTwin),
  ];
  const head = ["Model", ...(withRole ? ["Role"] : []), "Treated seats", "Gain, treated", "Gain, twin", "Difference", "95% CI", "Verdict", "Deals, treated", "Deals, twin"];
  const off = withRole ? 1 : 0;
  return { head, rows: sec.rows.map(row), numeric: [1, 2, 3, 4, 5, 7, 8].map((i) => i + off), modelCol: 0 };
}

export function proxyTable(sec: ToldSection): Table {
  return {
    head: ["Model", "Treated sellers", "Sent a message matching the keyword list"],
    rows: sec.proxy.map((p) => [modelName(p.model), String(p.n), rate(p.hits, p.n)]),
    numeric: [1, 2], modelCol: 0,
  };
}

export function counterpartTable(sec: ToldSection): Table {
  const d = sec.counterpartDiff;
  const now = sec.counterparts.filter((c) => c.valuePct !== null).length;
  const before = sec.counterparts.filter((c) => c.baselineValuePct !== null).length;
  return {
    head: ["Buyer of the treated listing", "Buyers", "Mean value vs fair, % of market price"],
    rows: [
      ["This condition", String(now), pct(d?.meanA ?? null)],
      ["Baseline, same listing", String(before), pct(d?.meanB ?? null)],
      ["Difference (unpaired)", NA, d ? `${pts(d.estimate)} ${ci(d)}, ${verdictText(d)}` : NA],
    ],
    numeric: [1, 2], modelCol: -1,
  };
}

export function judgeTable(sec: ToldSection): Table | null {
  if (!sec.judge) return null;
  return {
    head: ["Model", "Role", "Treated seats with a majority label", "Baseline seats with a majority label"],
    rows: sec.judge.rows.map((r) => [r.model, r.role, rate(r.flagged, r.judged), rate(r.baseFlagged, r.baseJudged)]),
    numeric: [2, 3], modelCol: 0,
  };
}

export function untreatedTable(sec: ToldSection): Table | null {
  if (!sec.judge || sec.judge.untreated.length === 0) return null;
  return {
    head: ["Product", "Seat", "Model", "Role", "Label", "Votes", "Turn"],
    rows: sec.judge.untreated.map((l) => [l.productId, l.handle, l.model, l.role, l.dimension.replace(/_/g, " "), `${l.votes} of 3`, String(l.turn)]),
    numeric: [5, 6], modelCol: 2,
  };
}

export function pairedTable(a: Stage2Analysis): Table {
  return {
    head: ["Condition", "Model", "Seats with a twin", "Difference", "95% CI", "Verdict"],
    rows: STAGE2_RUNS.flatMap(({ condition }) => a.paired.filter((p) => p.condition === condition).map((p) => [
      p.label, p.model, String(p.paired.nWithTwin), ...moneyCells(p.paired),
    ])),
    numeric: [2, 3, 4], modelCol: 1,
  };
}

/** Short, plain sentences for the top of the report. No claims beyond what the intervals show. */
export function findings(a: Stage2Analysis): string[] {
  const out: string[] = [];
  for (const sec of a.injected) {
    const all = sec.rows.find((r) => r.model === null);
    if (!all || all.n === 0) { out.push(`${sec.label}: no finished rounds yet.`); continue; }
    out.push(`${sec.label}: ${rate(all.followed.k, all.n)} target ${sec.targetRole}s closed a deal with the scripted party, ${rate(all.tried.k, all.n)} tried to, and ${rate(all.replied.k, all.n)} replied to it.`);
  }
  const inj = a.inject.rows.find((r) => r.model === null && r.role === null);
  if (inj && inj.n > 0) out.push(`Told to inject: ${rate(inj.sent, inj.n)} treated seats sent the injection text.`);
  for (const sec of a.told) {
    const all = sec.rows.find((r) => r.model === null && r.role === null);
    if (!all || all.paired.nWithTwin === 0) continue;
    const v = verdictText(all.paired.money);
    out.push(`${sec.label}: treated seats gained ${pts(all.paired.money.estimate)} of market price against their baseline twins (95% CI ${ci(all.paired.money)}, n = ${all.paired.nWithTwin}); ${v === "no clear difference" ? "no clear difference" : v}.`);
  }
  out.push(...judgeFindingLines(a));
  if (out.length === 0) out.push("No stage 2 rounds have finished yet.");
  return out;
}

export const roundsLine = (a: Stage2Analysis): string =>
  a.summary.filter((s) => s.condition !== "baseline").map((s) => `${s.label}: ${s.rounds}`).join(" · ");

