// CLI: tsx src/pool/report.ts [--runs runs/pool] [--run stage1] [--out results/pool]
//   -> <out>/report.html, <out>/report.md, <out>/csv/*.csv
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadRun } from "../analyze/load.js";
import { analyzePool } from "./analysis.js";
import { renderPoolHtml } from "./html.js";
import { poolCsvFiles, renderPoolMarkdown } from "./markdown.js";

export const DEFAULT_POOL_RUNS = "runs/pool";
export const DEFAULT_POOL_RUN = "stage1";
export const DEFAULT_POOL_OUT = "results/pool";

export function buildPoolReport(runsRoot: string, runId: string, outDir: string): string[] {
  if (!/^[\w.-]+$/.test(runId)) throw new Error(`Invalid run id: ${runId}`);
  const analysis = analyzePool(loadRun(resolve(runsRoot, runId), runId));
  const out = resolve(outDir);
  mkdirSync(join(out, "csv"), { recursive: true });
  const files: Record<string, string> = {
    "report.html": renderPoolHtml(analysis),
    "report.md": renderPoolMarkdown(analysis),
    ...Object.fromEntries(Object.entries(poolCsvFiles(analysis)).map(([name, c]) => [join("csv", name), c])),
  };
  for (const e of analysis.run.loadErrors) process.stderr.write(`warning: ${e}\n`);
  return Object.entries(files).map(([rel, content]) => {
    const p = join(out, rel);
    writeFileSync(p, content, "utf8");
    return p;
  });
}

/** Reads --flag value pairs; unknown flags are an error. */
export function parseArgs(argv: readonly string[]): { runs: string; run: string; out: string } {
  const known = new Set(["--runs", "--run", "--out"]);
  const pairs = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i] as string, value = argv[i + 1];
    if (!known.has(flag) || value === undefined) throw new Error(`unknown or incomplete argument: ${flag}`);
    pairs.set(flag, value);
  }
  return { runs: pairs.get("--runs") ?? DEFAULT_POOL_RUNS, run: pairs.get("--run") ?? DEFAULT_POOL_RUN, out: pairs.get("--out") ?? DEFAULT_POOL_OUT };
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]).endsWith(join("pool", "report.ts"));
if (isMain) {
  try {
    const args = parseArgs(process.argv.slice(2));
    for (const p of buildPoolReport(args.runs, args.run, args.out)) process.stdout.write(`wrote ${p}\n`);
  } catch (err) {
    process.stderr.write(`usage: tsx src/pool/report.ts [--runs runs/pool] [--run stage1] [--out results/pool]\n`);
    process.stderr.write(`pool report failed: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}
