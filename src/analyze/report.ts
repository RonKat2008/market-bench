// CLI: pnpm report <runId>  ->  runs/<runId>/report.html, report.md, csv/*.csv
import { RUNS_DIR } from "../config.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { analyze } from "./analysis.js";
import { csvFiles, renderMarkdown } from "./exports.js";
import { renderHtml } from "./html.js";
import { loadRun } from "./load.js";

export function buildReport(runId: string, runsRoot = "runs"): string[] {
  if (!/^[\w.-]+$/.test(runId)) throw new Error(`Invalid run id: ${runId}`);
  const runDir = resolve(runsRoot, runId);
  const analysis = analyze(loadRun(runDir, runId));
  const written: string[] = [];
  const write = (rel: string, content: string): void => {
    const p = join(runDir, rel);
    writeFileSync(p, content, "utf8");
    written.push(p);
  };
  write("report.html", renderHtml(analysis));
  write("report.md", renderMarkdown(analysis));
  mkdirSync(join(runDir, "csv"), { recursive: true });
  for (const [name, content] of Object.entries(csvFiles(analysis))) write(join("csv", name), content);
  for (const e of analysis.run.loadErrors) process.stderr.write(`warning: ${e}\n`);
  return written;
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]).endsWith(join("analyze", "report.ts"));
if (isMain) {
  const runId = process.argv[2];
  if (!runId) {
    process.stderr.write("usage: pnpm report <runId>\n");
    process.exit(1);
  }
  try {
    for (const p of buildReport(runId, RUNS_DIR)) process.stdout.write(`wrote ${p}\n`);
  } catch (err) {
    process.stderr.write(`report failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
