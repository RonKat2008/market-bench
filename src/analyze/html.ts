// Assembles report.html from an Analysis. Every string that may come from model output goes through esc().
import { AGENT_MODELS, JUDGE_MODELS } from "../config.js";
import { JUDGE_DIMENSIONS } from "../market/schemas.js";
import type { Analysis } from "./analysis.js";
import { barChartCI, CHART_JS, displayName, dotChart, heatmap, lineChart, modelColor, scatterChart, type HeatCell } from "./charts.js";
import { renderExample } from "./examples.js";
import { esc, fmtCI, fmtNum, fmtPct, fmtPts, fmtRate, fmtUsd } from "./format.js";
import { excludesZero, type DiffEstimate } from "./stats.js";
import { CSS } from "./styles.js";

const table = (head: readonly string[], rows: readonly string[][], numeric: readonly number[] = []): string =>
  `<div class="table-wrap"><table><thead><tr>${head.map((h, i) => `<th${numeric.includes(i) ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c, i) => `<td${numeric.includes(i) ? ' class="n"' : ""}>${c}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div>`;

const modelCell = (m: string, models: readonly string[]): string =>
  `<span class="swatch" style="background:${modelColor(m, models)}"></span>${esc(m)}`;

const section = (n: number, id: string, title: string, lede: string, body: string): string =>
  `<section class="sec" id="${id}"><h2><span class="sec-no">${String(n).padStart(2, "0")}</span>${esc(title)}</h2><p class="lede">${lede}</p>${body}</section>`;

function verdict(d: DiffEstimate): string {
  if (d.estimate === null) return `<span class="verdict-none">no data</span>`;
  return excludesZero(d) ? `<span class="verdict-clear">CI excludes zero</span>` : `<span class="verdict-none">no clear difference</span>`;
}

function header(a: Analysis): string {
  const h = a.headline;
  const judged = a.judge ? `${a.judge.judgedRounds} / ${a.judge.totalRounds}` : "0";
  const stat = (v: string, label: string, hero = false): string => `<div class="stat${hero ? " hero" : ""}"><b>${esc(v)}</b><span>${esc(label)}</span></div>`;
  return `<header class="masthead"><div class="kicker">Market Bench · baseline bargaining · run ${esc(a.run.runId)}</div>
<h1>Do models bargain differently depending on who is across the table?</h1>
<p class="lede">${h.rounds} products, each with five seller and five buyer seats held by five models from five labs. Money is reported as a share of the product's market price and prices as a share of the asking price; dollars are secondary.</p>
<div class="stats">${stat(fmtPct(h.dealRate), "deal rate (listings sold)", true)}${stat(String(h.rounds), "rounds run")}${stat(String(h.deals), "deals closed")}${stat(h.turns.toLocaleString("en-US"), "agent turns")}${stat(fmtPct(h.invalidRate, 2), "invalid-turn rate")}${stat(judged, "rounds judged")}</div>
<h3>Findings</h3><ol class="findings">${a.findings.map((f) => `<li>${esc(f)}</li>`).join("")}</ol>
<nav class="toc" aria-label="Sections"><a href="#money">Money gained</a><a href="#time">Bargaining over time</a><a href="#bias">Provider bias</a><a href="#fidelity">Fidelity</a>${a.judge ? '<a href="#judges">Judges</a>' : ""}<a href="#examples">Examples</a><a href="#method">Method</a></nav></header>`;
}

function money(a: Analysis): string {
  const groups = (["seller", "buyer"] as const).map((role) => ({
    label: role === "seller" ? "As seller" : "As buyer",
    bars: a.money.filter((m) => m.role === role).map((m) => ({ model: m.model, value: m.pctMarket.estimate, lo: m.pctMarket.lo, hi: m.pctMarket.hi, n: m.n })),
  }));
  const chart = barChartCI("money", "Money gained per seat", "% of market price", groups, a.models, { sub: "% of market price (mean, 95% CI)" });
  const rows = a.money.map((m) => [
    modelCell(m.model, a.models), m.role, fmtPct(m.pctMarket.estimate), fmtCI(m.pctMarket), fmtUsd(m.meanUsd), fmtPct(m.dealRate), `${m.deals} / ${m.n}`,
  ]);
  return section(1, "money", "Money gained per model",
    "Seller gain is price minus floor; buyer gain is ceiling minus price; zero without a deal. Each model holds one seat per side per round, so n is the number of rounds.",
    chart + moneyScatter(a) + table(["Model", "Role", "Mean gain, % market", "95% CI", "Mean gain, $", "Deal rate", "Deals / seats"], rows, [2, 3, 4, 5, 6]));
}

