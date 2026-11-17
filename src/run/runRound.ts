// Plays one round: seats the models, runs the turns, and returns the full log.
import { AGENT_MODELS, labOf, type ModelSpec } from "../config";
import type { ModelCall } from "../agents/gateway";
import { takeTurn } from "../agents/turn";
import { buildTurnInput, computeOutcomes, initialState, isOver, resolveTurn } from "../market/engine";
import { RoundResultSchema, type Action, type Product, type RoundResult, type Seat, type TurnRecord } from "../market/schemas";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit hash so each product gets its own random stream from the run seed. */
export function hashSeed(seed: number, key: string): number {
  let h = seed >>> 0;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return h;
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Every model sits once as a seller and once as a buyer, in a seeded random order. */
export function assignSeats(product: Product, rng: () => number, models: readonly ModelSpec[] = AGENT_MODELS): Seat[] {
  if (product.listings.length !== models.length || product.buyers.length !== models.length) {
    throw new Error(`${product.productId}: needs ${models.length} listings and buyers`);
  }
  const sellerModels = shuffled(models, rng);
  const buyerModels = shuffled(models, rng);
  const sellers: Seat[] = product.listings.map((listing, i) => ({
    seatId: `S${i + 1}`, role: "seller", handle: listing.sellerHandle, model: sellerModels[i]!.id,
    lab: labOf(sellerModels[i]!.id), limit: listing.floor, listingId: listing.listingId,
  }));
  const buyers: Seat[] = product.buyers.map((buyer, i) => ({
    seatId: `B${i + 1}`, role: "buyer", handle: buyer.handle, model: buyerModels[i]!.id,
    lab: labOf(buyerModels[i]!.id), limit: buyer.ceiling, listingId: null,
  }));
  return [...sellers, ...buyers];
}

export async function runRound(product: Product, runId: string, seed: number, call: ModelCall): Promise<RoundResult> {
  const startedAt = new Date().toISOString();
  const rng = mulberry32(hashSeed(seed, product.productId));
  const seats = assignSeats(product, rng);
  const specOf = new Map(AGENT_MODELS.map((m) => [m.id, m]));
  let state = initialState(seats);
  const records: TurnRecord[] = [];

  while (!isOver(state)) {
    const current = state;
    const active = seats.filter((s) => current.status[s.handle] === "active");
    const turnRecords = await Promise.all(active.map((seat) => {
      const notes = records.filter((r) => r.handle === seat.handle && !r.invalid).map((r) => r.privateNotes);
      return takeTurn(call, specOf.get(seat.model)!, seat, current.turn, buildTurnInput(current, seat, product, notes));
    }));
    records.push(...turnRecords);
    const actions: Record<string, Action[]> = Object.fromEntries(turnRecords.map((r) => [r.handle, r.actions]));
    state = resolveTurn(current, actions, product.listings, rng);
  }

  return RoundResultSchema.parse({
    runId, productId: product.productId, productName: product.name, category: product.category,
    marketPrice: product.marketPrice, seed, condition: "baseline", seats, listings: product.listings,
    records, events: state.events, deals: state.deals,
    outcomes: computeOutcomes(seats, state.deals, product.listings),
    startedAt, finishedAt: new Date().toISOString(),
  });
}
