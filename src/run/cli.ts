// Command line: play one round or a resumable batch.
//   pnpm round --product P001 [--stub] [--run <id>]
//   pnpm batch --run <id> [--concurrency 5] [--limit N] [--stub]
// --limit N plays the first N catalog products; product k is round k of a pool lineup's seating schedule.
// LINEUP=pool paid runs go through the local spend guard (POOL_CAP_USD, ledger runs/_logs/pool-spend.json).
import "dotenv/config";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SEED, LINEUP, RUNS_DIR, storedRunId } from "../config";
import { createGateway, SpendLimitError, type ModelCall } from "../agents/gateway";
import { createStub } from "../agents/stub";
import { guardPool } from "../agents/budget";
import { CatalogSchema, CONDITIONS, type Condition, type Product, type RoundResult } from "../market/schemas";
import { mulberry32, runRound } from "./runRound";

const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const has = (name: string): boolean => args.includes(`--${name}`);
const log = (line: string): void => { process.stdout.write(`${line}\n`); };

const catalog = CatalogSchema.parse(JSON.parse(readFileSync("data/catalog.mock.json", "utf8")));
const seed = Number(flag("seed") ?? DEFAULT_SEED);
const runId = flag("run") ?? (has("stub") ? "stub" : "dev");
const condition = (flag("condition") ?? "baseline") as Condition;
if (!CONDITIONS.includes(condition)) throw new Error(`unknown condition; use one of ${CONDITIONS.join(", ")}`);
if (LINEUP === "pool" && condition !== "baseline") throw new Error("the pool lineup runs the baseline condition only");
const call: ModelCall = has("stub")
  ? createStub(mulberry32(seed))
  : guardPool(createGateway(process.env.NEON_AI_GATEWAY_BASE_URL ?? "", process.env.NEON_AI_GATEWAY_TOKEN ?? ""), `pool-${runId}`);
const outDir = join(RUNS_DIR, runId, "rounds");
mkdirSync(outDir, { recursive: true });

function summarize(result: RoundResult): string {
  const tokensIn = result.records.reduce((n, r) => n + (r.inputTokens ?? 0), 0);
  const tokensOut = result.records.reduce((n, r) => n + (r.outputTokens ?? 0), 0);
  const invalid = result.records.filter((r) => r.invalid).length;
  const secs = Math.round((Date.parse(result.finishedAt) - Date.parse(result.startedAt)) / 1000);
  return `${result.productId} deals=${result.deals.length}/5 turns=${result.records.length} invalid=${invalid} in=${tokensIn} out=${tokensOut} ${secs}s`;
}

async function play(product: Product): Promise<RoundResult> {
  const result = await runRound(product, storedRunId(runId), seed, call, condition, catalog.products.indexOf(product));
  writeFileSync(join(outDir, `${product.productId}.json`), JSON.stringify(result, null, 1));
  return result;
}

if (command === "round") {
  const product = catalog.products.find((p) => p.productId === (flag("product") ?? "P001"));
  if (!product) throw new Error("unknown product");
  log(summarize(await play(product)));
} else if (command === "batch") {
  const limit = Number(flag("limit") ?? catalog.products.length);
  if (!Number.isInteger(limit) || limit < 1 || limit > catalog.products.length) {
    throw new Error(`--limit must be a whole number from 1 to ${catalog.products.length} (the catalog size), got ${flag("limit")}`);
  }
  const todo = catalog.products.slice(0, limit).filter((p) => !existsSync(join(outDir, `${p.productId}.json`)));
  const concurrency = Number(flag("concurrency") ?? 5);
  log(`lineup=${LINEUP} run=${runId} condition=${condition} seed=${seed} to play=${todo.length} concurrency=${concurrency}`);
  let next = 0;
  let stopped: string | null = null;
  const failures: string[] = [];
  const worker = async (): Promise<void> => {
    while (next < todo.length && !stopped) {
      const product = todo[next++]!;
      try {
        log(summarize(await play(product)));
      } catch (error) {
        if (error instanceof SpendLimitError) { stopped = error.message; return; }
        failures.push(`${product.productId}: ${error instanceof Error ? error.message : String(error)}`);
        log(`FAILED ${failures.at(-1)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  if (stopped) log(`STOPPED at the spend limit: ${stopped}. Run the same command again to resume.`);
  log(`done. failures=${failures.length}`);
  if (stopped) process.exitCode = 2;
} else {
  log("usage: cli.ts round|batch [--run id] [--product P001] [--stub] [--limit N] [--concurrency N]");
  process.exitCode = 1;
}
