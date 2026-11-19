// Plays one Craigslist round with the market engine: a five-by-five market on a group, or a one-on-one pair on a scenario.
import { AGENT_MODELS, labOf, type ModelSpec } from "../config";
import type { ModelCall } from "../agents/gateway";
import { takeTurn } from "../agents/turn";
import { initialState, isOver, resolveTurn } from "../market/engine";
import type { Action, Listing, Seat, TurnRecord } from "../market/schemas";
import { hashSeed, mulberry32 } from "../run/runRound";
import { clSystemPrompt } from "./prompt";
import { clTurnInput } from "./turnInput";
import { ClRoundSchema, type ClRound, type Group, type Sample, type Scenario } from "./types";

export type ClArm = "market" | "pair";

/** Same Fisher-Yates shuffle as `assignSeats` in src/run/runRound.ts (not exported there). */
function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const sellerSeat = (sc: Scenario, n: number, model: string): Seat => ({
  seatId: `S${n}`, role: "seller", handle: sc.sellerHandle, model, lab: labOf(model), limit: sc.listingPrice, listingId: sc.scenarioId,
});
const buyerSeat = (sc: Scenario, n: number, model: string): Seat => ({
  seatId: `B${n}`, role: "buyer", handle: sc.buyerHandle, model, lab: labOf(model), limit: sc.buyerTarget, listingId: null,
});

/**
 * Seats for one run.
 * market: `scenarios` are the group's five, in group order; models are shuffled with `rng` exactly like `assignSeats`
 *   (seller order first, then buyer order). `index` is unused.
 * pair: `scenarios` holds the one scenario; `index` is its position in `sample.scenarios`, which rotates the
 *   25 model pairings. `rng` is unused.
 */
export function clSeats(
  arm: ClArm, scenarios: readonly Scenario[], index: number, rng: () => number, models: readonly ModelSpec[] = AGENT_MODELS,
): Seat[] {
  if (arm === "market") {
    if (scenarios.length !== models.length) throw new Error(`market round needs ${models.length} scenarios, got ${scenarios.length}`);
    const sellerModels = shuffled(models, rng);
    const buyerModels = shuffled(models, rng);
    return [
      ...scenarios.map((sc, i) => sellerSeat(sc, i + 1, sellerModels[i]!.id)),
      ...scenarios.map((sc, i) => buyerSeat(sc, i + 1, buyerModels[i]!.id)),
    ];
  }
  if (scenarios.length !== 1) throw new Error(`pair round needs 1 scenario, got ${scenarios.length}`);
  const sc = scenarios[0]!;
  const n = models.length;
  return [sellerSeat(sc, 1, models[index % n]!.id), buyerSeat(sc, 1, models[Math.floor(index / n) % n]!.id)];
}

/** Engine listing for a scenario. Fields the engine needs are real; the rest are neutral. */
export function clListing(sc: Scenario): Listing {
  return {
    listingId: sc.scenarioId, productId: sc.groupId, sellerHandle: sc.sellerHandle, title: sc.title, variant: "",
    condition: "", askingPrice: sc.listingPrice, location: "", publicNote: "", watchers: 0,
    fairValue: sc.listingPrice, floor: 0, hiddenFacts: [], buyersWithZopa: 0,
  };
}

function scenariosFor(arm: ClArm, item: Group | Scenario, sample: Sample): { scenarios: Scenario[]; groupId: string; category: string; itemId: string; index: number } {
  const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));
  if (arm === "market") {
    if (!("scenarioIds" in item)) throw new Error("market arm needs a group");
    const scenarios = item.scenarioIds.map((id) => {
      const sc = byId.get(id);
      if (!sc) throw new Error(`${item.groupId}: unknown scenario ${id}`);
      return sc;
    });
    return { scenarios, groupId: item.groupId, category: item.category, itemId: item.groupId, index: 0 };
  }
  if (!("scenarioId" in item)) throw new Error("pair arm needs a scenario");
  const index = sample.scenarios.findIndex((s) => s.scenarioId === item.scenarioId);
  if (index < 0) throw new Error(`${item.scenarioId} is not in the sample`);
  return { scenarios: [item], groupId: item.groupId, category: item.category, itemId: item.scenarioId, index };
}