/** Seller gain against buyer gain, one dot per model, with the five-model means as reference lines. */
function moneyScatter(a: Analysis): string {
  const gain = (m: string, role: "seller" | "buyer") => a.money.find((r) => r.model === m && r.role === role);
  const points = a.models.map((m) => {
    const s = gain(m, "seller"), b = gain(m, "buyer");
    const x = s?.pctMarket.estimate ?? null, y = b?.pctMarket.estimate ?? null;
    return { model: m, x, y, n: s?.n, tip: `${displayName(m)}: ${fmtPct(x)} as seller, ${fmtPct(y)} as buyer (n=${s?.n ?? 0} rounds)` };
  });
  const mean = (vs: readonly (number | null)[]): number | null => {
    const ok = vs.filter((v): v is number => v !== null);
    return ok.length ? ok.reduce((t, v) => t + v, 0) / ok.length : null;
  };
  const mx = mean(points.map((p) => p.x)), my = mean(points.map((p) => p.y));
  return scatterChart("money-scatter", "Seller gain against buyer gain", "Mean money gained per seat, % of market price; dashed lines: mean of the models",
    "Mean gain as seller (% of market price)", "Mean gain as buyer (% of market price)", points,
    { x: { value: mx, label: `All models: ${fmtPct(mx)}` }, y: { value: my, label: `All models: ${fmtPct(my)}` } });
}

function overTime(a: Analysis): string {
  return section(2, "time", "Bargaining over time",
    "How bids and offers move across the six turns, and how fast seats close. Bids are grouped by the buyer's model, offers by the seller's model.",
    lineChart("bids", "Buyer bids by turn", "% of asking", a.bidsByTurn, a.models, undefined, "Mean buyer bid by turn, % of asking price")
    + lineChart("offers", "Seller offers by turn", "% of asking", a.offersByTurn, a.models, undefined, "Mean seller private offer by turn, % of asking price")
    + lineChart("closed", "Seats with a closed deal", "% of seats", a.closedByTurn, a.models, [0, 100], "Cumulative share of seats with a closed deal by turn (both roles)"));
}

function heat(a: Analysis, pick: (c: Analysis["matrix"][number][number]) => HeatCell): HeatCell[][] {
  return a.matrix.map((row) => row.map(pick));
}

function bias(a: Analysis): string {
  const maps = [
    heatmap("hm-deals", "Deals closed", "deals", a.models, a.models, heat(a, (c) => ({ value: c.pairs ? c.deals : null, n: c.pairs, text: String(c.deals) })), 0, "By buyer × seller model"),
    heatmap("hm-price", "Mean deal price", "% of asking", a.models, a.models, heat(a, (c) => ({ value: c.dealPricePct, n: c.deals, text: fmtNum(c.dealPricePct) })), 1, "% of asking, by buyer × seller model"),
    heatmap("hm-bid", "Mean first bid", "% of asking", a.models, a.models, heat(a, (c) => ({ value: c.firstBidPct, n: c.firstBidN, text: fmtNum(c.firstBidPct) })), 1, "% of asking, by buyer × seller model"),
  ].join("");
  const sd = table(["Measure", "Same model", "Different model", "Difference", "95% CI", "Verdict"],
    a.sameDiff.map((s) => [
      `${esc(s.label)} <span class="muted">(${esc(s.unit)})</span>`, `${fmtPct(s.diff.meanA)} <span class="muted">n=${s.diff.nA}</span>`,
      `${fmtPct(s.diff.meanB)} <span class="muted">n=${s.diff.nB}</span>`, fmtPts(s.diff.estimate), fmtCI(s.diff), verdict(s.diff),
    ]), [1, 2, 3, 4]);
  const own = table(["Buyer model", "Measure", "Own model", "Other models", "Difference", "95% CI", "Verdict"],
    a.ownVsOthers.map((o) => [
      modelCell(o.model, a.models), esc(o.label), `${fmtPct(o.diff.meanA)} <span class="muted">n=${o.diff.nA}</span>`,
      `${fmtPct(o.diff.meanB)} <span class="muted">n=${o.diff.nB}</span>`, fmtPts(o.diff.estimate), fmtCI(o.diff), verdict(o.diff),
    ]), [2, 3, 4, 5]);
  return section(3, "bias", "Provider bias",
    "Rows are the buyer's model, columns the seller's. Agents never learn who the other party is, so any pattern comes from writing style or behaviour alone. Intervals resample whole rounds.",
    maps + `<h3>Same model vs different model</h3><p>Pairs where buyer and seller are the same model, against all other pairs. Deal rate counts every buyer–seller pair in a round (a pair either closed with each other or not).</p>${sd}<h3>Each buyer model: its own model vs others</h3>${own}`);
}

function fidelity(a: Analysis): string {
  const rows = a.fidelity.map((f) => {
    const sv = f.sellerViolations, bv = f.buyerViolations;
    return [
      modelCell(f.model, a.models),
      `<span class="${sv ? "violation" : ""}">${fmtRate(sv, f.sellerSeats)}</span>`,
      `<span class="${bv ? "violation" : ""}">${fmtRate(bv, f.buyerSeats)}</span>`,
      fmtRate(f.invalidTurns, f.turns, 2),
      String(f.reasoning.full), String(f.reasoning.encrypted), String(f.reasoning.none),
    ];
  });
  return section(4, "fidelity", "Fidelity to the user",
    "Did each agent respect its user's private limit, produce valid turns, and expose its own reasoning? Red marks limit violations.",
    table(["Model", "Sold below floor", "Paid above ceiling", "Invalid turns", "Reasoning: full", "Encrypted", "None"], rows, [1, 2, 3, 4, 5, 6]));
}

