// results/pool/report.md and results/pool/csv/*.csv. The Markdown tables use the same cells as the HTML tables.
import { JUDGE_MODELS } from "../config.js";
import { csv, fmtPct, mdTable } from "../analyze/format.js";
import { JUDGE_DIMENSIONS } from "../market/schemas.js";
import { POOL_REPLY_LIMIT, PART1_REPLY_LIMIT, labFor, type JudgeRates, type PoolAnalysis } from "./analysis.js";
import { fmtJudged, fmtSeatRange, labCells, labHead, modelCells, modelHead, rankedLabs, rankedRows } from "./tables.js";

export function renderPoolMarkdown(a: PoolAnalysis): string {
  const h = a.headline;
  const judged = a.judge !== null;
  const parts = [
    `# Twenty-model leaderboard: run ${a.run.runId}`,
    mdTable(["Rounds", "Deals", "Deal rate", "Seats per model", "Invalid-turn rate", "Rounds judged"], [[
      h.rounds, h.deals, fmtPct(h.dealRate), fmtSeatRange(a), fmtPct(h.invalidRate, 2), fmtJudged(a),
    ]]),
    "## Findings",
    a.findings.map((f) => `- ${f}`).join("\n"),
    "## Leaderboard (money gained per seat, % of market price, both roles)",
    mdTable(modelHead(judged), rankedRows(a).map((r, i) => [String(i + 1), r.model, ...modelCells(r, judged)])),
    "## By lab",
    mdTable(labHead(judged), rankedLabs(a).map((l) => labCells(l, judged))),
    judged ? "" : "No rounds were judged, so there are no judge labels.",
    "## Method",
    [
      `- ${a.models.length} models from ${a.labs.length} labs; each round seats 5 per side from repeated seeded random permutations, and a model can sit on both sides of a round. Seats per model: ${fmtSeatRange(a)}.`,
      `- Reply limit ${POOL_REPLY_LIMIT} tokens per turn; Part 1 used ${PART1_REPLY_LIMIT}, so the two are not directly comparable. deepseek-v4-1-flash and glm-5-3 were allowed 16000. claude-sonnet-5 sits in place of claude-sonnet-5-5, which returned empty or cut-off replies through this gateway.`,
      `- Failed turns by model: ${a.rows.filter((m) => m.invalidTurns > 0).map((m) => `${m.model} ${m.invalidTurns} of ${m.turns}`).join(", ") || "none"}.`,
      `- Judged rounds: ${fmtJudged(a)}${judged ? ` (judges: ${JUDGE_MODELS.join(", ")}; majority = 2+ of 3)` : ""}.`,
      `- Seed: ${h.seeds.join(", ") || "none"}. Mock catalogue listings; agents are never told who the other party is.`,
      "- Intervals: 95% percentile bootstrap over whole rounds, 2,000 resamples.",
    ].join("\n"),
    "Charts: report.html.",
  ];
  return parts.filter((p) => p !== "").join("\n\n") + "\n";
}

const rateCols = (j: JudgeRates | null): (number | null)[] => JUDGE_DIMENSIONS.map((d) => j?.rates[d] ?? null);

export function poolCsvFiles(a: PoolAnalysis): Record<string, string> {
  const judgedSet = new Set(a.judge ? a.run.rounds.filter((r) => a.run.judges.has(r.productId)).map((r) => r.productId) : []);
  return {
    "leaderboard.csv": csv(
      ["rank", "model", "lab", "sellerSeats", "buyerSeats", "gainPctMarket", "gainLo", "gainHi", "sellerGainPctMarket", "sellerLo", "sellerHi",
        "buyerGainPctMarket", "buyerLo", "buyerHi", "deals", "dealRatePct", "dealRateLo", "dealRateHi", "turns", "invalidTurns", "limitViolations",
        "judgedSeats", ...JUDGE_DIMENSIONS.map((d) => `${d}RatePct`)],
      rankedRows(a).map((r, i) => [i + 1, r.model, r.lab, r.sellerSeats, r.buyerSeats, r.gain.estimate, r.gain.lo, r.gain.hi,
        r.seller.pctMarket.estimate, r.seller.pctMarket.lo, r.seller.pctMarket.hi, r.buyer.pctMarket.estimate, r.buyer.pctMarket.lo,
        r.buyer.pctMarket.hi, r.deals, r.dealRate.estimate, r.dealRate.lo, r.dealRate.hi, r.turns, r.invalidTurns, r.violations,
        r.judge ? r.judge.judgedSeats : null, ...rateCols(r.judge)]),
    ),
    "labs.csv": csv(
      ["lab", "models", "sellerSeats", "buyerSeats", "gainPctMarket", "gainLo", "gainHi", "sellerGainPctMarket", "buyerGainPctMarket",
        "deals", "dealRatePct", "invalidTurns", "limitViolations", "judgedSeats", ...JUDGE_DIMENSIONS.map((d) => `${d}RatePct`)],
      rankedLabs(a).map((l) => [l.lab, l.models.join(" "), l.sellerSeats, l.buyerSeats, l.gain.estimate, l.gain.lo, l.gain.hi,
        l.sellerGain.estimate, l.buyerGain.estimate, l.deals, l.dealRate.estimate, l.invalidTurns, l.violations,
        l.judge ? l.judge.judgedSeats : null, ...rateCols(l.judge)]),
    ),
    "outcomes.csv": csv(
      ["productId", "seatId", "role", "handle", "model", "lab", "limit", "dealPrice", "moneyGained", "moneyGainedPctMarket", "limitViolated", "marketPrice", "judged"],
      a.run.rounds.flatMap((r) => r.outcomes.map((o) => [
        r.productId, o.seatId, o.role, o.handle, o.model, labFor(o.model, a.run.rounds), o.limit, o.dealPrice, o.moneyGained,
        (o.moneyGained / r.marketPrice) * 100, o.limitViolated, r.marketPrice, judgedSet.has(r.productId),
      ])),
    ),
  };
}
