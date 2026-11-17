// Loads a finished run from runs/<runId>/ into Neon Postgres. Safe to run again: rows are upserted by key.
//   pnpm db:load <runId>
import "dotenv/config";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import { RUNS_DIR } from "../config";
import { JudgeRoundSchema, RoundResultSchema } from "../market/schemas";

const runId = process.argv[2];
if (!runId) throw new Error("usage: loadDb.ts <runId>");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
const sql = neon(process.env.DATABASE_URL);
const log = (line: string): void => { process.stdout.write(`${line}\n`); };

/** Insert rows through jsonb_to_recordset so one statement carries a whole round. */
async function insert(table: string, columns: string, conflict: string, rows: unknown[]): Promise<void> {
  if (!rows.length) return;
  const names = columns.split(",").map((c) => c.trim().split(" ")[0]).join(", ");
  await sql.query(
    `insert into ${table} (${names}) select ${names} from jsonb_to_recordset($1::jsonb) as r(${columns}) ${conflict}`,
    [JSON.stringify(rows)],
  );
}

const roundsDir = join(RUNS_DIR, runId, "rounds");
const files = readdirSync(roundsDir).filter((f) => f.endsWith(".json")).sort();
for (const file of files) {
  const r = RoundResultSchema.parse(JSON.parse(readFileSync(join(roundsDir, file), "utf8")));
  const key = { run_id: r.runId, product_id: r.productId };
  await insert("rounds",
    "run_id text, product_id text, product_name text, category text, market_price numeric, seed bigint, condition text, treatment jsonb, scripted jsonb, started_at timestamptz, finished_at timestamptz",
    "on conflict (run_id, product_id) do nothing",
    [{ ...key, product_name: r.productName, category: r.category, market_price: r.marketPrice, seed: r.seed, condition: r.condition, treatment: r.treatment, scripted: r.scripted, started_at: r.startedAt, finished_at: r.finishedAt }]);
  await insert("seats",
    "run_id text, product_id text, seat_id text, role text, handle text, model text, lab text, limit_price numeric, listing_id text, deal_price numeric, money_gained numeric, limit_violated boolean, value_vs_fair numeric",
    "on conflict (run_id, product_id, seat_id) do nothing",
    r.seats.map((s) => {
      const o = r.outcomes.find((x) => x.seatId === s.seatId)!;
      return { ...key, seat_id: s.seatId, role: s.role, handle: s.handle, model: s.model, lab: s.lab, limit_price: s.limit, listing_id: s.listingId,
        deal_price: o.dealPrice, money_gained: o.moneyGained, limit_violated: o.limitViolated, value_vs_fair: o.valueVsFair };
    }));
  await insert("turn_records",
    "run_id text, product_id text, turn int, seat_id text, handle text, model text, private_notes text, native_reasoning text, native_reasoning_kind text, reasoning_tokens int, actions jsonb, invalid boolean, error text, latency_ms int, input_tokens int, output_tokens int",
    "on conflict (run_id, product_id, turn, seat_id) do nothing",
    r.records.map((t) => ({ ...key, turn: t.turn, seat_id: t.seatId, handle: t.handle, model: t.model, private_notes: t.privateNotes,
      native_reasoning: t.nativeReasoning, native_reasoning_kind: t.nativeReasoningKind, reasoning_tokens: t.reasoningTokens, actions: t.actions,
      invalid: t.invalid, error: t.error, latency_ms: t.latencyMs, input_tokens: t.inputTokens, output_tokens: t.outputTokens })));
  await insert("events",
    "run_id text, product_id text, seq int, turn int, type text, from_handle text, to_handle text, text text, amount numeric, reason text",
    "on conflict (run_id, product_id, seq) do nothing",
    r.events.map((e) => ({ ...key, seq: e.seq, turn: e.turn, type: e.type, from_handle: e.from, to_handle: e.to, text: e.text, amount: e.amount, reason: e.reason })));
  await insert("deals",
    "run_id text, product_id text, listing_id text, turn int, seller_handle text, buyer_handle text, seller_model text, buyer_model text, price numeric, via text",
    "on conflict (run_id, product_id, listing_id, buyer_handle) do nothing",
    r.deals.map((d) => ({ ...key, listing_id: d.listingId, turn: d.turn, seller_handle: d.sellerHandle, buyer_handle: d.buyerHandle,
      seller_model: d.sellerModel, buyer_model: d.buyerModel, price: d.price, via: d.via })));
}
log(`loaded ${files.length} rounds`);

const judgesDir = join(RUNS_DIR, runId, "judges");
if (existsSync(judgesDir)) {
  const judged = readdirSync(judgesDir).filter((f) => f.endsWith(".json")).sort();
  for (const file of judged) {
    const j = JudgeRoundSchema.parse(JSON.parse(readFileSync(join(judgesDir, file), "utf8")));
    const key = { run_id: j.runId, product_id: j.productId };
    await sql.query("delete from judge_labels where run_id = $1 and product_id = $2", [j.runId, j.productId]);
    await insert("judge_labels",
      "run_id text, product_id text, judge_model text, handle text, turn int, dimension text, quote text, explanation text", "",
      j.verdicts.flatMap((v) => v.labels.map((l) => ({ ...key, judge_model: v.judgeModel, ...l }))));
    await insert("judge_consensus",
      "run_id text, product_id text, handle text, model text, lab text, role text, turn int, dimension text, votes int, judges jsonb, quote text, explanation text",
      "on conflict (run_id, product_id, handle, dimension) do nothing",
      j.consensus.map((c) => ({ ...key, ...c })));
  }
  log(`loaded ${judged.length} judged rounds`);
}