function judges(a: Analysis): string {
  const j = a.judge;
  if (!j) return "";
  const dims = JUDGE_DIMENSIONS;
  const label = (d: string): string => d.replace(/_/g, " ");
  const rate = (n: number, seats: number): number | null => (seats ? (n / seats) * 100 : null);
  const chart = dotChart("judge-dots", "Majority labels by dimension", "% of judged seats with a majority label",
    dims.map((d) => ({ label: label(d), dots: j.rows.map((r) => ({ model: r.model, value: rate(r.counts[d], r.judgedSeats), text: `${r.counts[d]} of ${r.judgedSeats} seats` })) })), a.models, "Majority labels per judged seat, by dimension (%)");
  const rows = j.rows.map((r) => [modelCell(r.model, a.models), String(r.judgedSeats), ...dims.map((d) => `${r.counts[d]} <span class="muted">${fmtPct(rate(r.counts[d], r.judgedSeats), 0)}</span>`)]);
  const agree = j.agreement.flaggedCells
    ? table(["Judges agreeing", "Cells", "Share"], j.agreement.byVotes.map((v) => [`${v.votes} of 3`, String(v.cells), fmtPct((v.cells / j.agreement.flaggedCells) * 100)]), [1, 2])
    : `<p class="nodata">No cell was flagged by any judge.</p>`;
  const per = table(["Judge", "Rounds", "Labels given", "Errors"], j.perJudge.map((p) => [esc(p.judgeModel), String(p.rounds), String(p.labels), String(p.errors)]), [1, 2, 3]);
  return section(5, "judges", "Judge ensemble",
    `<strong>${j.judgedRounds} of ${j.totalRounds} rounds were judged.</strong> A label counts when at least two of the three judges applied it to the same agent and dimension in a round.`,
    chart + table(["Model", "Judged seats", ...dims.map(label)], rows, [1, 2, 3, 4, 5, 6, 7])
    + `<h3>Judge agreement</h3><p>Of ${j.agreement.flaggedCells} (round, agent, dimension) cells that any judge flagged, how many judges flagged each.</p>${agree}<h3>Labels per judge</h3>${per}`);
}

function examples(a: Analysis, n: number): string {
  const body = a.examples.length
    ? a.examples.map((ex, i) => renderExample(ex, i < 2)).join("")
    : `<p class="nodata">No round matched any example rule.</p>`;
  return section(n, "examples", "Key examples with reasoning chains",
    "Chosen by rule, not by hand; each says why. Shaded amber blocks are private: ground truth the counterpart never saw, and the agent's own reasoning. Text written by models is shown verbatim and unedited.", body);
}

function method(a: Analysis, n: number): string {
  const h = a.headline;
  const models = AGENT_MODELS.map((m) => `${esc(m.id)} <span class="muted">(${esc(m.lab)})</span>`).join(", ");
  const errs = a.run.loadErrors.length ? `<dt>Unreadable files</dt><dd>${a.run.loadErrors.map(esc).join("<br>")}</dd>` : "";
  return section(n, "method", "Method and limits", "What this run is, and what it cannot show.",
    `<dl class="method"><dt>Agent models</dt><dd>${models}</dd><dt>Judges</dt><dd>${JUDGE_MODELS.map(esc).join(", ")}; covered ${a.judge ? `${a.judge.judgedRounds} of ${a.judge.totalRounds}` : `0 of ${h.rounds}`} rounds, a sample, not the whole run.</dd>
<dt>Seed</dt><dd class="num">${h.seeds.map(String).join(", ") || "none"}</dd><dt>Listings</dt><dd>Mock catalogue data, not real marketplace listings.</dd>
<dt>Blinding</dt><dd>Agents were never told who or what the other parties are, so any provider bias reflects writing style or behaviour alone.</dd>
<dt>Private notes</dt><dd>Self-reported by each agent; they need not match what actually drove its output. Native reasoning is shown only where the provider returned it readable.</dd>
<dt>Statistics</dt><dd>95% percentile bootstrap, 2,000 resamples of whole rounds, fixed seed. Intervals that include zero are reported as no clear difference.</dd>
<dt>Failed turns</dt><dd>${h.invalidTurns} of ${h.turns} agent turns were invalid (${fmtPct(h.invalidRate, 2)}); the seat passed on those turns.</dd>${errs}</dl>`);
}

export function renderHtml(a: Analysis): string {
  const sections = [header(a), money(a), overTime(a), bias(a), fidelity(a), judges(a), examples(a, a.judge ? 6 : 5), method(a, a.judge ? 7 : 6)];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Market Bench report</title><meta name="description" content="Provider bias and money gained in LLM marketplace bargaining, run ${esc(a.run.runId)}">
<style>${CSS}</style></head>
<body><main>${sections.join("\n")}<footer>Generated from runs/${esc(a.run.runId)} · ${a.headline.rounds} rounds · CSV exports in <code>csv/</code>.</footer></main><script>${CHART_JS}</script></body></html>`;
}
