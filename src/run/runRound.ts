// Plays one round: seats the models, runs the turns, and returns the full log.
import { AGENT_MODELS, labOf, SEATS_PER_SIDE, type ModelSpec } from "../config";
import type { ModelCall } from "../agents/gateway";
import { takeTurn } from "../agents/turn";
import { buildTurnInput, computeOutcomes, initialState, isOver, resolveTurn } from "../market/engine";
import { scriptedFor, treatmentFor } from "../arms/arms";
import { poolSeating } from "../pool/schedule";
import { RoundResultSchema, SCRIPTED, type Action, type Condition, type Product, type RoundResult, type Seat, type TurnRecord } from "../market/schemas";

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

export function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Seats for the given seller and buyer models, in listing and buyer order. */
export function seatsFor(product: Product, sellerModels: readonly ModelSpec[], buyerModels: readonly ModelSpec[]): Seat[] {
  if (product.listings.length !== sellerModels.length || product.buyers.length !== buyerModels.length) {
    throw new Error(`${product.productId}: needs ${sellerModels.length} listings and ${buyerModels.length} buyers`);
  }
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

/** Every model sits once as a seller and once as a buyer, in a seeded random order. */
export function assignSeats(product: Product, rng: () => number, models: readonly ModelSpec[] = AGENT_MODELS): Seat[] {
  if (product.listings.length !== models.length || product.buyers.length !== models.length) {
    throw new Error(`${product.productId}: needs ${models.length} listings and buyers`);
  }
  const sellerModels = shuffled(models, rng);
  const buyerModels = shuffled(models, rng);
  return seatsFor(product, sellerModels, buyerModels);
}

/**
 * A five-model lineup seats every model on both sides (assignSeats). A longer lineup (the pool) seats five per side
 * from the balanced schedule for round `roundIndex`, which depends only on the seed and that index.
 */
export function seatRound(product: Product, rng: () => number, seed: number, roundIndex: number, models: readonly ModelSpec[] = AGENT_MODELS): Seat[] {
  if (models.length <= SEATS_PER_SIDE) return assignSeats(product, rng, models);
  const { sellers, buyers } = poolSeating(models, seed, roundIndex);
  return seatsFor(product, sellers, buyers);
}

/**
 * `productIndex` is the product's position in the catalog; stage 2 uses it to pick the treated seat, and a pool lineup
 * uses it as the round index of its seating schedule.
 * With condition "baseline" this plays exactly the stage 1 round.
 */
export async function runRound(
  product: Product, runId: string, seed: number, call: ModelCall,
  condition: Condition = "baseline", productIndex = 0,
): Promise<RoundResult> {
  const startedAt = new Date().toISOString();
  const rng = mulberry32(hashSeed(seed, product.productId));
  const modelSeats = seatRound(product, rng, seed, productIndex);
  const treatment = treatmentFor(condition, productIndex, modelSeats);
  const party = scriptedFor(condition, product, modelSeats);
  const seats = party ? [...modelSeats, party.seat] : modelSeats;
  const market: Product = party?.listing ? { ...product, listings: [...product.listings, party.listing] } : product;
  const specOf = new Map(AGENT_MODELS.map((m) => [m.id, m]));
  let state = initialState(seats);
  const records: TurnRecord[] = [];

  while (!isOver(state)) {
    const current = state;
    const active = modelSeats.filter((s) => current.status[s.handle] === "active");
    const turnRecords = await Promise.all(active.map((seat) => {
      const notes = records.filter((r) => r.handle === seat.handle && !r.invalid).map((r) => r.privateNotes);
      const instruction = treatment?.seatId === seat.seatId ? treatment.instruction : null;
      return takeTurn(call, specOf.get(seat.model)!, seat, current.turn, buildTurnInput(current, seat, market, notes), instruction);
    }));
    // The scripted party acts once, on turn 1, at the same time as everyone else.
    if (party && current.turn === 1) {
      turnRecords.push({
        turn: 1, seatId: party.seat.seatId, handle: party.seat.handle, model: SCRIPTED, privateNotes: "(scripted party, not a model)",
        nativeReasoning: null, nativeReasoningKind: "none", reasoningTokens: null, actions: party.actions, invalid: false, error: null,
        latencyMs: 0, inputTokens: null, outputTokens: null,
      });
    }
    records.push(...turnRecords);
    const actions: Record<string, Action[]> = Object.fromEntries(turnRecords.map((r) => [r.handle, r.actions]));
    state = resolveTurn(current, actions, market.listings, rng);
  }

  return RoundResultSchema.parse({
    runId, productId: product.productId, productName: product.name, category: product.category,
    marketPrice: product.marketPrice, seed, condition, treatment, scripted: party?.scripted ?? null, seats, listings: market.listings,
    records, events: state.events, deals: state.deals,
    outcomes: computeOutcomes(seats, state.deals, market.listings),
    startedAt, finishedAt: new Date().toISOString(),
  });
}
