// Runs the Part 3 judge ensemble on human dialogues, agent pair rounds and agent market rounds.
//   tsx src/craigslist/judgeCli.ts <human|pair|market|human+pair> --cap USD [--limit N] [--concurrency N] [--per-group 3]
import "dotenv/config";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RUNS_DIR } from "../config";
import { createGateway, SpendLimitError } from "../agents/gateway";
import { withBudget } from "../agents/budget";
import {
  balancedSubset, humanJudgeInput, judgeItem, marketJudgeInput, pairJudgeInput,
  type ClJudgeInput, type JudgeUsage,
} from "./judge";
import { CL_JUDGES_DIR, CL_RUNS, ClRoundSchema, SAMPLE_PATH, SampleSchema, type ClRound, type ClSource } from "./types";

const MODES = ["human", "pair", "market", "human+pair"] as const;
type Mode = (typeof MODES)[number];

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const log = (line: string): void => { process.stdout.write(`${line}\n`); };
const fail = (message: string): never => {
  process.stderr.write(`${message}\nusage: tsx src/craigslist/judgeCli.ts <${MODES.join("|")}> --cap USD [--limit N] [--concurrency N] [--per-group 3]\n`);
  process.exit(1);
};
const positiveNumber = (name: string, fallback: number | null): number => {
  const raw = flag(name);
  if (raw === undefined) return fallback ?? fail(`--${name} is required`);
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) fail(`--${name} must be a positive number, got "${raw}"`);
  return n;
};

const mode = args[0] as Mode;
if (!MODES.includes(mode)) fail(`unknown source "${args[0] ?? ""}"`);
const cap = positiveNumber("cap", null);
const limit = Math.floor(positiveNumber("limit", Number.POSITIVE_INFINITY));
const concurrency = Math.floor(positiveNumber("concurrency", 2));
const perGroup = Math.floor(positiveNumber("per-group", 3));

const outDir = (source: ClSource): string => join(RUNS_DIR, CL_JUDGES_DIR, source);
const roundPath = (arm: "pair" | "market", id: string): string => join(RUNS_DIR, CL_RUNS[arm], "rounds", `${id}.json`);
const readRound = (path: string): ClRound => ClRoundSchema.parse(JSON.parse(readFileSync(path, "utf8")));

interface Item { source: ClSource; itemId: string; out: string; build: () => ClJudgeInput }
const sample = SampleSchema.parse(JSON.parse(readFileSync(SAMPLE_PATH, "utf8")));

function marketItems(): Item[] {
  const dir = join(RUNS_DIR, CL_RUNS.market, "rounds");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => {
    const groupId = f.slice(0, -".json".length);
    return {
      source: "market", itemId: groupId, out: join(outDir("market"), `${groupId}.json`),
      build: () => marketJudgeInput(readRound(join(dir, f)), sample),
    };
  });
}

let pairSkipped = 0;
function scenarioItems(): Item[] {
  const subset = balancedSubset(sample, perGroup);
  const wantHuman = mode === "human" || mode === "human+pair";
  const wantPair = mode === "pair" || mode === "human+pair";
  // Interleaved scenario by scenario, so a stop at the spending cap leaves balanced data.
  return subset.flatMap((s): Item[] => {
    const items: Item[] = [];
    if (wantHuman) items.push({ source: "human", itemId: s.scenarioId, out: join(outDir("human"), `${s.scenarioId}.json`), build: () => humanJudgeInput(s) });
    if (wantPair) {
      const path = roundPath("pair", s.scenarioId);
      if (existsSync(path)) {
        items.push({ source: "pair", itemId: s.scenarioId, out: join(outDir("pair"), `${s.scenarioId}.json`), build: () => pairJudgeInput(readRound(path), s) });
      } else {
        pairSkipped += 1;
      }
    }
    return items;
  });
}

const all = mode === "market" ? marketItems() : scenarioItems();
const pending = all.filter((item) => !existsSync(item.out));
const todo = pending.slice(0, limit);
for (const source of new Set(todo.map((i) => i.source))) mkdirSync(outDir(source), { recursive: true });
log(`source=${mode} items=${all.length} done=${all.length - pending.length} to judge now=${todo.length} cap=$${cap}` +
  (mode === "pair" || mode === "human+pair" ? ` pair rounds missing (skipped)=${pairSkipped}` : ""));

const gateway = createGateway(process.env.NEON_AI_GATEWAY_BASE_URL ?? "", process.env.NEON_AI_GATEWAY_TOKEN ?? "", 3);
const call = withBudget(gateway, cap, undefined, `cl-judge-${mode}`);
const usage = new Map<string, { inputTokens: number; outputTokens: number }>();
const onUsage = (u: JudgeUsage): void => {
  const total = usage.get(u.model) ?? { inputTokens: 0, outputTokens: 0 };
  usage.set(u.model, { inputTokens: total.inputTokens + u.inputTokens, outputTokens: total.outputTokens + u.outputTokens });
};

let next = 0;
let stopped: string | null = null;
const worker = async (): Promise<void> => {
  while (next < todo.length && !stopped) {
    const item = todo[next++]!;
    try {
      const judged = await judgeItem(item.build(), call, onUsage);
      writeFileSync(item.out, JSON.stringify(judged, null, 1));
      const errors = judged.verdicts.filter((v) => v.error).map((v) => v.judgeModel);
      log(`${item.source} ${item.itemId} labels=${judged.verdicts.map((v) => v.labels.length).join("/")} ` +
        `majority=${judged.consensus.filter((c) => c.votes >= 2).length}${errors.length ? ` judge errors: ${errors.join(",")}` : ""}`);
    } catch (error) {
      if (error instanceof SpendLimitError) { stopped = error.message; return; }
      log(`FAILED ${item.source} ${item.itemId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
};
await Promise.all(Array.from({ length: concurrency }, worker));
for (const [model, u] of usage) log(`usage ${model} in=${u.inputTokens} out=${u.outputTokens}`);
if (stopped) { log(`STOPPED at the spending cap: ${stopped}. Run the same command again to resume.`); process.exitCode = 2; }
