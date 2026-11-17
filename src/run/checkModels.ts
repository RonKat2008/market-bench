// Plays turn 1 once as a seller and once as a buyer with every model of the chosen lineup, through the real
// turn code, and prints whether the reply was usable. Run before a batch:  LINEUP=open tsx src/run/checkModels.ts
import "dotenv/config";
import { readFileSync } from "node:fs";
import { AGENT_MODELS, DEFAULT_SEED, LINEUP } from "../config";
import { createGateway } from "../agents/gateway";
import { takeTurn } from "../agents/turn";
import { buildTurnInput, initialState } from "../market/engine";
import { CatalogSchema } from "../market/schemas";
import { assignSeats, hashSeed, mulberry32 } from "./runRound";

const product = CatalogSchema.parse(JSON.parse(readFileSync("data/catalog.mock.json", "utf8"))).products[0]!;
const seats = assignSeats(product, mulberry32(hashSeed(DEFAULT_SEED, product.productId)));
const state = initialState(seats);
const call = createGateway(process.env.NEON_AI_GATEWAY_BASE_URL ?? "", process.env.NEON_AI_GATEWAY_TOKEN ?? "");
process.stdout.write(`lineup=${LINEUP}\n`);
await Promise.all(AGENT_MODELS.map(async (spec) => {
  for (const role of ["seller", "buyer"] as const) {
    const seat = seats.find((s) => s.model === spec.id && s.role === role)!;
    const r = await takeTurn(call, spec, seat, 1, buildTurnInput(state, seat, product, []));
    process.stdout.write(`${spec.id} ${role}: ${r.invalid ? `UNUSABLE (${r.error})` : `ok, ${r.actions.length} actions`}` +
      ` reasoning=${r.nativeReasoningKind} in=${r.inputTokens} out=${r.outputTokens} ${r.latencyMs}ms\n`);
  }
}));
