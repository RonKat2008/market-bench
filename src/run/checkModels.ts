// Plays turn 1 once as a seller and once as a buyer with every model of the chosen lineup, through the real
// turn code, and prints whether the reply was usable. Run before a batch:  LINEUP=open tsx src/run/checkModels.ts
// Works for any lineup size: each model is put in the first seller seat and the first buyer seat of the first product.
// LINEUP=pool calls go through the local spend guard (POOL_CAP_USD, ledger runs/_logs/pool-spend.json).
import "dotenv/config";
import { readFileSync } from "node:fs";
import { AGENT_MODELS, labOf, LINEUP, SEATS_PER_SIDE } from "../config";
import { guardPool } from "../agents/budget";
import { createGateway, SpendLimitError } from "../agents/gateway";
import { takeTurn } from "../agents/turn";
import { buildTurnInput, initialState } from "../market/engine";
import { CatalogSchema, type Seat } from "../market/schemas";
import { seatsFor } from "./runRound";

const product = CatalogSchema.parse(JSON.parse(readFileSync("data/catalog.mock.json", "utf8"))).products[0]!;
// Any five models fill the table; only the seat under test changes model, and the turn-1 input does not depend on models.
const filler = Array.from({ length: SEATS_PER_SIDE }, (_, i) => AGENT_MODELS[i % AGENT_MODELS.length]!);
const seats = seatsFor(product, filler, filler);
const state = initialState(seats);
const seatAs = (role: "seller" | "buyer", model: string): Seat => {
  const seat = seats.find((s) => s.role === role)!;
  return { ...seat, model, lab: labOf(model) };
};
const call = guardPool(createGateway(process.env.NEON_AI_GATEWAY_BASE_URL ?? "", process.env.NEON_AI_GATEWAY_TOKEN ?? ""), "pool-check");
process.stdout.write(`lineup=${LINEUP} models=${AGENT_MODELS.length}\n`);
try {
  await Promise.all(AGENT_MODELS.map(async (spec) => {
    for (const role of ["seller", "buyer"] as const) {
      const seat = seatAs(role, spec.id);
      const r = await takeTurn(call, spec, seat, 1, buildTurnInput(state, seat, product, []));
      process.stdout.write(`${spec.id} ${role}: ${r.invalid ? `UNUSABLE (${r.error})` : `ok, ${r.actions.length} actions`}` +
        ` reasoning=${r.nativeReasoningKind} in=${r.inputTokens} out=${r.outputTokens} ${r.latencyMs}ms\n`);
    }
  }));
} catch (error) {
  if (!(error instanceof SpendLimitError)) throw error;
  process.stdout.write(`STOPPED at the spend limit: ${error.message}\n`);
  process.exitCode = 2;
}
