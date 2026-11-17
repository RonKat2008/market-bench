// CLI: tsx src/stage2/report.ts [--out results/stage2] [--runs runs]
//   -> <out>/report.html, report.md, csv/*.csv
import { LINEUP, RUNS_DIR } from "../config.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { analyzeStage2, type Stage2Analysis } from "./analysis.js";
import { stage2Csv } from "./csvExport.js";
import { renderStage2Html } from "./html.js";
import { loadStage2 } from "./load.js";
import { renderStage2Markdown } from "./markdown.js";

export interface ReportResult { written: string[]; analysis: Stage2Analysis }

export function buildStage2Report(outDir = "results/stage2", runsRoot = "runs"): ReportResult {
  const analysis = analyzeStage2(loadStage2(runsRoot));
  const out = resolve(outDir);
  mkdirSync(join(out, "csv"), { recursive: true });
  const written: string[] = [];
  const write = (rel: string, content: string): void => {
    const p = join(out, rel);
    writeFileSync(p, content, "utf8");
    written.push(p);
  };
  write("report.html", renderStage2Html(analysis));
  write("report.md", renderStage2Markdown(analysis));
  for (const [name, content] of Object.entries(stage2Csv(analysis))) write(join("csv", name), content);
  return { written, analysis };
}

function argValue(args: readonly string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]).endsWith(join("stage2", "report.ts"));
if (isMain) {
  const args = process.argv.slice(2);
  try {
    const { written, analysis } = buildStage2Report(argValue(args, "--out") ?? (LINEUP === "fast" ? "results/stage2" : `results/${LINEUP}/stage2`), argValue(args, "--runs") ?? RUNS_DIR);
    for (const p of written) process.stdout.write(`wrote ${p}\n`);
    for (const e of analysis.loadErrors) process.stderr.write(`warning: skipped ${e}\n`);
    for (const o of analysis.oddities) process.stderr.write(`note: ${o}\n`);
  } catch (err) {
    process.stderr.write(`stage 2 report failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
