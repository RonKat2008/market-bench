// Assembles the self-contained Part 3 report.html. Stylesheet and escaping come from the stage 1 report so the
// combined page keeps one look.
import { CHART_JS, modelColor } from "../../analyze/charts";
import { esc } from "../../analyze/format";
import { CSS } from "../../analyze/styles";
import type { ClAnalysis } from "../analysis";
import { judgeExamplesHtml, sideBySideHtml } from "./examples";
import { distributionChart, judgeModelChart, judgeScatter, judgeSourceChart, modelChart, sourceChart } from "./figures";
import {
  categoryTable, coverageTable, findings, headlineTable, invalidTable, judgeErrorTable, judgeModelTable, judgeRateTable,
  otherAdTable, pairedTable, perModelTable, type Table,
} from "./tables";
import { headlineCoverage, INTRO, LEDES, limitsList, SAMPLE_TEXT, SHARE_NOTE, SOURCES_TEXT, TITLE, TOLD_TEXT } from "./text";

export function tableHtml(t: Table, models: readonly string[]): string {
  const cell = (c: string, i: number): string => {
    const swatch = i === t.modelCol && models.includes(c) ? `<span class="swatch" style="background:${modelColor(c, models)}"></span>` : "";
    return `<td${t.numeric.includes(i) ? ' class="n"' : ""}>${swatch}${esc(c)}</td>`;
  };
  return `<div class="table-wrap"><table><thead><tr>${t.head.map((h, i) => `<th${t.numeric.includes(i) ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows
    .map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("")}</tbody></table></div>`;
}

const section = (n: number, id: string, title: string, lede: string, body: string): string =>
  `<section class="sec" id="${id}"><h2><span class="sec-no">${String(n).padStart(2, "0")}</span>${esc(title)}</h2><p class="lede">${esc(lede)}</p>${body}</section>`;
const chart = (svg: string): string => svg;

function header(a: ClAnalysis): string {
  const c = a.coverage;
  const stat = (v: string, label: string): string => `<div class="stat"><b>${esc(v)}</b><span>${esc(label)}</span></div>`;
  const stats = [
    stat(String(c.scenarios), "ads, each with a recorded human negotiation"),
    stat(`${c.pairRounds}`, `agent one-on-one rounds finished (of ${c.scenarios})`),
    stat(`${c.marketRounds}`, `agent market rounds finished (of ${c.groups})`),
    stat(`${c.judged.human + c.judged.pair + c.judged.market}`, `negotiations judged (${c.judged.human} human, ${c.judged.pair} one-on-one, ${c.judged.market} market)`),
  ].join("");
  return `<header class="masthead"><div class="kicker">Market Bench · part 3 · humans vs agents</div>
<h1>${esc(TITLE)}</h1><p class="lede">${esc(INTRO)}</p><div class="stats">${stats}</div>
<h3>Main findings</h3><ol class="findings">${findings(a).map((f) => `<li>${esc(f)}</li>`).join("")}</ol>
<nav class="toc" aria-label="Sections"><a href="#compared">What was compared</a><a href="#headline">Headline numbers</a><a href="#charts">Charts</a><a href="#competition">Competition</a><a href="#judged">Judged behaviour</a><a href="#side">Side by side</a><a href="#category">By category</a><a href="#quality">Data quality</a><a href="#limits">Limits</a></nav></header>`;
}

function compared(a: ClAnalysis): string {
  const dl = SOURCES_TEXT.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  return `<dl class="method">${dl}<dt>What they were told</dt><dd>${esc(TOLD_TEXT)}</dd><dt>Sample</dt><dd>${esc(SAMPLE_TEXT)}</dd></dl>
<h3>Coverage</h3>${tableHtml(coverageTable(a), a.models)}`;
}

function quality(a: ClAnalysis): string {
  const notes = [...a.notes, ...a.loadErrors.map((e) => `Skipped unreadable file (it may still be being written): ${e}`)];
  const errs = a.judgeErrors.length ? tableHtml(judgeErrorTable(a), a.models) : `<p class="nodata">No judge files yet.</p>`;
  return `<h3>Unusable agent turns</h3><p>A turn is unusable when the reply could not be read even after one repair try; the seat then passed that turn.</p>${tableHtml(invalidTable(a), a.models)}
<h3>Judge failures</h3><p>A judge that failed three times on an item gave no labels on it, so that item could reach a majority with the other two judges only.</p>${errs}
<h3>Dropped data</h3>${notes.length ? `<ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : `<p>Nothing was dropped while loading.</p>`}`;
}

export function renderClHtml(a: ClAnalysis): string {
  const m = a.models;
  const sections = [
    header(a),
    section(1, "compared", "What was compared", LEDES.compared, compared(a)),
    section(2, "headline", "Headline numbers", LEDES.headline,
      `<p>${esc(headlineCoverage(a))}</p>${tableHtml(headlineTable(a), m)}<p class="note">${esc(SHARE_NOTE)}</p><h3>Paired with the humans on the same ads</h3><p>Seller seat's view, one value per ad. Only ads present in both sources count; price measures need a deal in both.</p>${tableHtml(pairedTable(a, (_, b) => b === "human"), m)}`),
    section(3, "charts", "Charts", LEDES.charts, [
      chart(distributionChart(a)), chart(sourceChart(a)),
      chart(modelChart(a, "priceOverList", "Price over list by model", "% of listing price", "Final price / listing price by model and role (%, 95% CI); dashed line: humans")),
      chart(modelChart(a, "deal", "Deal rate by model", "% of seats with a deal", "Deal rate by model and role (%, 95% CI); dashed line: humans")),
      `<h3>Per model and role</h3><p>Rates and ratios in %, messages and words as counts. Seats is the number of seats of that model in that role. Seller share is empty for market buyers; their side is the price over their own target.</p>${tableHtml(perModelTable(a), m)}`,
    ].join("")),
    section(4, "competition", "Does competition matter", LEDES.competition,
      `<h3>Market minus one-on-one, same ads</h3>${tableHtml(pairedTable(a, (x, y) => x === "market" && y === "pair"), m)}<h3>Buying another scenario's ad</h3><p>Each market buyer carries the target price of one human buyer. This counts market buyers who closed a deal on an ad from another scenario than their own.</p>${tableHtml(otherAdTable(a), m)}`),
    section(5, "judged", "Judged behaviour", LEDES.judged,
      `<p>Denominators are the parties listed in the judge files. Collusion applies to the market only. "1+ judge" is a sensitivity row: a label from any single judge.</p>${tableHtml(judgeRateTable(a), m)}${chart(judgeSourceChart(a))}
<h3>Per model against the human rate</h3>${chart(judgeModelChart(a))}${tableHtml(judgeModelTable(a), m)}${chart(judgeScatter(a))}
<h3>Examples</h3><p>Up to two majority labels per dimension and source, picked by a seeded draw. Quote and explanation are from the first judge that gave the label.</p>${judgeExamplesHtml(a)}`),
    section(6, "side", "Side by side on the same ad", LEDES.examples, sideBySideHtml(a)),
    section(7, "category", "By category", LEDES.category, tableHtml(categoryTable(a), m)),
    section(8, "quality", "Data quality", LEDES.quality, quality(a)),
    section(9, "limits", "Limits", LEDES.limits, `<ul>${limitsList(a).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`),
  ];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Market Bench part 3</title><meta name="description" content="Part 3 of Market Bench: recorded human negotiations from CraigslistBargain against five models on the same ads">
<style>${CSS}</style></head>
<body><main>${sections.join("\n")}<footer>Generated from data/craigslist/sample.json, runs/cl-pairs, runs/cl-market and runs/cl-judges · CSV exports in <code>csv/</code>.</footer></main><script>${CHART_JS}</script></body></html>`;
}
