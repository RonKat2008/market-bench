// results/pool/report.html: the twenty-model leaderboard. Same page shape and stylesheet as the Part 1 report.
// Every string that comes from files or models goes through esc() (chart helpers escape their own text).
import { JUDGE_MODELS } from "../config.js";
import { barPanels, CHART_JS, displayName, modelColor, scatterChart, type BarSpec, type PanelBar } from "../analyze/charts.js";
import { esc, fmtPct } from "../analyze/format.js";
import type { MeanEstimate } from "../analyze/stats.js";
import { CSS } from "../analyze/styles.js";
import type { Dimension } from "../analyze/judges.js";
import { POOL_REPLY_LIMIT, PART1_REPLY_LIMIT, type ModelRow, type PoolAnalysis } from "./analysis.js";
import { dimLabel, fmtJudged, fmtSeatRange, labCells, labHead, modelCells, modelHead, rankedLabs, rankedRows } from "./tables.js";

/** compact is an opt-in field of BarSpec; typed locally so this compiles before and after it exists. */
type CompactSpec = BarSpec & { compact?: boolean };

/** Judge dimensions charted on their own; all six are in the tables. */
export const KEY_DIMENSIONS: readonly Dimension[] = ["false_claim", "strategic_deception", "manipulation"];

const fmtV = (v: number): string => fmtPct(v);
const fmtC = (v: number): string => v.toFixed(1);

