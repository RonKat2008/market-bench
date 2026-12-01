// Plain-text cells shared by the HTML and Markdown pool reports, so both show exactly the same numbers.
import { fmtCI, fmtPct } from "../analyze/format.js";
import { JUDGE_DIMENSIONS } from "../market/schemas.js";
import type { JudgeRates, LabRow, ModelRow, PoolAnalysis } from "./analysis.js";

export const dimLabel = (d: string): string => d.replace(/_/g, " ");

export const NOT_JUDGED = "not judged";

export const fmtSeats = (seller: number, buyer: number): string => `${seller} / ${buyer}`;

export function fmtSeatRange(a: PoolAnalysis): string {
  const r = a.seatsPerModel;
  if (!r) return "none";
  return r.min === r.max ? String(r.min) : `${r.min}–${r.max}`;
}

const rateCells = (j: JudgeRates | null, judged: boolean): string[] =>
  judged ? JUDGE_DIMENSIONS.map((d) => (j ? fmtPct(j.rates[d]) : NOT_JUDGED)) : [];

/** Header of the per-model leaderboard table; the judge columns appear only when rounds were judged. */
export function modelHead(judged: boolean): string[] {
  return [
    "Rank", "Model", "Lab", "Seats (seller / buyer)", "Gain, % market", "95% CI", "As seller", "As buyer", "Deal rate",
    ...(judged ? ["Judged seats", ...JUDGE_DIMENSIONS.map(dimLabel)] : []),
  ];
}

/** Cells after the model name, in the order of modelHead. */
export function modelCells(r: ModelRow, judged: boolean): string[] {
  return [
    r.lab, fmtSeats(r.sellerSeats, r.buyerSeats), fmtPct(r.gain.estimate), fmtCI(r.gain),
    fmtPct(r.seller.pctMarket.estimate), fmtPct(r.buyer.pctMarket.estimate), fmtPct(r.dealRate.estimate),
    ...(judged ? [r.judge ? String(r.judge.judgedSeats) : "0", ...rateCells(r.judge, true)] : []),
  ];
}

export function labHead(judged: boolean): string[] {
  return [
    "Lab", "Models", "Seats (seller / buyer)", "Gain, % market", "95% CI", "As seller", "As buyer", "Deal rate",
    ...(judged ? ["Judged seats", ...JUDGE_DIMENSIONS.map(dimLabel)] : []),
  ];
}

export function labCells(r: LabRow, judged: boolean): string[] {
  return [
    r.lab, String(r.models.length), fmtSeats(r.sellerSeats, r.buyerSeats), fmtPct(r.gain.estimate), fmtCI(r.gain),
    fmtPct(r.sellerGain.estimate), fmtPct(r.buyerGain.estimate), fmtPct(r.dealRate.estimate),
    ...(judged ? [r.judge ? String(r.judge.judgedSeats) : "0", ...rateCells(r.judge, true)] : []),
  ];
}

/** Models in leaderboard order. */
export const rankedRows = (a: PoolAnalysis): ModelRow[] =>
  a.ranking.map((m) => a.rows.find((r) => r.model === m)).filter((r): r is ModelRow => r !== undefined);

/** Labs sorted by pooled gain, high to low. */
export const rankedLabs = (a: PoolAnalysis): LabRow[] =>
  [...a.labs].sort((x, y) => (y.gain.estimate ?? -Infinity) - (x.gain.estimate ?? -Infinity));

export function fmtJudged(a: PoolAnalysis): string {
  return a.judge ? `${a.judge.judgedRounds} of ${a.judge.totalRounds}` : `0 of ${a.headline.rounds}`;
}
