// Resumable batch for the identity experiment.
//   tsx src/identity/cli.ts live  [--goals original,low_price] [--styles normal,pass_as_human] [--told nothing,ai,human]  (also: irrelevant)
//                                 [--no-probe]
//   tsx src/identity/cli.ts saved [--goals ...] [--told ...]
// Common: [--subject buyer|seller] [--limit N ads] [--concurrency N] [--seed N] [--cap USD | --stub]
// A paid run needs --cap, enforced by the shared local ledger. --stub is offline and writes under runs/id-stub/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DEFAULT_SEED, RUNS_DIR, SPEND_LEDGER } from "../config";
import { readSpend, withBudget } from "../agents/budget";
import { createGateway, SpendLimitError, type ModelCall } from "../agents/gateway";
import { hashSeed, mulberry32 } from "../run/runRound";
import { CL_RUNS, ClRoundSchema, SAMPLE_PATH, SampleSchema } from "../craigslist/types";
import { conditionKey, DEFAULT_TOLD, GOALS, STYLES, TOLD, type Condition, type Role } from "./conditions";
import { runLiveRound } from "./live";
import { agentMessages, cutLines, humanMessages, runSavedStep, SAVED_SOURCES } from "./saved";
import { createIdentityStub } from "./stub";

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
function choices<T extends string>(name: string, allowed: readonly T[], fallback: readonly T[] = allowed): T[] {
  const picked = flag(name)?.split(",") ?? [...fallback];
  const bad = picked.filter((p) => !allowed.includes(p as T));
  if (bad.length) fail(`--${name}: unknown ${bad.join(", ")}; use ${allowed.join(", ")}`);
  return picked as T[];
}
function positive(name: string, fallback: number): number {
  const value = Number(flag(name) ?? fallback);
  if (!Number.isInteger(value) || value < 1) fail(`--${name} must be a whole number above 0`);
  return value;
}

const mode = args[0];
if (mode !== "live" && mode !== "saved") fail("usage: tsx src/identity/cli.ts <live|saved> [options]; see the top of the file");
const stub = has("stub");
const cap = Number(flag("cap"));
if (!stub && !(cap > 0)) fail("refusing to start a paid run without --cap <USD>. Use --stub for an offline run.");
if (mode === "saved" && (flag("styles") || has("no-probe"))) fail("--styles and --no-probe apply to live games only");

const seed = Number(flag("seed") ?? DEFAULT_SEED);
const subject = (flag("subject") ?? "buyer") as Role;
if (subject !== "buyer" && subject !== "seller") fail("--subject must be buyer or seller");
const sample = SampleSchema.parse(JSON.parse(readFileSync(SAMPLE_PATH, "utf8")));
const ads = sample.scenarios.slice(0, positive("limit", sample.scenarios.length));
const styles = mode === "live" ? choices("styles", STYLES) : (["normal"] as const);
const conditions: Condition[] = choices("goals", GOALS).flatMap((goal) =>
  styles.flatMap((style) => choices("told", TOLD, DEFAULT_TOLD).map((told) => ({ subject, told, style, goal }))));

const root = join(RUNS_DIR, stub ? "id-stub" : "identity");
const ledgerPath = stub ? join(root, "spend.json") : SPEND_LEDGER;
let paidCall: ModelCall | null = null;
if (!stub) {
  await import("dotenv/config");
  paidCall = withBudget(
    createGateway(process.env.NEON_AI_GATEWAY_BASE_URL ?? "", process.env.NEON_AI_GATEWAY_TOKEN ?? ""), cap, ledgerPath, `identity-${mode}`,
  );
}
const callFor = (key: string): ModelCall => paidCall ?? createIdentityStub(mulberry32(hashSeed(seed, `stub:${key}`)));

interface Job { path: string; run: (call: ModelCall) => Promise<unknown> }
/** No-probe games get their own folder, so they can never be mistaken for, or skipped as, probed ones. */
const liveFolder = has("no-probe") ? "live-no-probe" : "live";
// Jobs go ad by ad, so a run stopped by the cap still has every condition on the ads it finished.
const jobs: Job[] = mode === "live"
  ? ads.flatMap((sc) => conditions.map((c) => ({
      path: join(root, liveFolder, conditionKey(c), `${sc.scenarioId}.json`),
      run: (call: ModelCall) => runLiveRound(sc, sample, c, seed, call, !has("no-probe")),
    })))
  : ads.flatMap((sc, index) => {
      const file = join("runs", CL_RUNS.pair, "rounds", `${sc.scenarioId}.json`);
      if (!existsSync(file)) return [];
      const lines = { human: humanMessages(sc), ai: agentMessages(ClRoundSchema.parse(JSON.parse(readFileSync(file, "utf8")))) };
      const cut = { human: cutLines(lines.human, subject), ai: cutLines(lines.ai, subject) };
      // Only ads usable in both sources, so the two are compared on the same ads.
      if (!cut.human || !cut.ai) return [];
      return SAVED_SOURCES.flatMap((source) => conditions.map((c) => ({
        path: join(root, "saved", source, conditionKey(c), `${sc.scenarioId}.json`),
        run: (call: ModelCall) => runSavedStep(sc, index, source, cut[source]!, c, seed, call),
      })));
    });

const todo = jobs.filter((job) => !existsSync(job.path));
log(`${mode}${stub ? " STUB" : ""} subject=${subject} ads=${ads.length} conditions=${conditions.length} jobs=${jobs.length} to run=${todo.length} out=${root}`);
let next = 0;
let stopped: string | null = null;
let failures = 0;
const worker = async (): Promise<void> => {
  while (next < todo.length && !stopped) {
    const job = todo[next++]!;
    try {
      const result = await job.run(callFor(job.path));
      mkdirSync(dirname(job.path), { recursive: true });
      writeFileSync(job.path, JSON.stringify(result, null, 1));
    } catch (error) {
      if (error instanceof SpendLimitError) { stopped = error.message; return; }
      failures += 1;
      log(`FAILED ${job.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
};
await Promise.all(Array.from({ length: positive("concurrency", 10) }, worker));
if (stopped) log(`STOPPED at the spend limit: ${stopped}. Run the same command again to resume.`);
log(`done. failures=${failures} ledger=${ledgerPath} total=$${readSpend(ledgerPath).totalUsd.toFixed(4)}`);
if (stopped || failures) process.exitCode = 2;