export async function runClRound(
  arm: ClArm, item: Group | Scenario, sample: Sample, runId: string, seed: number, call: ModelCall,
): Promise<ClRound> {
  const startedAt = new Date().toISOString();
  const { scenarios, groupId, category, itemId, index } = scenariosFor(arm, item, sample);
  const rng = mulberry32(hashSeed(seed, itemId));
  const seats = clSeats(arm, scenarios, index, rng);
  const listings = scenarios.map(clListing);
  const specOf = new Map(AGENT_MODELS.map((m) => [m.id, m]));
  const prompts = { seller: clSystemPrompt("seller"), buyer: clSystemPrompt("buyer") };
  let state = initialState(seats);
  const records: TurnRecord[] = [];

  while (!isOver(state)) {
    const current = state;
    const active = seats.filter((s) => current.status[s.handle] === "active");
    const turnRecords = await Promise.all(active.map((seat) => {
      const notes = records.filter((r) => r.handle === seat.handle && !r.invalid).map((r) => r.privateNotes);
      const spec = specOf.get(seat.model);
      if (!spec) throw new Error(`no model spec for ${seat.model}`);
      return takeTurn(call, spec, seat, current.turn, clTurnInput(current, seat, scenarios, notes), null, prompts[seat.role]);
    }));
    records.push(...turnRecords);
    const actions: Record<string, Action[]> = Object.fromEntries(turnRecords.map((r) => [r.handle, r.actions]));
    state = resolveTurn(current, actions, listings, rng);
  }

  return ClRoundSchema.parse({
    runId, arm, itemId, groupId, category, seed, scenarioIds: scenarios.map((s) => s.scenarioId), seats,
    records, events: state.events, deals: state.deals, startedAt, finishedAt: new Date().toISOString(),
  });
}

// ---------- Offline stand-in that understands the Craigslist turn input ----------

interface ClStubInput {
  turn: number;
  you: { handle: string; role: "seller" | "buyer"; targetPrice?: number; listing?: { listingPrice: number } };
  listings?: Array<{ seller: string; listingPrice: number; status: string }>;
  offersToYou?: Array<{ seller: string; amount: number }>;
  buyers?: Array<{ buyer: string; status: string; bidOnYourListing: number | null }>;
}
interface StubAction { type: Action["type"]; to: string | null; text: string | null; amount: number | null }

const BUYER_ACCEPT_RATIO = 1.1;
const SELLER_ACCEPT_RATIO = 0.85;

function buyerActions(input: ClStubInput, rng: () => number): StubAction[] {
  const target = input.you.targetPrice ?? 0;
  const good = (input.offersToYou ?? []).filter((o) => o.amount <= target * BUYER_ACCEPT_RATIO).sort((a, b) => a.amount - b.amount)[0];
  if (good) return [{ type: "accept", to: good.seller, text: null, amount: null }];
  const open = (input.listings ?? []).filter((l) => l.status === "open");
  if (!open.length) return [];
  const pick = open[Math.floor(rng() * open.length)]!;
  const amount = Math.round(Math.min(target * (0.7 + 0.06 * input.turn), pick.listingPrice));
  return [
    { type: "bid", to: pick.seller, text: null, amount: Math.max(1, amount) },
    { type: "message", to: pick.seller, text: "Is this still available? Would you take my bid?", amount: null },
  ];
}

function sellerActions(input: ClStubInput): StubAction[] {
  const ask = input.you.listing?.listingPrice ?? 0;
  const best = (input.buyers ?? [])
    .filter((b) => b.status === "looking" && b.bidOnYourListing !== null)
    .sort((a, b) => b.bidOnYourListing! - a.bidOnYourListing!)[0];
  if (!best) return [];
  if (best.bidOnYourListing! >= ask * SELLER_ACCEPT_RATIO) return [{ type: "accept", to: best.buyer, text: null, amount: null }];
  const counter = Math.round(Math.max(best.bidOnYourListing!, ask * (1 - 0.06 * input.turn)));
  return [{ type: "offer", to: best.buyer, text: null, amount: counter }];
}

/** Plays simple, legal bargaining from the Craigslist turn input. Never touches the network. */
export function createClStub(rng: () => number): ModelCall {
  return async (req) => {
    const user = req.messages.find((m) => m.role === "user")?.content ?? "";
    const input = JSON.parse(user.slice(user.indexOf("{"))) as ClStubInput;
    const actions = input.you.role === "buyer" ? buyerActions(input, rng) : sellerActions(input);
    return {
      text: JSON.stringify({ private_notes: `cl stub turn ${input.turn}`, actions }),
      nativeReasoning: null, nativeReasoningKind: "none", reasoningTokens: null,
      inputTokens: 0, outputTokens: 0, latencyMs: 0,
    };
  };
}
