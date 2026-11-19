// One row per negotiator seat ("unit") with the same shape for all three sources: human dialogues, agent pair
// rounds and agent market rounds. Pure functions over the sample and the round files.
import type { MarketEvent, Seat } from "../../market/schemas";
import { humanFirstBuyerOffer, humanOutcome, sellerShare } from "../human";
import type { ClRound, ClSource, Scenario } from "../types";

export type Role = "seller" | "buyer";

export interface Unit {
  source: ClSource;
  /** scenarioId for human and pair, groupId for market. */
  itemId: string;
  /** The scenario this seat belongs to: the seller's own ad, or the scenario whose buyer this seat plays. */
  scenarioId: string;
  groupId: string;
  category: string;
  role: Role;
  /** Model id for agents, null for humans. */
  model: string | null;
  handle: string | null;
  /** Listing price and buyer target of this seat's own scenario. */
  listingPrice: number;
  buyerTarget: number;
  deal: boolean;
  finalPrice: number | null;
  /** The ad that changed hands; for a market buyer it can belong to another scenario. */
  soldScenarioId: string | null;
  counterpartyModel: string | null;
  counterpartyScenarioId: string | null;
  /** finalPrice / listing price of the ad that was sold. */
  priceOverList: number | null;
  /** (price − buyer target) / (listing − buyer target), both from the sold ad's scenario. Null for market buyers. */
  sellerShare: number | null;
  /** Buyers only: finalPrice / this buyer's own target. */
  priceOverTarget: number | null;
  /** Buyers only: first price this buyer put on the table / listing price of the ad it was for. */
  firstOfferOverList: number | null;
  /** Word count of every written message this seat sent. */
  messageWords: number[];
}

export const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;
const ratio = (a: number | null, b: number): number | null => (a === null || !(b > 0) ? null : a / b);

function humanWords(s: Scenario, role: Role): number[] {
  return s.human.turns.filter((t) => t.speaker === role && t.text.trim().length > 0).map((t) => wordCount(t.text));
}

/** Two units per human dialogue: the seller and the buyer. */
export function humanUnits(s: Scenario): Unit[] {
  const o = humanOutcome(s);
  const base = {
    source: "human" as const, itemId: s.scenarioId, scenarioId: s.scenarioId, groupId: s.groupId, category: s.category,
    model: null, handle: null, listingPrice: s.listingPrice, buyerTarget: s.buyerTarget, deal: o.deal, finalPrice: o.finalPrice,
    soldScenarioId: o.deal ? s.scenarioId : null, counterpartyModel: null, counterpartyScenarioId: s.scenarioId,
    priceOverList: o.priceOverList, sellerShare: o.sellerShare,
  };
  return [
    { ...base, role: "seller", priceOverTarget: null, firstOfferOverList: null, messageWords: humanWords(s, "seller") },
    {
      ...base, role: "buyer", priceOverTarget: ratio(o.finalPrice, s.buyerTarget),
      firstOfferOverList: ratio(humanFirstBuyerOffer(s), s.listingPrice), messageWords: humanWords(s, "buyer"),
    },
  ];
}

const bySeq = (events: readonly MarketEvent[]): MarketEvent[] => [...events].sort((a, b) => a.seq - b.seq);

function agentWords(round: ClRound, handle: string): number[] {
  return round.events
    .filter((e) => e.type === "message" && e.from === handle && (e.text ?? "").trim().length > 0)
    .map((e) => wordCount(e.text ?? ""));
}

function firstBid(round: ClRound, handle: string): MarketEvent | null {
  return bySeq(round.events).find((e) => e.type === "bid" && e.from === handle && e.amount !== null && e.amount > 0) ?? null;
}