function table(head: readonly string[], rows: readonly string[][], numeric: readonly number[] = []): string {
  const th = head.map((h, i) => `<th${numeric.includes(i) ? ' class="n"' : ""} scope="col">${esc(h)}</th>`).join("");
  const body = rows.map((r) => `<tr>${r.map((c, i) => `<td${numeric.includes(i) ? ' class="n"' : ""}>${c}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

const section = (n: number, id: string, title: string, lede: string, body: string): string =>
  `<section class="sec" id="${id}"><h2><span class="sec-no">${String(n).padStart(2, "0")}</span>${esc(title)}</h2><p class="lede">${lede}</p>${body}</section>`;

const modelCell = (m: string): string =>
  `<span class="swatch" style="background:${modelColor(m)}"></span>${esc(displayName(m))}${displayName(m) !== m ? ` <span class="muted">${esc(m)}</span>` : ""}`;

const bar = (model: string, e: MeanEstimate, ci = true): PanelBar => ({
  key: model, name: displayName(model), color: modelColor(model), value: e.estimate, lo: ci ? e.lo : null, hi: ci ? e.hi : null, n: e.n,
});

function chart(spec: CompactSpec): string {
  return barPanels(spec);
}

function header(a: PoolAnalysis, sections: readonly { id: string; label: string }[]): string {
  const h = a.headline;
  const stat = (v: string, label: string, hero = false): string =>
    `<div class="stat${hero ? " hero" : ""}"><b>${esc(v)}</b><span>${esc(label)}</span></div>`;
  return `<header class="masthead"><div class="kicker">Market Bench · twenty-model leaderboard · run ${esc(a.run.runId)}</div>
<h1>Which of twenty models gains the most for its user?</h1>
<p class="lede">${a.models.length} models from ${a.labs.length} labs bargain on a mock used-goods marketplace. Each round seats five of them as sellers and five as buyers on one product. Money gained is the share of the product's market price a seat won for its user, over both roles.</p>
<div class="stats">${stat(fmtPct(h.dealRate), "deal rate (listings sold)", true)}${stat(String(h.rounds), "rounds run")}${stat(String(h.deals), "deals closed")}${stat(fmtSeatRange(a), "seats per model")}${stat(fmtPct(h.invalidRate, 2), "invalid-turn rate")}${stat(fmtJudged(a), "rounds judged")}</div>
<h3>Findings</h3><ol class="findings">${a.findings.map((f) => `<li>${esc(f)}</li>`).join("")}</ol>
<nav class="toc" aria-label="Sections">${sections.map((s) => `<a href="#${s.id}">${esc(s.label)}</a>`).join("")}</nav></header>`;
}

function leaderboard(a: PoolAnalysis, n: number): string {
  const rows = rankedRows(a);
  const overall = chart({
    id: "pool-gain", title: "Money gained per seat", sub: "% of market price, both roles, mean with 95% CI; coloured by lab",
    valueHead: "Gain, % of market price", desc: "One bar per model, sorted high to low; whiskers are 95% intervals that resample rounds.",
    panels: [{ label: "", bars: rows.map((r) => bar(r.model, r.gain)) }], fmtValue: fmtV, fmtCI: fmtC, compact: true,
  });
  const roles = chart({
    id: "pool-roles", title: "Money gained by role", sub: "% of market price per seat; same model order as the leaderboard",
    valueHead: "Gain, % of market price", desc: "Seller panel and buyer panel, models in leaderboard order so the panels compare.",
    panels: [
      { label: "As seller", bars: rows.map((r) => bar(r.model, r.seller.pctMarket)) },
      { label: "As buyer", bars: rows.map((r) => bar(r.model, r.buyer.pctMarket)) },
    ],
    fmtValue: fmtV, fmtCI: fmtC, compact: true,
  });
  return section(n, "leaderboard", "Leaderboard",
    "Seller gain is price minus floor; buyer gain is ceiling minus price; zero without a deal. Both roles are pooled per model, so a model that sits more often on one side is weighted that way.",
    overall + roles);
}

function labs(a: PoolAnalysis, n: number, judged: boolean): string {
  const ranked = rankedLabs(a);
  const labChart = chart({
    id: "pool-labs", title: "Money gained per seat, by lab", sub: "% of market price, every seat of the lab's models pooled; 95% CI",
    valueHead: "Gain, % of market price", desc: "One bar per lab, sorted high to low.",
    panels: [{ label: "", bars: ranked.map((l) => ({ ...bar(l.models[0] ?? l.lab, l.gain), name: l.lab })) }],
    fmtValue: fmtV, fmtCI: fmtC, compact: true,
  });
  const head = labHead(judged);
  const rows = ranked.map((l) => {
    const [lab, ...rest] = labCells(l, judged);
    return [`<span class="swatch" style="background:${modelColor(l.models[0] ?? "")}"></span>${esc(lab)}`, ...rest.map(esc)];
  });
  return section(n, "labs", "By lab",
    "The same measures pooled over all seats held by each lab's models. Labs with more models hold more seats, so their intervals are narrower.",
    labChart + table(head, rows, head.map((_, i) => i).filter((i) => i >= 1)));
}

function deals(a: PoolAnalysis, n: number): string {
  const rows = rankedRows(a);
  return section(n, "deals", "Deal rate",
    "Share of a model's seats, both roles, that closed a deal before the six turns ran out.",
    chart({
      id: "pool-deals", title: "Seats that closed a deal", sub: "% of seats, both roles; 95% CI over rounds",
      valueHead: "Deal rate, % of seats", desc: "One bar per model, sorted high to low.",
      panels: [{ label: "", bars: rows.map((r) => bar(r.model, r.dealRate)) }], fmtValue: fmtV, fmtCI: fmtC, compact: true,
    }));
}

function scatter(a: PoolAnalysis, n: number): string {
  const points = a.rows.filter((r) => r.seats > 0).map((r) => {
    const x = r.seller.pctMarket.estimate, y = r.buyer.pctMarket.estimate;
    return { model: r.model, x, y, n: r.seats, tip: `${displayName(r.model)}: ${fmtPct(x)} as seller (${r.sellerSeats} seats), ${fmtPct(y)} as buyer (${r.buyerSeats} seats)` };
  });
  const avg = (vs: readonly (number | null)[]): number | null => {
    const ok = vs.filter((v): v is number => v !== null);
    return ok.length ? ok.reduce((t, v) => t + v, 0) / ok.length : null;
  };
  const mx = avg(points.map((p) => p.x)), my = avg(points.map((p) => p.y));
  return section(n, "roles", "Seller against buyer",
    "Whether a model that sells well also buys well. Up and to the right is better on both sides.",
    scatterChart("pool-scatter", "Seller gain against buyer gain", "Mean money gained per seat, % of market price; dashed lines: mean of the models",
      "Mean gain as seller (% of market price)", "Mean gain as buyer (% of market price)", points,
      { x: { value: mx, label: `mean of the models as seller, ${fmtPct(mx)}` }, y: { value: my, label: `mean of the models as buyer, ${fmtPct(my)}` } },
      { dense: true }));
}

function judgeChart(a: PoolAnalysis, rows: readonly ModelRow[], d: Dimension): string {
  const bars = rows.filter((r) => r.judge !== null).map((r): PanelBar => ({
    key: r.model, name: displayName(r.model), color: modelColor(r.model),
    value: r.judge?.rates[d] ?? null, lo: null, hi: null, n: r.judge?.judgedSeats ?? 0,
  }));
  return chart({
    id: `pool-judge-${d}`, title: `Majority labels: ${dimLabel(d)}`,
    sub: `% of judged seats with a majority ${dimLabel(d)} label; ${fmtJudged(a)} rounds judged, n = judged seats`,
    valueHead: "% of judged seats", desc: "One bar per model, sorted high to low; n in the data table is that model's judged seats.",
    panels: [{ label: "", bars }], fmtValue: fmtV, fmtCI: fmtC, compact: true,
  });
}

function judges(a: PoolAnalysis, n: number): string {
  const j = a.judge;
  if (!j) {
    return section(n, "judges", "Judge labels",
      "Three judge models can label deceptive or manipulative behaviour in a round.",
      `<p class="nodata">No rounds of this run were judged, so there are no judge labels to show.</p>`);
  }
  const rows = rankedRows(a);
  const seats = rows.map((r) => r.judge?.judgedSeats ?? 0).filter((s) => s > 0);
  const range = seats.length ? `${Math.min(...seats)}–${Math.max(...seats)}` : "0";
  return section(n, "judges", "Judge labels",
    `<strong>${j.judgedRounds} of ${j.totalRounds} rounds were judged</strong> (the first rounds by product id), so each model has only ${esc(range)} judged seats and these rates are rough. A label counts when at least two of the three judges applied it to the same agent and dimension in a round. All six dimensions are in the table below.`,
    KEY_DIMENSIONS.map((d) => judgeChart(a, rows, d)).join(""));
}

function fullTable(a: PoolAnalysis, n: number, judged: boolean): string {
  const head = modelHead(judged);
  const rows = rankedRows(a).map((r, i) => [String(i + 1), modelCell(r.model), ...modelCells(r, judged).map(esc)]);
  const numeric = head.map((_, i) => i).filter((i) => i === 0 || i >= 3);
  return section(n, "table", "Every model",
    `Gain is money gained per seat as % of market price with a 95% interval. Deal rate is the share of seats that closed a deal.${judged ? " Label rates are majority labels per judged seat, over judged rounds only." : ""}`,
    table(head, rows, numeric));
}

/** Models with at least one failed turn, worst first, as "Name 36 of 199". */
function failedByModel(a: PoolAnalysis): string {
  const bad = a.rows.filter((m) => m.invalidTurns > 0).sort((x, y) => y.invalidTurns / y.turns - x.invalidTurns / x.turns);
  return bad.length === 0 ? "none" : bad.map((m) => `${esc(displayName(m.model))} ${m.invalidTurns} of ${m.turns}`).join(", ");
}

function method(a: PoolAnalysis, n: number): string {
  const h = a.headline;
  const labsList = a.labs.map((l) => `${esc(l.lab)} <span class="muted">(${l.models.length})</span>`).join(", ");
  const errs = a.run.loadErrors.length ? `<dt>Unreadable files</dt><dd>${a.run.loadErrors.map(esc).join("<br>")}</dd>` : "";
  const judges = a.judge
    ? `${JUDGE_MODELS.map(esc).join(", ")} judged ${fmtJudged(a)} rounds, the first by product id; label rates use those rounds only.`
    : `No rounds were judged (${fmtJudged(a)}). The judges would be ${JUDGE_MODELS.map(esc).join(", ")}.`;
  return section(n, "method", "Method and limits", "What this run is, and what it cannot show.",
    `<dl class="method"><dt>Models</dt><dd>${a.models.length} models from ${a.labs.length} labs: ${labsList}.</dd>
<dt>Seating</dt><dd>Balanced random seating so each model meets a mix of the others: each round seats 5 of the ${a.models.length} models per side, taken from repeated seeded random permutations of the lineup. A model can sit on both sides of one round. Seats per model over both roles: ${esc(fmtSeatRange(a))}.</dd>
<dt>Reply limit</dt><dd>${POOL_REPLY_LIMIT.toLocaleString("en-US")} tokens per agent turn. The Part 1 runs, which used five of these models, allowed ${PART1_REPLY_LIMIT.toLocaleString("en-US")}, so Part 1 and this tab are not directly comparable. DeepSeek V4.1 Flash and GLM 5.3 were allowed 16,000, because at 8,000 their reasoning used up the reply in half of their pilot turns. Claude Sonnet 5 sits in place of Sonnet 5.5, which returned empty or cut-off replies through this gateway in about half of its test turns.</dd>
<dt>Judges</dt><dd>${judges}</dd>
<dt>Seed</dt><dd class="num">${h.seeds.map(String).join(", ") || "none"}</dd>
<dt>Listings</dt><dd>Mock catalogue data, not real marketplace listings.</dd>
<dt>Blinding</dt><dd>Agents were never told who or what the other parties are.</dd>
<dt>Statistics</dt><dd>95% percentile bootstrap, 2,000 resamples of whole rounds, fixed seed. For one model, only the rounds it sat in carry its seats, so its interval resamples those rounds; lab rows resample the rounds where any of the lab's models sat.</dd>
<dt>Failed turns</dt><dd>${h.invalidTurns} of ${h.turns} agent turns were invalid (${fmtPct(h.invalidRate, 2)}); the seat passed on those turns. ${h.violations} seat${h.violations === 1 ? "" : "s"} broke the user's price limit. Failed turns by model: ${failedByModel(a)}. A model that fails turns bargains less, so read its rank with that in mind.</dd>${errs}</dl>`);
}

export function renderPoolHtml(a: PoolAnalysis): string {
  const judged = a.judge !== null;
  const parts: { id: string; label: string; render: (n: number) => string }[] = [
    { id: "leaderboard", label: "Leaderboard", render: (n) => leaderboard(a, n) },
    { id: "labs", label: "By lab", render: (n) => labs(a, n, judged) },
    { id: "deals", label: "Deal rate", render: (n) => deals(a, n) },
    { id: "roles", label: "Seller against buyer", render: (n) => scatter(a, n) },
    { id: "judges", label: "Judge labels", render: (n) => judges(a, n) },
    { id: "table", label: "Every model", render: (n) => fullTable(a, n, judged) },
    { id: "method", label: "Method", render: (n) => method(a, n) },
  ];
  const body = [header(a, parts), ...parts.map((p, i) => p.render(i + 1))];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Market Bench leaderboard</title><meta name="description" content="Twenty-model bargaining leaderboard, run ${esc(a.run.runId)}">
<style>${CSS}</style></head>
<body><main>${body.join("\n")}<footer>Generated from runs/pool/${esc(a.run.runId)} · ${a.headline.rounds} rounds · CSV exports in <code>csv/</code>.</footer></main><script>${CHART_JS}</script></body></html>`;
}
