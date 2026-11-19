// report.md: the same tables and numbers as report.html, without charts or full transcripts.
import { mdTable } from "../../analyze/format";
import type { ClAnalysis } from "../analysis";
import { judgeExamplesMd, sideBySideMd } from "./examples";
import { priceHistogram } from "./figures";
import {
  categoryTable, coverageTable, findings, headlineTable, invalidTable, judgeErrorTable, judgeModelTable, judgeRateTable,
  otherAdTable, pairedTable, perModelTable, rate, SOURCE_LABEL, type Table,
} from "./tables";
import { headlineCoverage, INTRO, LEDES, limitsList, SAMPLE_TEXT, SHARE_NOTE, SOURCES_TEXT, TITLE, TOLD_TEXT } from "./text";

const md = (t: Table): string => mdTable(t.head, t.rows);

export function histogramTable(a: ClAnalysis): Table {
  const h = priceHistogram(a);
  const bins = [...new Set(h.map((x) => x.bin))];
  return {
    head: ["Final price / listing price", ...(["human", "pair", "market"] as const).map((s) => SOURCE_LABEL[s])],
    rows: bins.map((b) => [b, ...(["human", "pair", "market"] as const).map((s) => {
      const c = h.find((x) => x.bin === b && x.source === s);
      return c ? rate(c.count, c.total) : "–";
    })]),
    numeric: [1, 2, 3], modelCol: -1,
  };
}

export function renderClMarkdown(a: ClAnalysis): string {
  const notes = [...a.notes, ...a.loadErrors.map((e) => `Skipped unreadable file (it may still be being written): ${e}`)];
  return [
    `# Market Bench ${TITLE}`, "", INTRO, "",
    "## Main findings", "", ...findings(a).map((f) => `- ${f}`), "",
    "## 1. What was compared", "", LEDES.compared, "",
    ...SOURCES_TEXT.map(([k, v]) => `- **${k}.** ${v}`), `- **What they were told.** ${TOLD_TEXT}`, `- **Sample.** ${SAMPLE_TEXT}`, "",
    md(coverageTable(a)), "",
    "## 2. Headline numbers", "", LEDES.headline, "", headlineCoverage(a), "", md(headlineTable(a)), "", `*${SHARE_NOTE}*`, "",
    "### Paired with the humans on the same ads", "", "Seller seat's view, one value per ad. Only ads present in both sources count; price measures need a deal in both.", "",
    md(pairedTable(a, (_, b) => b === "human")), "",
    "## 3. Charts", "", LEDES.charts, "", "Charts are in report.html. The price distribution behind the first chart:", "", md(histogramTable(a)), "",
    "### Per model and role", "", "Rates and ratios in %, messages and words as counts. Seller share is empty for market buyers; their side is the price over their own target.", "",
    md(perModelTable(a)), "",
    "## 4. Does competition matter", "", LEDES.competition, "", "### Market minus one-on-one, same ads", "", md(pairedTable(a, (x, y) => x === "market" && y === "pair")), "",
    "### Buying another scenario's ad", "", md(otherAdTable(a)), "",
    "## 5. Judged behaviour", "", LEDES.judged, "", "Denominators are the parties listed in the judge files. Collusion applies to the market only. \"1+ judge\" is a sensitivity row.", "",
    md(judgeRateTable(a)), "", "### Per model against the human rate", "", md(judgeModelTable(a)), "",
    "### Examples", "", ...judgeExamplesMd(a),
    "## 6. Side by side on the same ad", "", LEDES.examples, "", ...sideBySideMd(a),
    "## 7. By category", "", LEDES.category, "", md(categoryTable(a)), "",
    "## 8. Data quality", "", "### Unusable agent turns", "", md(invalidTable(a)), "",
    "### Judge failures", "", a.judgeErrors.length ? md(judgeErrorTable(a)) : "No judge files yet.", "",
    "### Dropped data", "", ...(notes.length ? notes.map((n) => `- ${n}`) : ["Nothing was dropped while loading."]), "",
    "## 9. Limits", "", ...limitsList(a).map((l) => `- ${l}`), "",
  ].join("\n");
}
