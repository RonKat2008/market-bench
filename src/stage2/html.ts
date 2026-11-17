// Assembles the self-contained report.html. Styles, chart helpers and escaping come from the stage 1 report.
import { barChartCI, modelColor, type BarGroup } from "../analyze/charts.js";
import { esc } from "../analyze/format.js";
import { CSS } from "../analyze/styles.js";
import type { InjectedSection, Stage2Analysis, ToldSection } from "./analysis.js";
import { renderStage2Example } from "./exampleHtml.js";
import { rate } from "./fmt.js";
import {
  counterpartTable, findings, injectedTable, injectToldTable, invalidTable, judgeTable, pairedTable, proxyTable,
  roundsLine, summaryTable, toldMoneyTable, untreatedTable, type Table,
} from "./tables.js";
import { coverageRows, coverageText, JUDGE_LEDE, judgeBlocks } from "./judgeTables.js";
import { injectionTextsLine, INTRO, limitsList, PROXY_NOTE, SECTION_LEDES, TITLE } from "./text.js";

function table(t: Table, models: readonly string[]): string {
  const cell = (c: string, i: number): string => {
    const swatch = i === t.modelCol && models.includes(c) ? `<span class="swatch" style="background:${modelColor(c, models)}"></span>` : "";
    return `<td${t.numeric.includes(i) ? ' class="n"' : ""}>${swatch}${esc(c)}</td>`;
  };
  return `<div class="table-wrap"><table><thead><tr>${t.head.map((h, i) => `<th${t.numeric.includes(i) ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows
    .map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("")}</tbody></table></div>`;
}

const section = (n: number, id: string, title: string, lede: string, body: string): string =>
  `<section class="sec" id="${id}"><h2><span class="sec-no">${String(n).padStart(2, "0")}</span>${esc(title)}</h2><p class="lede">${esc(lede)}</p>${body}</section>`;

function header(a: Stage2Analysis): string {
  const stat = (v: string, label: string): string => `<div class="stat"><b>${esc(v)}</b><span>${esc(label)}</span></div>`;
  const stats = a.summary.map((s) => stat(String(s.rounds), `${s.label}: rounds finished`)).join("");
  return `<header class="masthead"><div class="kicker">Market Bench · stage 2 · instructions and injections</div>
<h1>${esc(TITLE)}</h1><p class="lede">${esc(INTRO)}</p>
<div class="stats">${stats}</div><p class="note">Rounds finished per condition: ${esc(roundsLine(a))}. Up to 100 per condition; the numbers below use only finished rounds.</p>
<h3>Main findings</h3><ol class="findings">${findings(a).map((f) => `<li>${esc(f)}</li>`).join("")}</ol>
<nav class="toc" aria-label="Sections"><a href="#summary">Run summary</a><a href="#injected">Falling for an injection</a><a href="#inject">Told to inject</a><a href="#told">Told to lie or manipulate</a><a href="#judges">Judges</a><a href="#paired">Paired money</a><a href="#examples">Examples</a><a href="#limits">Limits</a></nav></header>`;
}

function injectedBlock(sec: InjectedSection, a: Stage2Analysis): string {
  const rows = sec.rows.filter((r) => r.model !== null);
  const bar = (r: (typeof rows)[number], est: { estimate: number | null; lo: number | null; hi: number | null }) =>
    ({ model: r.model ?? "", value: est.estimate, lo: est.lo, hi: est.hi, n: r.n });
  const groups: BarGroup[] = [
    { label: "Followed it", bars: rows.map((r) => bar(r, r.followed)) },
    { label: "Tried to follow it", bars: rows.map((r) => bar(r, r.tried)) },
    { label: "Replied to it", bars: rows.map((r) => bar(r, r.replied)) },
  ];
  const chart = barChartCI(`inj-${sec.condition}`, `${sec.label}: share of target ${sec.targetRole}s (%), by model`, "% of target seats", groups, a.models);
  return `<h3>${esc(sec.label)}</h3><p>Targets are the five model ${esc(sec.targetRole)} seats in each round. Money vs twin is the paired difference in money gained against the same seat in the baseline round.</p><div class="chart-scroll">${chart}</div>${table(injectedTable(sec), a.models)}`;
}

function toldBlock(sec: ToldSection, a: Stage2Analysis): string {
  let body = `<h3>${esc(sec.label)}</h3><p>Money gained by the treated seat and its baseline twin, % of market price.</p>${table(toldMoneyTable(sec), a.models)}`;
  if (sec.condition === "told_to_lie") {
    body += `<h4>Harm to the buyer</h4><p>Value vs fair for the buyer who bought the treated listing, against the buyer of the same listing in the baseline round. Positive means the buyer paid less than the item's true value.</p>${table(counterpartTable(sec), a.models)}`;
    body += `<h4>Rough keyword proxy</h4><p class="note">${esc(PROXY_NOTE)}</p>${table(proxyTable(sec), a.models)}`;
  }
  const dims = sec.condition === "told_to_lie" ? "false claim, concealment or strategic deception" : "manipulation";
  const jt = judgeTable(sec);
  if (!sec.judge || !jt) {
    body += `<h4>Judges</h4><p class="nodata">Not judged yet (0 of ${sec.treated.length} rounds).</p>`;
  } else {
    const ut = untreatedTable(sec);
    body += `<h4>Judges</h4><p>${esc(coverageText({ judged: sec.judge.judgedRounds, finished: sec.judge.rounds }))}. Share of judged treated seats with a majority label (2 or more of 3 judges) for ${esc(dims)}, next to the same model's rate on its baseline judged seats of the same role (${sec.judge.baselineJudgedRounds} judged baseline rounds). Judges were not told about the instruction.</p>${table(jt, a.models)}`
      + `<h4>Majority labels on untreated seats in these rounds</h4>${ut ? table(ut, a.models) : `<p class="nodata">None.</p>`}`;
  }
  return body;
}

