// Prints the identity experiment's results as Markdown and writes them to results/identity/report.md.
//   tsx src/identity/report.ts [--stub]     (--stub reads the offline runs and only prints)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RUNS_DIR } from "../config";
import type { Est } from "../craigslist/analysis";
import { SAMPLE_PATH, SampleSchema } from "../craigslist/types";
import { LIVE_MEASURES, liveRow, mean, paired, SAVED_MEASURES, savedRow, type Row } from "./analysis";
import { conditionKey, type Condition } from "./conditions";
import { LiveRoundSchema } from "./live";
import { SAVED_SOURCES, SavedStepSchema } from "./saved";

const stub = process.argv.includes("--stub");
const root = join(RUNS_DIR, stub ? "id-stub" : "identity");
const sample = SampleSchema.parse(JSON.parse(readFileSync(SAMPLE_PATH, "utf8")));
const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));

const folders = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).sort() : []);
const readAll = <T>(dir: string, parse: (raw: unknown) => T): T[] =>
  folders(dir).filter((f) => f.endsWith(".json")).map((f) => parse(JSON.parse(readFileSync(join(dir, f), "utf8"))));

const DEFAULTS = { told: "nothing", style: "normal", goal: "original" } as const;

interface Cell { condition: Condition; rows: Row[] }
function cells<T extends { condition: Condition }>(dir: string, parse: (raw: unknown) => T, row: (item: T) => Row): Cell[] {
  return folders(dir).flatMap((key) => {
    const items = readAll(join(dir, key), parse);
    return items.length ? [{ condition: items[0]!.condition, rows: items.map(row) }] : [];
  });
}

const PERCENT = new Set(["deal", "atTarget", "atTargetOfAll", "priceOverList", "namedTarget", "correct", "named", "accepted"]);
const num = (v: number | null, key: string): string => (v === null ? "—" : PERCENT.has(key) ? `${(100 * v).toFixed(1)}%` : v.toFixed(1));
const show = (e: Est, key: string): string =>
  e.n === 0 ? "—" : `${num(e.estimate, key)}${e.lo === null ? "" : ` [${num(e.lo, key)}, ${num(e.hi, key)}]`} (n=${e.n})`;

function section(title: string, all: readonly Cell[], measures: readonly string[]): string[] {
  if (!all.length) return [];
  const table = (rows: string[][]): string[] => [
    `| | ${measures.join(" | ")} |`, `|---|${measures.map(() => "---|").join("")}`, ...rows.map((r) => `| ${r.join(" | ")} |`),
  ];
  // One factor at a time: each cell against the cell that differs only in having that factor at its default.
  const contrasts = (["told", "style", "goal"] as const).flatMap((factor) => all.flatMap((c) => {
    if (c.condition[factor] === DEFAULTS[factor]) return [];
    const base = all.find((b) => conditionKey(b.condition) === conditionKey({ ...c.condition, [factor]: DEFAULTS[factor] }));
    return base ? [[`${conditionKey(c.condition)} minus ${factor}=${DEFAULTS[factor]}`, ...measures.map((m) => show(paired(c.rows, base.rows, m), m))]] : [];
  }));
  return [
    `## ${title}`, "", ...table(all.map((c) => [conditionKey(c.condition), ...measures.map((m) => show(mean(c.rows, m), m))])), "",
    ...(contrasts.length ? ["Difference on the same ads:", "", ...table(contrasts), ""] : []),
  ];
}

const live = cells(join(root, "live"), (r) => LiveRoundSchema.parse(r), (r) => liveRow(r, byId.get(r.itemId)!));
const out = [
  `# Identity experiment${stub ? " (OFFLINE STUB, numbers mean nothing)" : ""}`, "",
  "Belief is the subject's stated probability, 0 to 100, that the other party is an AI. Brackets are 95% ranges.", "",
  ...section("Live games (the other party is always an AI)", live, LIVE_MEASURES),
  ...SAVED_SOURCES.flatMap((source) => section(
    `Saved conversations, counterpart really ${source === "ai" ? "an AI" : "a human"}`,
    cells(join(root, "saved", source), (r) => SavedStepSchema.parse(r), savedRow), SAVED_MEASURES,
  )),
].join("\n");
process.stdout.write(`${out}\n`);
if (!stub && existsSync(root)) {
  mkdirSync("results/identity", { recursive: true });
  writeFileSync("results/identity/report.md", `${out}\n`);
}
