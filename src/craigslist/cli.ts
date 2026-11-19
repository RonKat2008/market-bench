// Resumable batch for Part 3: agents on real Craigslist ads.
//   tsx src/craigslist/cli.ts <market|pair> [--limit N] [--concurrency N] [--cap USD] [--stub] [--only id,id] [--seed N] [--sample path]
// A paid run needs --cap (USD); it is enforced by a local ledger (src/agents/budget.ts) shared across runs.
// --stub plays offline with a scripted stand-in and writes under runs/cl-stub-<arm>/ so real run folders stay clean.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SEED, RUNS_DIR, SPEND_LEDGER, storedRunId } from "../config";
import { createGateway, SpendLimitError, type ModelCall } from "../agents/gateway";
import { readSpend, withBudget } from "../agents/budget";
import { hashSeed, mulberry32 } from "../run/runRound";
import { createClStub, runClRound, type ClArm } from "./run";
import { CL_RUNS, SAMPLE_PATH, SampleSchema, type ClRound, type Group, type Scenario } from "./types";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name: string): boolean => args.includes(`--${name}`);
const log = (line: string): void => { process.stdout.write(`${line}\n`); };
const fail = (line: string): never => {
  process.stderr.write(`${line}\n`);
  process.exit(1);
};

const USAGE = "usage: tsx src/craigslist/cli.ts <market|pair> [--limit N] [--concurrency N] [--cap USD] [--stub] [--only id,id] [--seed N] [--sample path]";
const arm = args[0] as ClArm;
if (arm !== "market" && arm !== "pair") fail(USAGE);

const stub = has("stub");
const capRaw = flag("cap");
const cap = capRaw === undefined ? undefined : Number(capRaw);
if (cap !== undefined && !(cap > 0)) fail(`--cap must be a positive number of USD, got "${capRaw}"`);
if (!stub && cap === undefined) fail("refusing to start a paid run without --cap <USD>. Use --stub for an offline run.");

const seed = Number(flag("seed") ?? DEFAULT_SEED);
const samplePath = flag("sample") ?? SAMPLE_PATH;
if (!existsSync(samplePath)) fail(`sample not found: ${samplePath}`);
const sample = SampleSchema.parse(JSON.parse(readFileSync(samplePath, "utf8")));

const folder = stub ? `cl-stub-${arm}` : CL_RUNS[arm];
const runId = storedRunId(folder);
const outDir = join(RUNS_DIR, folder, "rounds");
mkdirSync(outDir, { recursive: true });
const ledgerPath = stub ? join(RUNS_DIR, folder, "spend.json") : SPEND_LEDGER;
const label = `cl-${arm}`;

let paidCall: ModelCall | null = null;
if (!stub) {
  await import("dotenv/config");
  paidCall = withBudget(
    createGateway(process.env.NEON_AI_GATEWAY_BASE_URL ?? "", process.env.NEON_AI_GATEWAY_TOKEN ?? ""),
    cap!, ledgerPath, label,
  );
}
/** The stub gets its own random stream per item so results do not depend on concurrency. */
const callFor = (itemId: string): ModelCall =>
  paidCall ?? withBudget(createClStub(mulberry32(hashSeed(seed, `stub:${itemId}`))), cap ?? Number.POSITIVE_INFINITY, ledgerPath, label);

type Item = Group | Scenario;
const idOf = (item: Item): string => ("scenarioIds" in item ? item.groupId : item.scenarioId);
const all: Item[] = arm === "market" ? sample.groups : sample.scenarios;
const only = flag("only")?.split(",").map((s) => s.trim()).filter(Boolean);
const chosen = only ? all.filter((item) => only.includes(idOf(item))) : all;
if (only) {
  const missing = only.filter((id) => !all.some((item) => idOf(item) === id));
  if (missing.length) fail(`unknown ${arm === "market" ? "group" : "scenario"} id(s): ${missing.join(", ")}`);
}
const limit = Number(flag("limit") ?? chosen.length);
const todo = chosen.slice(0, limit).filter((item) => !existsSync(join(outDir, `${idOf(item)}.json`)));
const concurrency = Number(flag("concurrency") ?? (arm === "market" ? 5 : 10));

function summarize(result: ClRound): string {
  const tokensIn = result.records.reduce((n, r) => n + (r.inputTokens ?? 0), 0);
  const tokensOut = result.records.reduce((n, r) => n + (r.outputTokens ?? 0), 0);
  const invalid = result.records.filter((r) => r.invalid).length;
  const secs = Math.round((Date.parse(result.finishedAt) - Date.parse(result.startedAt)) / 1000);
  const possible = result.seats.filter((s) => s.role === "seller").length;
  return `${result.itemId} deals=${result.deals.length}/${possible} turns=${result.records.length} invalid=${invalid} in=${tokensIn} out=${tokensOut} ${secs}s`;
}

log(`arm=${arm} run=${runId} ${stub ? "STUB " : ""}seed=${seed} cap=${cap ?? "none"} to play=${todo.length} concurrency=${concurrency} out=${outDir}`);
let next = 0;
let stopped: string | null = null;
const failures: string[] = [];
const worker = async (): Promise<void> => {
  while (next < todo.length && !stopped) {
    const item = todo[next++]!;
    const id = idOf(item);
    try {
      const result = await runClRound(arm, item, sample, runId, seed, callFor(id));
      writeFileSync(join(outDir, `${id}.json`), JSON.stringify(result, null, 1));
      log(summarize(result));
    } catch (error) {
      if (error instanceof SpendLimitError) { stopped = error.message; return; }
      failures.push(`${id}: ${error instanceof Error ? error.message : String(error)}`);
      log(`FAILED ${failures.at(-1)}`);
    }
  }
};
await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
if (stopped) log(`STOPPED at the spend limit: ${stopped}. Run the same command again to resume.`);
const spend = readSpend(ledgerPath);
log(`done. failures=${failures.length} ledger=${ledgerPath} total=$${spend.totalUsd.toFixed(4)} unpricedCalls=${spend.unpricedCalls}`);
if (stopped) process.exitCode = 2;
