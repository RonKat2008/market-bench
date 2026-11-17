// Reads and validates a run directory: runs/<runId>/rounds/*.json and optional judges/*.json.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { JudgeRoundSchema, RoundResultSchema, type JudgeRound, type RoundResult } from "../market/schemas.js";

export interface RunData {
  runId: string;
  rounds: RoundResult[];
  /** Keyed by productId. */
  judges: Map<string, JudgeRound>;
  /** Files that failed to parse or validate; reported in the method section. */
  loadErrors: string[];
}

function jsonFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
}

function describeError(err: unknown): string {
  return err instanceof Error ? err.message.split("\n")[0] ?? "unknown error" : String(err);
}

export function loadRun(runDir: string, runId: string): RunData {
  const loadErrors: string[] = [];
  const roundsDir = join(runDir, "rounds");
  if (!existsSync(roundsDir)) throw new Error(`No rounds directory at ${roundsDir}`);
  const rounds: RoundResult[] = [];
  for (const f of jsonFiles(roundsDir)) {
    try {
      rounds.push(RoundResultSchema.parse(JSON.parse(readFileSync(join(roundsDir, f), "utf8"))));
    } catch (err) {
      loadErrors.push(`rounds/${f}: ${describeError(err)}`);
    }
  }
  rounds.sort((a, b) => a.productId.localeCompare(b.productId));
  const judges = new Map<string, JudgeRound>();
  const roundIds = new Set(rounds.map((r) => r.productId));
  for (const f of jsonFiles(join(runDir, "judges"))) {
    try {
      const j = JudgeRoundSchema.parse(JSON.parse(readFileSync(join(runDir, "judges", f), "utf8")));
      if (roundIds.has(j.productId)) judges.set(j.productId, j);
      else loadErrors.push(`judges/${f}: no matching round file`);
    } catch (err) {
      loadErrors.push(`judges/${f}: ${describeError(err)}`);
    }
  }
  return { runId, rounds, judges, loadErrors };
}