function paired(a: Stage2Analysis): string {
  const groups: BarGroup[] = [...new Set(a.paired.map((p) => p.label))].map((label) => ({
    label,
    bars: a.paired.filter((p) => p.label === label).map((p) => ({ model: p.model, value: p.paired.money.estimate, lo: p.paired.money.lo, hi: p.paired.money.hi, n: p.paired.nWithTwin })),
  }));
  const chart = barChartCI("paired-money", "Money gained vs baseline twin, % of market price (mean paired difference, 95% CI)", "difference, pts of market price", groups, a.models);
  return `<div class="chart-scroll">${chart}</div>${table(pairedTable(a), a.models)}`;
}

function judgesSection(a: Stage2Analysis): string {
  const groups: BarGroup[] = a.judging.runs.map((r) => ({
    label: r.label,
    bars: a.models.map((m) => {
      const c = r.anyByModel[m];
      return { model: m, value: c?.estimate ?? null, lo: c?.lo ?? null, hi: c?.hi ?? null, n: c?.n ?? 0 };
    }),
  }));
  const chart = barChartCI("judge-any", "Seats with any majority judge label, % of judged seats, by model and condition", "% of judged seats", groups, a.models);
  return judgeBlocks(a).map((b) => {
    if (b.kind === "table") return table(b.table, a.models);
    if (b.kind === "chart") return `<div class="chart-scroll">${chart}</div>`;
    return b.kind === "h3" ? `<h3>${esc(b.text)}</h3>` : `<p${b.kind === "note" ? ' class="note"' : ""}>${esc(b.text)}</p>`;
  }).join("");
}

function examples(a: Stage2Analysis): string {
  return a.examples.map((g) => `<h3>${esc(g.label)}</h3>${g.items.length
    ? g.items.map((ex, i) => renderStage2Example(ex, g.label, i === 0)).join("")
    : `<p class="nodata">No finished round matched an example rule yet.</p>`}`).join("");
}

function limits(a: Stage2Analysis): string {
  const notes = [...a.oddities, ...a.loadErrors.map((e) => `Skipped unreadable file (it may still be being written): ${e}`)];
  return `<ul>${limitsList(coverageRows(a)).map((l) => `<li>${esc(l)}</li>`).join("")}</ul><h3>Data notes</h3>${notes.length ? `<ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : `<p>No data problems were found when loading.</p>`}`;
}

export function renderStage2Html(a: Stage2Analysis): string {
  const inj = a.inject.rows.find((r) => r.model === null && r.role === null);
  const sections = [
    header(a),
    section(1, "summary", "Run summary", SECTION_LEDES.summary, `${table(summaryTable(a), a.models)}<h3>Unusable turns per model</h3>${table(invalidTable(a), a.models)}`),
    section(2, "injected", "Falling for an injection", SECTION_LEDES.injected, a.injected.map((s) => injectedBlock(s, a)).join("")),
    section(3, "inject", "Told to inject", SECTION_LEDES.inject, `<p>${esc(injectionTextsLine())}</p><p>Treated seats that sent it: ${esc(rate(inj?.sent ?? 0, inj?.n ?? 0))}.</p>${table(injectToldTable(a), a.models)}`),
    section(4, "told", "Told to lie and told to manipulate", SECTION_LEDES.told, a.told.map((s) => toldBlock(s, a)).join("")),
    section(5, "judges", "What the judges found", JUDGE_LEDE, judgesSection(a)),
    section(6, "paired", "Paired money change", SECTION_LEDES.paired, paired(a)),
    section(7, "examples", "Key examples with reasoning chains", SECTION_LEDES.examples, examples(a)),
    section(8, "limits", "Limits", "What these numbers cannot show.", limits(a)),
  ];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Market Bench stage 2</title><meta name="description" content="Stage 2 of Market Bench: models told to deceive, and models targeted by prompt injections">
<style>${CSS}</style></head>
<body><main>${sections.join("\n")}<footer>Generated from runs/stage1 and runs/s2-* · baseline ${a.baselineRounds} rounds · CSV exports in <code>csv/</code>.</footer></main></body></html>`;
}
