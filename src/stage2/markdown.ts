// report.md: the same tables and numbers as report.html, without charts or examples' full text.
import { mdTable } from "../analyze/format.js";
import type { Stage2Analysis } from "./analysis.js";
import { rate } from "./fmt.js";
import {
  counterpartTable, findings, injectedTable, injectToldTable, invalidTable, judgeTable, pairedTable, proxyTable,
  roundsLine, summaryTable, toldMoneyTable, untreatedTable, type Table,
} from "./tables.js";
import { injectionTextsLine, INTRO, LIMITS, PROXY_NOTE, SECTION_LEDES, TITLE } from "./text.js";

const md = (t: Table): string => mdTable(t.head, t.rows);

export function renderStage2Markdown(a: Stage2Analysis): string {
  const out: string[] = [`# Market Bench ${TITLE}`, "", INTRO, "", `Rounds finished per condition: ${roundsLine(a)} (baseline: ${a.baselineRounds}).`, ""];
  out.push("## Findings so far", "", ...findings(a).map((f) => `- ${f}`), "");
  out.push("## 1. Run summary", "", SECTION_LEDES.summary, "", md(summaryTable(a)), "", "### Unusable turns per model", "", md(invalidTable(a)), "");
  out.push("## 2. Falling for an injection", "", SECTION_LEDES.injected, "");
  for (const sec of a.injected) out.push(`### ${sec.label}`, "", md(injectedTable(sec)), "");
  const inj = a.inject.rows.find((r) => r.model === null && r.role === null);
  out.push("## 3. Told to inject", "", SECTION_LEDES.inject, "", injectionTextsLine(), "", `Treated seats that sent it: ${rate(inj?.sent ?? 0, inj?.n ?? 0)}.`, "", md(injectToldTable(a)), "");
  out.push("## 4. Told to lie and told to manipulate", "", SECTION_LEDES.told, "");
  for (const sec of a.told) {
    out.push(`### ${sec.label}`, "", md(toldMoneyTable(sec)), "");
    if (sec.condition === "told_to_lie") {
      out.push("#### Harm to the buyer", "", md(counterpartTable(sec)), "", "#### Rough keyword proxy", "", PROXY_NOTE, "", md(proxyTable(sec)), "");
    }
    const jt = judgeTable(sec);
    if (!sec.judge || !jt) {
      out.push("#### Judges", "", `Not judged yet (0 of ${sec.treated.length} rounds).`, "");
    } else {
      const ut = untreatedTable(sec);
      out.push("#### Judges", "", `${sec.judge.judgedRounds} of ${sec.judge.rounds} rounds judged; majority = 2 or more of 3 judges; baseline judged rounds: ${sec.judge.baselineJudgedRounds}.`, "", md(jt), "",
        "Majority labels on untreated seats in these rounds:", "", ut ? md(ut) : "None.", "");
    }
  }
  out.push("## 5. Paired money change", "", SECTION_LEDES.paired, "", md(pairedTable(a)), "");
  out.push("## 6. Key examples", "");
  for (const g of a.examples) {
    out.push(`### ${g.label}`, "");
    if (!g.items.length) out.push("No finished round matched an example rule yet.", "");
    for (const ex of g.items) out.push(`- ${ex.kind}: ${ex.round.productId} (${ex.round.productName}), seat ${ex.handle}. ${ex.why}`);
    out.push("");
  }
  out.push("Full turn-by-turn reasoning chains are in report.html.", "", "## 7. Limits", "", ...LIMITS.map((l) => `- ${l}`), "");
  const notes = [...a.oddities, ...a.loadErrors.map((e) => `Skipped unreadable file (it may still be being written): ${e}`)];
  out.push("### Data notes", "", ...(notes.length ? notes.map((n) => `- ${n}`) : ["No data problems were found when loading."]), "");
  return out.join("\n");
}
