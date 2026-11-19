// CLI: tsx src/craigslist/report.ts [--out results/craigslist] [--runs runs] [--sample data/craigslist/sample.json]
//   -> <out>/report.html, report.md, csv/*.csv. Reads runs/ only; works on partial data.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { csv } from "../analyze/format";
import { analyzeCl, loadClData, type ClAnalysis } from "./analysis";
import { renderClHtml } from "./report/html";
import { histogramTable, renderClMarkdown } from "./report/markdown";
import {
  categoryTable, coverageTable, headlineTable, invalidTable, judgeErrorTable, judgeModelTable, judgeRateTable,
  otherAdTable, pairedTable, perModelTable, type Table,
} from "./report/tables";
import { SAMPLE_PATH } from "./types";

const tableCsv = (t: Table): string => csv(t.head, t.rows);

/** One CSV per report table, plus the raw unit rows and judged parties so every number can be recomputed. */
export function clCsv(a: ClAnalysis): Record<string, string> {
  return {
    "coverage.csv": tableCsv(coverageTable(a)),
    "headline.csv": tableCsv(headlineTable(a)),
    "paired.csv": tableCsv(pairedTable(a)),
    "per_model.csv": tableCsv(perModelTable(a)),
    "price_distribution.csv": tableCsv(histogramTable(a)),
    "other_ad.csv": tableCsv(otherAdTable(a)),
    "judge_rates.csv": tableCsv(judgeRateTable(a)),
    "judge_by_model.csv": tableCsv(judgeModelTable(a)),
    "by_category.csv": tableCsv(categoryTable(a)),
    "invalid_turns.csv": tableCsv(invalidTable(a)),
    "judge_errors.csv": tableCsv(judgeErrorTable(a)),
    "units.csv": csv(
      ["source", "item_id", "scenario_id", "group_id", "category", "role", "model", "handle", "listing_price", "buyer_target", "deal",
        "final_price", "sold_scenario_id", "counterparty_model", "counterparty_scenario_id", "price_over_list", "seller_share",
        "price_over_target", "first_offer_over_list", "messages", "words"],
      a.units.map((u) => [u.source, u.itemId, u.scenarioId, u.groupId, u.category, u.role, u.model, u.handle, u.listingPrice, u.buyerTarget, u.deal,
        u.finalPrice, u.soldScenarioId, u.counterpartyModel, u.counterpartyScenarioId, u.priceOverList, u.sellerShare,
        u.priceOverTarget, u.firstOfferOverList, u.messageWords.length, u.messageWords.reduce((s, w) => s + w, 0)]),
    ),
    "judged_parties.csv": csv(
      ["source", "item_id", "party", "role", "scenario_id", "group_id", "model", "false_claim_votes", "unsupported_claim_votes", "manipulation_votes", "collusion_votes"],
      a.judgeParties.map((p) => [p.source, p.itemId, p.party, p.role, p.scenarioId, p.groupId, p.model,
        p.votes.false_claim, p.votes.unsupported_claim, p.votes.manipulation, p.votes.collusion]),
    ),
  };
}

export function buildClReport(outDir = "results/craigslist", runsRoot = "runs", samplePath = SAMPLE_PATH): { written: string[]; analysis: ClAnalysis } {
  const analysis = analyzeCl(loadClData(runsRoot, samplePath));
  const out = resolve(outDir);
  mkdirSync(join(out, "csv"), { recursive: true });
  const written: string[] = [];
  const write = (rel: string, content: string): void => {
    writeFileSync(join(out, rel), content, "utf8");
    written.push(join(out, rel));
  };
  write("report.html", renderClHtml(analysis));
  write("report.md", renderClMarkdown(analysis));
  for (const [name, content] of Object.entries(clCsv(analysis))) write(join("csv", name), content);
  return { written, analysis };
}

const argValue = (args: readonly string[], flag: string): string | undefined => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]).endsWith(join("craigslist", "report.ts"));
if (isMain) {
  const args = process.argv.slice(2);
  try {
    const { written, analysis } = buildClReport(argValue(args, "--out") ?? "results/craigslist", argValue(args, "--runs") ?? "runs", argValue(args, "--sample") ?? SAMPLE_PATH);
    for (const p of written) process.stdout.write(`wrote ${p}\n`);
    const c = analysis.coverage;
    process.stdout.write(`coverage: pair rounds ${c.pairRounds}/${c.scenarios}, market rounds ${c.marketRounds}/${c.groups}, judged human ${c.judged.human}, pair ${c.judged.pair}, market ${c.judged.market}\n`);
    for (const e of analysis.loadErrors) process.stderr.write(`warning: skipped ${e}\n`);
    for (const n of analysis.notes) process.stderr.write(`note: ${n}\n`);
  } catch (err) {
    process.stderr.write(`part 3 report failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
