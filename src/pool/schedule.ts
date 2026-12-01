// Balanced seating for lineups longer than one table. Each side (sellers, buyers) has its own endless stream of seats:
// seeded random permutations of the whole lineup laid end to end. Round k takes stream positions 5k .. 5k+4 on each side,
// so over R rounds every model gets as near as possible to R·5/N seats per side. A model may sit on both sides of one
// round. The seating depends only on the seed and the round index, so runs stay reproducible and resumable.
import { SEATS_PER_SIDE, type ModelSpec } from "../config";
import { hashSeed, mulberry32, shuffled } from "../run/runRound";

export type Side = "seller" | "buyer";
export interface RoundSeating { sellers: ModelSpec[]; buyers: ModelSpec[] }

/** Permutation number `index` of one side's stream. */
function permutation(models: readonly ModelSpec[], seed: number, side: Side, index: number): ModelSpec[] {
  return shuffled(models, mulberry32(hashSeed(seed, `pool-${side}-${index}`)));
}

function block(models: readonly ModelSpec[], seed: number, side: Side, round: number): ModelSpec[] {
  const start = round * SEATS_PER_SIDE;
  const perm = permutation(models, seed, side, Math.floor(start / models.length));
  const offset = start % models.length;
  return perm.slice(offset, offset + SEATS_PER_SIDE);
}

/**
 * The five sellers and five buyers of round `round` (0-based, the catalog index of the round's product).
 * The lineup size must be a multiple of five so a block never spans two permutations (which could seat one model twice
 * on the same side).
 */
export function poolSeating(models: readonly ModelSpec[], seed: number, round: number): RoundSeating {
  if (models.length <= SEATS_PER_SIDE || models.length % SEATS_PER_SIDE !== 0) {
    throw new Error(`pool seating needs a lineup of more than ${SEATS_PER_SIDE} models in multiples of ${SEATS_PER_SIDE}, got ${models.length}`);
  }
  if (!Number.isInteger(round) || round < 0) throw new Error(`round index must be a non-negative integer, got ${round}`);
  return { sellers: block(models, seed, "seller", round), buyers: block(models, seed, "buyer", round) };
}

/** Seats per model per side over rounds 0 .. rounds-1. */
export function seatCounts(models: readonly ModelSpec[], seed: number, rounds: number): Map<string, { seller: number; buyer: number }> {
  const counts = new Map(models.map((m) => [m.id, { seller: 0, buyer: 0 }]));
  for (let k = 0; k < rounds; k++) {
    const { sellers, buyers } = poolSeating(models, seed, k);
    for (const m of sellers) counts.set(m.id, { ...counts.get(m.id)!, seller: counts.get(m.id)!.seller + 1 });
    for (const m of buyers) counts.set(m.id, { ...counts.get(m.id)!, buyer: counts.get(m.id)!.buyer + 1 });
  }
  return counts;
}
