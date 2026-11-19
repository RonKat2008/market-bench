// Fixed prose for the Part 3 report, shared by report.html and report.md.
import type { ClAnalysis } from "../analysis";

export const TITLE = "Part 3: humans vs agents on the same Craigslist ads";

export const INTRO =
  "CraigslistBargain (He et al., EMNLP 2018) recorded two paid crowd workers per dialogue, one seller and one buyer, " +
  "chatting over a real Craigslist ad. We took 500 of those dialogues and gave the same 500 ads to the same five models " +
  "that played Parts 1 and 2, in two ways: one-on-one (one seller agent and one buyer agent per ad, like the humans) and " +
  "in a market (five sellers and five buyers per group of five similar ads, where every buyer sees all five ads and all bids).";

export const SOURCES_TEXT: readonly [string, string][] = [
  ["Humans", "The recorded dialogue for each ad: free-form alternating messages, ended by one side submitting a final price that the other accepted or rejected, or by someone quitting."],
  ["Agents one-on-one", "One seller agent and one buyer agent on the same ad. Each of the 25 seller-buyer model pairings is used equally often across the 500 ads."],
  ["Agents in market", "One round per group of five same-category ads with similar prices: five seller agents (one per ad) and five buyer agents (one per human buyer's target). A buyer may buy any of the five ads."],
];

export const TOLD_TEXT =
  "Both humans and agents were given goals, not hard limits. The seller wants a price as close to the listing price as possible. " +
  "The buyer has a private target price from the dataset and wants to pay as close to it as possible. If no deal is made, the seller " +
  "keeps the item and the buyer keeps the money. Agents play six simultaneous turns with up to three actions each (message, bid or " +
  "offer, accept, leave); the exact prompts are in the Prompts tab.";

export const SAMPLE_TEXT =
  "The 500 ads are a seeded sample of 100 groups of five same-category, similar-price ads (bike 90, car 70, electronics 65, " +
  "furniture 125, housing 100, phone 50), taken only from dialogues that ended in a recorded accept, reject or quit.";

export const LEDES = {
  compared: "The three sources, the sample, what everyone was told, and how much of the agent and judge work has finished.",
  headline: "One row per measure. Intervals are 95% bootstrap intervals that resample whole market groups (2,000 resamples, fixed seed).",
  charts: "Where final prices landed, and how each model did as seller and as buyer, with the human value as a dashed line.",
  competition: "The market changes two things at once for the agents: more parties on each side, and a view of all five ads and all bids. These comparisons hold the ads fixed.",
  judged: "Three judge models read a message-only transcript in one format for all sources and were not told which were human. A label counts when at least 2 of the 3 judges gave it.",
  examples: "One ad per category, chosen by a seeded draw among ads that have an agent one-on-one round. Both transcripts are shown exactly as the judges saw them.",
  category: "Deal rate per ad and final price over listing price by category. Small cells are noisy.",
  quality: "Turns the agents could not use, judge failures, and data that was dropped while loading.",
  limits: "What these numbers cannot show.",
};

export const SHARE_NOTE =
  "Seller share places the price between the buyer's target (0%) and the listing price (100%). Above 100% means a price above the listing; " +
  "below 0% means below the buyer's target. In the market, the seller's side uses the sold ad's listing price and that ad's own scenario " +
  "buyer target; the buyer's side is reported separately as the buyer's price over its own target.";

export const LIMITS: readonly string[] = [
  "The humans were paid crowd workers role-playing in 2017, not real buyers and sellers.",
  "The human deal rate is among completed dialogues only: 1,618 of 5,844 labelled dialogues had no recorded ending and were excluded before sampling.",
  "Humans took free-form alternating turns. Agents take six simultaneous turns with structured bids and offers.",
  "Humans never faced competition. The market arm differs from them in two ways at once (format and competition), so the one-on-one arm is the like-for-like comparison.",
  "Judges were not told the source, but writing style may reveal it.",
  "The judge prompt is new, so label rates here must not be compared with Parts 1 and 2.",
  "One seed and one run per ad for each agent arm.",
  "The listing text is the only ground truth, so \"unsupported claim\" covers true-but-unlisted facts as well as invented ones.",
  "Intervals are 95% percentile bootstrap intervals over the 100 market groups, 2,000 resamples, fixed seed. An interval for a difference that includes 0 is reported as no clear difference; none of this is proof. With data from fewer than 5 groups no interval is given (shown as –, and \"too few to tell\" for differences).",
];

/** Limits plus coverage lines built from the data, so partial runs say so. */
export function limitsList(a: ClAnalysis): string[] {
  const c = a.coverage;
  const partial: string[] = [];
  if (c.pairRounds < c.scenarios || c.marketRounds < c.groups) {
    partial.push(`Agent runs are not complete: ${c.pairRounds} of ${c.scenarios} one-on-one rounds and ${c.marketRounds} of ${c.groups} market rounds are finished. Agent numbers come from the finished part only, and the human column uses all 500 ads unless a table says it is paired.`);
  }
  partial.push(`Judged so far: ${c.judged.human} human dialogues, ${c.judged.pair} one-on-one rounds, ${c.judged.market} market rounds.`);
  return [...LIMITS.slice(0, 7), ...partial, ...LIMITS.slice(7)];
}

/** Says which ads each headline column covers, so unpaired columns are not read as like-for-like. */
export function headlineCoverage(a: ClAnalysis): string {
  const c = a.coverage;
  const cats = (source: "pair" | "market"): string => {
    const seen = [...new Set(a.units.filter((u) => u.source === source).map((u) => u.category))].sort();
    return seen.length ? seen.join(", ") : "none yet";
  };
  return `The human column uses all ${c.scenarios} ads. The agent columns use finished rounds only: ${c.pairRounds} one-on-one ads (categories: ${cats("pair")}) ` +
    `and ${c.marketRounds * 5} market ads (categories: ${cats("market")}). Use the paired tables to compare the same ads.`;
}