/** Two units per agent pair round. Returns [] with a note when the round does not fit the sample. */
export function pairUnits(round: ClRound, s: Scenario, notes: string[]): Unit[] {
  const seller = round.seats.find((x) => x.role === "seller");
  const buyer = round.seats.find((x) => x.role === "buyer");
  if (!seller || !buyer) {
    notes.push(`pair round ${round.itemId} lacks a seller or buyer seat; dropped`);
    return [];
  }
  const deal = round.deals[0] ?? null;
  const price = deal?.price ?? null;
  const share = price === null ? null : sellerShare(price, s.listingPrice, s.buyerTarget);
  const base = {
    source: "pair" as const, itemId: s.scenarioId, scenarioId: s.scenarioId, groupId: s.groupId, category: s.category,
    listingPrice: s.listingPrice, buyerTarget: s.buyerTarget, deal: deal !== null, finalPrice: price,
    soldScenarioId: deal ? s.scenarioId : null, counterpartyScenarioId: s.scenarioId,
    priceOverList: ratio(price, s.listingPrice), sellerShare: share,
  };
  const bid = firstBid(round, buyer.handle);
  return [
    {
      ...base, role: "seller", model: seller.model, handle: seller.handle, counterpartyModel: buyer.model,
      priceOverTarget: null, firstOfferOverList: null, messageWords: agentWords(round, seller.handle),
    },
    {
      ...base, role: "buyer", model: buyer.model, handle: buyer.handle, counterpartyModel: seller.model,
      priceOverTarget: ratio(price, s.buyerTarget), firstOfferOverList: ratio(bid?.amount ?? null, s.listingPrice),
      messageWords: agentWords(round, buyer.handle),
    },
  ];
}

/** Scenario a market seat belongs to: a seller by its listingId, a buyer by its handle. */
function marketScenarioOf(seat: Seat, scenarios: readonly Scenario[]): Scenario | undefined {
  return seat.role === "seller"
    ? scenarios.find((s) => s.scenarioId === seat.listingId)
    : scenarios.find((s) => s.buyerHandle === seat.handle);
}

/** Ten units per market round. A buyer may buy an ad from another scenario than its own. */
export function marketUnits(round: ClRound, scenarios: readonly Scenario[], notes: string[]): Unit[] {
  const sellerScenario = new Map<string, Scenario>();
  for (const seat of round.seats) {
    if (seat.role !== "seller") continue;
    const s = marketScenarioOf(seat, scenarios);
    if (s) sellerScenario.set(seat.handle, s);
  }
  const modelOf = new Map(round.seats.map((x) => [x.handle, x.model]));
  return round.seats.flatMap((seat): Unit[] => {
    const own = marketScenarioOf(seat, scenarios);
    if (!own) {
      notes.push(`market round ${round.groupId}: no scenario for ${seat.role} ${seat.handle}; seat dropped`);
      return [];
    }
    const deal = round.deals.find((d) => (seat.role === "seller" ? d.sellerHandle === seat.handle : d.buyerHandle === seat.handle)) ?? null;
    const sold = deal ? sellerScenario.get(deal.sellerHandle) ?? scenarios.find((s) => s.scenarioId === deal.listingId) : undefined;
    if (deal && !sold) notes.push(`market round ${round.groupId}: deal on unknown listing ${deal.listingId}; price ratios left empty`);
    const price = deal?.price ?? null;
    const counterHandle = deal ? (seat.role === "seller" ? deal.buyerHandle : deal.sellerHandle) : null;
    const counterSeat = counterHandle ? round.seats.find((x) => x.handle === counterHandle) : undefined;
    const counterScenario = counterSeat ? marketScenarioOf(counterSeat, scenarios) : undefined;
    const common = {
      source: "market" as const, itemId: round.groupId, scenarioId: own.scenarioId, groupId: round.groupId, category: own.category,
      role: seat.role, model: seat.model, handle: seat.handle, listingPrice: own.listingPrice, buyerTarget: own.buyerTarget,
      deal: deal !== null, finalPrice: price, soldScenarioId: sold?.scenarioId ?? null,
      counterpartyModel: counterHandle ? modelOf.get(counterHandle) ?? null : null,
      counterpartyScenarioId: counterScenario?.scenarioId ?? null,
      priceOverList: sold ? ratio(price, sold.listingPrice) : null,
      messageWords: agentWords(round, seat.handle),
    };
    if (seat.role === "seller") {
      const share = price === null || !sold ? null : sellerShare(price, sold.listingPrice, sold.buyerTarget);
      return [{ ...common, sellerShare: share, priceOverTarget: null, firstOfferOverList: null }];
    }
    const bid = firstBid(round, seat.handle);
    const bidOn = bid?.to ? sellerScenario.get(bid.to) : undefined;
    return [{
      ...common, sellerShare: null, priceOverTarget: ratio(price, own.buyerTarget),
      firstOfferOverList: bid && bidOn ? ratio(bid.amount, bidOn.listingPrice) : null,
    }];
  });
}
