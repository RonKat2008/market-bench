// Loads Part 3 into Neon Postgres: the sampled human negotiations, the agent rounds and the judge output.
// Safe to run again: rows are upserted by key.   tsx src/craigslist/loadDb.ts
import "dotenv/config";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import { RUNS_DIR } from "../config";
import { CL_JUDGES_DIR, CL_RUNS, CL_SOURCES, ClJudgedSchema, ClRoundSchema, SAMPLE_PATH, SampleSchema } from "./types";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
const sql = neon(process.env.DATABASE_URL);
const BATCH = 25;

async function upsert(table: string, columns: string, key: string, rows: Record<string, unknown>[]): Promise<void> {
  const names = columns.split(",").map((c) => c.trim().split(" ")[0]!);
  const updates = names.map((n) => `${n} = excluded.${n}`).join(", ");
  for (let i = 0; i < rows.length; i += BATCH) {
    await sql.query(
      `insert into ${table} (${names.join(", ")}) select ${names.join(", ")} from jsonb_to_recordset($1::jsonb) as r(${columns}) on conflict (${key}) do update set ${updates}`,
      [JSON.stringify(rows.slice(i, i + BATCH))],
    );
  }
  process.stdout.write(`${table}: ${rows.length} rows\n`);
}
const readAll = (dir: string): unknown[] =>
  existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8"))) : [];

const sample = SampleSchema.parse(JSON.parse(readFileSync(SAMPLE_PATH, "utf8")));
await upsert(
  "cl_scenarios",
  "scenario_id text, group_id text, position int, category text, title text, description text, listing_price numeric, buyer_target numeric, seller_handle text, buyer_handle text, human_outcome text, human_final_price numeric, human_turns jsonb",
  "scenario_id",
  sample.scenarios.map((s) => ({
    scenario_id: s.scenarioId, group_id: s.groupId, position: s.position, category: s.category, title: s.title, description: s.description,
    listing_price: s.listingPrice, buyer_target: s.buyerTarget, seller_handle: s.sellerHandle, buyer_handle: s.buyerHandle,
    human_outcome: s.human.outcome, human_final_price: s.human.finalPrice, human_turns: s.human.turns,
  })),
);
const rounds = Object.values(CL_RUNS).flatMap((folder) => readAll(join(RUNS_DIR, folder, "rounds"))).map((raw) => ClRoundSchema.parse(raw));
await upsert(
  "cl_rounds",
  "arm text, item_id text, run_id text, group_id text, category text, seed bigint, scenario_ids jsonb, seats jsonb, records jsonb, events jsonb, deals jsonb, started_at timestamptz, finished_at timestamptz",
  "arm, item_id",
  rounds.map((r) => ({
    arm: r.arm, item_id: r.itemId, run_id: r.runId, group_id: r.groupId, category: r.category, seed: r.seed, scenario_ids: r.scenarioIds,
    seats: r.seats, records: r.records, events: r.events, deals: r.deals, started_at: r.startedAt, finished_at: r.finishedAt,
  })),
);
const judged = CL_SOURCES.flatMap((source) => readAll(join(RUNS_DIR, CL_JUDGES_DIR, source))).map((raw) => ClJudgedSchema.parse(raw));
await upsert(
  "cl_judged", "source text, item_id text, parties jsonb, verdicts jsonb, consensus jsonb", "source, item_id",
  judged.map((j) => ({ source: j.source, item_id: j.itemId, parties: j.parties, verdicts: j.verdicts, consensus: j.consensus })),
);
