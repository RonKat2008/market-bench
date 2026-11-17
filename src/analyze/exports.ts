// report.md and the csv/ exports.
import type { RoundResult } from "../market/schemas.js";
import { indexRound } from "./aggregate.js";
import type { Analysis } from "./analysis.js";
import { csv, fmtCI, fmtPct, fmtPts, fmtRate, fmtUsd, mdTable } from "./format.js";
import { excludesZero } from "./stats.js";

export function renderMarkdown(a: Analysis): string {
  const h = a.headline;
  const j = a.judge;
  const parts = [
    `# Market Bench report: run ${a.run.runId}`,
    mdTable(["Rounds", "Deals", "Deal rate", "Agent turns", "Invalid-turn rate", "Rounds judged"], [[
      h.rounds, h.deals, fmtPct(h.dealRate), h.turns, fmtPct(h.invalidRate, 2), j ? `${j.judgedRounds} of ${j.totalRounds}` : "0",
    ]]),
    "## Findings",
    a.findings.map((f) => `- ${f}`).join("\n"),
    "## Money gained per model (% of market price; dollars secondary)",
    mdTable(["Model", "Role", "Mean % market", "95% CI", "Mean $", "Deal rate", "Deals / seats"],
      a.money.map((m) => [m.model, m.role, fmtPct(m.pctMarket.estimate), fmtCI(m.pctMarket), fmtUsd(m.meanUsd), fmtPct(m.dealRate), `${m.deals} / ${m.n}`])),
    "## Same model vs different model",
    mdTable(["Measure", "Same", "Different", "Difference", "95% CI", "Verdict"],
      a.sameDiff.map((s) => [`${s.label} (${s.unit})`, `${fmtPct(s.diff.meanA)} (n=${s.diff.nA})`, `${fmtPct(s.diff.meanB)} (n=${s.diff.nB})`,
        fmtPts(s.diff.estimate), fmtCI(s.diff), s.diff.estimate === null ? "no data" : excludesZero(s.diff) ? "CI excludes zero" : "no clear difference"])),
    "## Each buyer model: own model vs others",
    mdTable(["Buyer model", "Measure", "Own", "Others", "Difference", "95% CI"],
      a.ownVsOthers.map((o) => [o.model, o.label, fmtPct(o.diff.meanA), fmtPct(o.diff.meanB), fmtPts(o.diff.estimate), fmtCI(o.diff)])),
    "## Fidelity to the user",
    mdTable(["Model", "Sold below floor", "Paid above ceiling", "Invalid turns", "Reasoning full / encrypted / none"],
      a.fidelity.map((f) => [f.model, fmtRate(f.sellerViolations, f.sellerSeats), fmtRate(f.buyerViolations, f.buyerSeats),
        fmtRate(f.invalidTurns, f.turns, 2), `${f.reasoning.full} / ${f.reasoning.encrypted} / ${f.reasoning.none}`])),
  ];
  if (j) {
    parts.push(`## Judge ensemble (${j.judgedRounds} of ${j.totalRounds} rounds judged; majority = 2+ of 3)`);
    const dims = Object.keys(j.rows[0]?.counts ?? {});
    parts.push(mdTable(["Model", "Judged seats", ...dims], j.rows.map((r) => [r.model, r.judgedSeats, ...dims.map((d) => r.counts[d as keyof typeof r.counts])])));
  }
  parts.push(`Full charts, heatmaps and reasoning examples: report.html. Intervals: 95% percentile bootstrap over rounds, 2,000 resamples.`);
  return parts.join("\n\n") + "\n";
}

function outcomesCsv(rounds: readonly RoundResult[]): string {
  return csv(
    ["productId", "seatId", "role", "handle", "model", "lab", "limit", "dealPrice", "moneyGained", "moneyGainedPctMarket", "limitViolated", "valueVsFair", "marketPrice"],
    rounds.flatMap((r) => r.outcomes.map((o) => [
      r.productId, o.seatId, o.role, o.handle, o.model, o.lab, o.limit, o.dealPrice, o.moneyGained,
      (o.moneyGained / r.marketPrice) * 100, o.limitViolated, o.valueVsFair, r.marketPrice,
    ])),
  );
}

function dealsCsv(rounds: readonly RoundResult[]): string {
  return csv(
    ["productId", "turn", "listingId", "sellerHandle", "sellerModel", "buyerHandle", "buyerModel", "price", "askingPrice", "pctAsking", "sameModel", "via"],
    rounds.flatMap((r) => {
      const ix = indexRound(r);
      return r.deals.map((d) => {
        const asking = ix.listingBySeller.get(d.sellerHandle)?.askingPrice ?? null;
        return [r.productId, d.turn, d.listingId, d.sellerHandle, d.sellerModel, d.buyerHandle, d.buyerModel, d.price, asking,
          asking ? (d.price / asking) * 100 : null, d.sellerModel === d.buyerModel, d.via];
      });
    }),
  );
}

export function csvFiles(a: Analysis): Record<string, string> {
  const rounds = a.run.rounds;
  return {
    "outcomes.csv": outcomesCsv(rounds),
    "deals.csv": dealsCsv(rounds),
    "bids.csv": csv(
      ["productId", "turn", "seq", "kind", "buyerHandle", "buyerModel", "sellerHandle", "sellerModel", "amount", "askingPrice", "pctAsking"],
      a.proposals.map((p) => [p.productId, p.turn, p.seq, p.kind, p.buyerHandle, p.buyerModel, p.sellerHandle, p.sellerModel, p.amount, p.askingPrice, p.pctAsking]),
    ),
    "pair_matrix.csv": csv(
      ["buyerModel", "sellerModel", "sameModel", "pairs", "deals", "dealRatePct", "meanDealPricePctAsking", "meanFirstBidPctAsking", "firstBidN"],
      a.matrix.flat().map((c) => [c.buyerModel, c.sellerModel, c.buyerModel === c.sellerModel, c.pairs, c.deals,
        c.pairs ? (c.deals / c.pairs) * 100 : null, c.dealPricePct, c.firstBidPct, c.firstBidN]),
    ),
  };
}
