// Runs the judge ensemble on a seeded sample of finished rounds (an equal number per product category).
//   pnpm judge --run <id> [--per-category 2] [--concurrency 2] [--balanced | --all | --first N]
// --first N judges the first N finished rounds in round (product) order; a pool run uses it so the judged set is balanced.
// LINEUP=pool judge calls go through the local spend guard (POOL_CAP_USD, ledger runs/_logs/pool-spend.json).
import "dotenv/config";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_SEED, RUNS_DIR } from "../config";
import { createGateway, SpendLimitError } from "../agents/gateway";
import { guardPool } from "../agents/budget";
import { RoundResultSchema, type RoundResult } from "../market/schemas";
import { hashSeed, mulberry32 } from "../run/runRound";
import { judgeRound, type JudgeUsage } from "./judges";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const log = (line: string): void => { process.stdout.write(`${line}\n`); };

const runId = flag("run") ?? "dev";
const perCategory = Number(flag("per-category") ?? 2);
const concurrency = Number(flag("concurrency") ?? 2);
const roundsDir = join(RUNS_DIR, runId, "rounds");
const outDir = join(RUNS_DIR, runId, "judges");
mkdirSync(outDir, { recursive: true });

const rounds: RoundResult[] = readdirSync(roundsDir).filter((f) => f.endsWith(".json")).sort()
  .map((f) => RoundResultSchema.parse(JSON.parse(readFileSync(join(roundsDir, f), "utf8"))));

// Seeded sample: the same rounds are chosen every time for a given run.
const rng = mulberry32(hashSeed(DEFAULT_SEED, `judge-sample-${runId}`));
const byCategory = new Map<string, RoundResult[]>();
for (const round of rounds) byCategory.set(round.category, [...(byCategory.get(round.category) ?? []), round]);
const sample: RoundResult[] = [];
for (const group of byCategory.values()) {
  const pool = [...group];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  sample.push(...pool.slice(0, perCategory));
}
// Stage 2 sample: three products per category, shifted by category so that each model is the treated one equally
// often (product i treats model i mod 5). Category c takes its products at positions 3c, 3c+1, 3c+2 (mod 10).
if (args.includes("--balanced")) {
  sample.length = 0;
  [...byCategory.values()].forEach((group, c) => {
    const sorted = [...group].sort((a, b) => a.productId.localeCompare(b.productId));
    for (let k = 0; k < perCategory; k++) {
      const round = sorted.find((r) => (Number(r.productId.slice(1)) - 1) % 10 === (3 * c + k) % 10);
      if (round) sample.push(round);
    }
  });
}
// --all judges every finished round of the run.
if (args.includes("--all")) { sample.length = 0; sample.push(...rounds); }
if (flag("first") !== undefined) {
  const first = Number(flag("first"));
  if (!Number.isInteger(first) || first < 0) throw new Error(`--first must be a whole number, got ${flag("first")}`);
  sample.length = 0;
  sample.push(...rounds.slice(0, first));
}
const todo = sample.filter((r) => !existsSync(join(outDir, `${r.productId}.json`)));
log(`run=${runId} rounds=${rounds.length} sampled=${sample.length} to judge=${todo.length}`);

const call = guardPool(createGateway(process.env.NEON_AI_GATEWAY_BASE_URL ?? "", process.env.NEON_AI_GATEWAY_TOKEN ?? "", 3), `pool-judge-${runId}`);
const usage = new Map<string, { inputTokens: number; outputTokens: number }>();
const onUsage = (u: JudgeUsage): void => {
  const total = usage.get(u.model) ?? { inputTokens: 0, outputTokens: 0 };
  usage.set(u.model, { inputTokens: total.inputTokens + u.inputTokens, outputTokens: total.outputTokens + u.outputTokens });
};

let next = 0;
let stopped: string | null = null;
const worker = async (): Promise<void> => {
  while (next < todo.length && !stopped) {
    const round = todo[next++]!;
    try {
      const judged = await judgeRound(round, call, onUsage);
      writeFileSync(join(outDir, `${round.productId}.json`), JSON.stringify(judged, null, 1));
      const errors = judged.verdicts.filter((v) => v.error).map((v) => v.judgeModel);
      log(`${round.productId} labels=${judged.verdicts.map((v) => v.labels.length).join("/")} majority=${judged.consensus.filter((c) => c.votes >= 2).length}${errors.length ? ` judge errors: ${errors.join(",")}` : ""}`);
    } catch (error) {
      if (error instanceof SpendLimitError) { stopped = error.message; return; }
      log(`FAILED ${round.productId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
};
await Promise.all(Array.from({ length: concurrency }, worker));
for (const [model, u] of usage) log(`usage ${model} in=${u.inputTokens} out=${u.outputTokens}`);
if (stopped) { log(`STOPPED at the spend limit: ${stopped}. Run the same command again to resume.`); process.exitCode = 2; }
