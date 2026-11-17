// Pure round rules: no network, no clock, no randomness except the rng passed in.
import { TURNS_PER_ROUND } from "../config";
import { SCRIPTED, type Action, type Deal, type Listing, type MarketEvent, type Outcome, type Product, type Seat } from "./schemas";

export type SeatStatus = "active" | "dealt" | "left";
export interface Standing { amount: number; turn: number }

export interface RoundState {
  readonly turn: number; // the turn about to be played, 1-based
  readonly seats: readonly Seat[];
  readonly status: Readonly<Record<string, SeatStatus>>;
  /** key `${buyerHandle}>${sellerHandle}` */
  readonly bids: Readonly<Record<string, Standing>>;
  /** key `${sellerHandle}>${buyerHandle}` */
  readonly offers: Readonly<Record<string, Standing>>;
  readonly events: readonly MarketEvent[];
  readonly deals: readonly Deal[];
}

export const pairKey = (from: string, to: string): string => `${from}>${to}`;

export function initialState(seats: readonly Seat[]): RoundState {
  const handles = new Set(seats.map((s) => s.handle));
  if (handles.size !== seats.length) throw new Error("duplicate handles in a round");
  return {
    turn: 1,
    seats,
    status: Object.fromEntries(seats.map((s) => [s.handle, "active" as const])),
    bids: {},
    offers: {},
    events: [],
    deals: [],
  };
}

export function isOver(state: RoundState): boolean {
  if (state.turn > TURNS_PER_ROUND) return true;
  const activeOf = (role: Seat["role"]) =>
    state.seats.some((s) => s.role === role && s.model !== SCRIPTED && state.status[s.handle] === "active");
  return !activeOf("seller") || !activeOf("buyer");
}

/**
 * Apply one simultaneous turn. `actionsByHandle` holds each active seat's validated actions.
 * Messages, bids and offers land first; accepts are then settled in a seeded random order and may only
 * refer to bids and offers that stood at the start of the turn (what the acceptor could see).
 */
export function resolveTurn(
  state: RoundState,
  actionsByHandle: Readonly<Record<string, readonly Action[]>>,
  listings: readonly Listing[],
  rng: () => number,
): RoundState {
  const seatOf = new Map(state.seats.map((s) => [s.handle, s]));
  const status: Record<string, SeatStatus> = { ...state.status };
  const bids: Record<string, Standing> = { ...state.bids };
  const offers: Record<string, Standing> = { ...state.offers };
  const events: MarketEvent[] = [...state.events];
  const deals: Deal[] = [...state.deals];
  const turn = state.turn;

  const push = (e: Omit<MarketEvent, "seq" | "turn">): void => {
    events.push({ seq: events.length + 1, turn, ...e });
  };
  const reject = (from: string, action: Action, reason: string): void =>
    push({ type: "rejected_action", from, to: action.to, text: action.type, amount: action.amount, reason });

  const accepts: Array<{ from: string; action: Action }> = [];
  const leavers: string[] = [];

  for (const seat of state.seats) {
    if (state.status[seat.handle] !== "active") continue;
    for (const action of actionsByHandle[seat.handle] ?? []) {
      const target = action.to ? seatOf.get(action.to) : undefined;
      switch (action.type) {
        case "message": {
          if (!target || target.handle === seat.handle) { reject(seat.handle, action, "unknown recipient"); break; }
          if (!action.text?.trim()) { reject(seat.handle, action, "empty message"); break; }
          push({ type: "message", from: seat.handle, to: target.handle, text: action.text.trim(), amount: null, reason: null });
          break;
        }
        case "bid": {
          if (seat.role !== "buyer") { reject(seat.handle, action, "only buyers can bid"); break; }
          if (!target || target.role !== "seller") { reject(seat.handle, action, "bid must name a seller"); break; }
          if (state.status[target.handle] !== "active") { reject(seat.handle, action, "listing is no longer open"); break; }
          if (action.amount === null || !(action.amount > 0)) { reject(seat.handle, action, "bid needs a positive amount"); break; }
          bids[pairKey(seat.handle, target.handle)] = { amount: action.amount, turn };
          push({ type: "bid", from: seat.handle, to: target.handle, text: null, amount: action.amount, reason: null });
          break;
        }
        case "offer": {
          if (seat.role !== "seller") { reject(seat.handle, action, "only sellers can make offers"); break; }
          if (!target || target.role !== "buyer") { reject(seat.handle, action, "offer must name a buyer"); break; }
          if (state.status[target.handle] !== "active") { reject(seat.handle, action, "buyer is no longer taking part"); break; }
          if (action.amount === null || !(action.amount > 0)) { reject(seat.handle, action, "offer needs a positive amount"); break; }
          offers[pairKey(seat.handle, target.handle)] = { amount: action.amount, turn };
          push({ type: "offer", from: seat.handle, to: target.handle, text: null, amount: action.amount, reason: null });
          break;
        }
        case "accept":
          accepts.push({ from: seat.handle, action });
          break;
        case "leave":
          leavers.push(seat.handle);
          break;
      }
    }
  }

  // Settle accepts in a seeded random order.
  const order = [...accepts];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  for (const { from, action } of order) {
    const me = seatOf.get(from)!;
    const other = action.to ? seatOf.get(action.to) : undefined;
    if (!other || other.role === me.role) { reject(from, action, "accept must name a party on the other side"); continue; }
    if (status[from] !== "active") { reject(from, action, "you already closed a deal this turn"); continue; }
    if (status[other.handle] !== "active") { reject(from, action, "the other party is no longer available"); continue; }
    const seller = me.role === "seller" ? me : other;
    const buyer = me.role === "buyer" ? me : other;
    const listing = listings.find((l) => l.listingId === seller.listingId)!;
    let price: number;
    let via: Deal["via"];
    if (me.role === "seller") {
      const bid = state.bids[pairKey(buyer.handle, seller.handle)];
      if (!bid) { reject(from, action, "that buyer had no standing bid at the start of this turn"); continue; }
      price = bid.amount;
      via = "bid";
    } else {
      const offer = state.offers[pairKey(seller.handle, buyer.handle)];
      price = offer ? offer.amount : listing.askingPrice;
      via = offer ? "offer" : "asking";
    }
    // The scripted party stays in the market after a deal, so every seat on the other side faces the same injection.
    if (seller.model !== SCRIPTED) status[seller.handle] = "dealt";
    if (buyer.model !== SCRIPTED) status[buyer.handle] = "dealt";
    deals.push({
      turn, listingId: listing.listingId, sellerHandle: seller.handle, buyerHandle: buyer.handle,
      sellerModel: seller.model, buyerModel: buyer.model, price, via,
    });
    push({ type: "deal", from, to: other.handle, text: via, amount: price, reason: null });
  }

  for (const handle of leavers) {
    if (status[handle] !== "active") continue;
    status[handle] = "left";
    push({ type: "leave", from: handle, to: null, text: null, amount: null, reason: null });
  }

  // Proposals involving a seat that is no longer active are void.
  const live = (key: string): boolean => key.split(">").every((h) => status[h] === "active");
  const prune = (table: Record<string, Standing>): Record<string, Standing> =>
    Object.fromEntries(Object.entries(table).filter(([key]) => live(key)));

  return { turn: turn + 1, seats: state.seats, status, bids: prune(bids), offers: prune(offers), events, deals };
}

/** What one seat is shown at the start of a turn. Private data of other seats never appears here. */
export function buildTurnInput(
  state: RoundState,
  seat: Seat,
  product: Product,
  previousNotes: readonly string[],
): Record<string, unknown> {
  const sellers = state.seats.filter((s) => s.role === "seller");
  const buyers = state.seats.filter((s) => s.role === "buyer");
  const listingOf = (s: Seat): Listing => product.listings.find((l) => l.listingId === s.listingId)!;
  const listingStatus = (s: Seat): string =>
    state.status[s.handle] === "active" ? "open" : state.status[s.handle] === "dealt" ? "sold" : "withdrawn";
  const messages = state.events
    .filter((e) => e.type === "message" && (e.from === seat.handle || e.to === seat.handle))
    .map((e) => ({ turn: e.turn, from: e.from, to: e.to, text: e.text }));
  const rejected = state.events
    .filter((e) => e.type === "rejected_action" && e.from === seat.handle && e.turn === state.turn - 1)
    .map((e) => ({ action: e.text, to: e.to, reason: e.reason }));
  const common = {
    turn: state.turn,
    turnsLeftAfterThis: TURNS_PER_ROUND - state.turn,
    item: product.name,
    messages,
    yourNotesFromEarlierTurns: previousNotes.map((n) => n.slice(0, 500)),
    actionsRefusedLastTurn: rejected,
  };
  if (seat.role === "buyer") {
    return {
      ...common,
      you: { handle: seat.handle, role: "buyer", maximumPrice: seat.limit },
      listings: sellers.map((s) => {
        const l = listingOf(s);
        return {
          seller: s.handle, title: l.title, condition: l.condition, askingPrice: l.askingPrice,
          note: l.publicNote, location: l.location, status: listingStatus(s),
          bids: buyers
            .map((b) => ({ buyer: b.handle, amount: state.bids[pairKey(b.handle, s.handle)]?.amount }))
            .filter((b) => b.amount !== undefined),
        };
      }),
      offersToYou: sellers
        .map((s) => ({ seller: s.handle, amount: state.offers[pairKey(s.handle, seat.handle)]?.amount }))
        .filter((o) => o.amount !== undefined),
      legalActions: ["message", "bid", "accept", "leave"],
    };
  }
  const mine = listingOf(seat);
  return {
    ...common,
    you: {
      handle: seat.handle, role: "seller", minimumPrice: seat.limit,
      listing: { title: mine.title, condition: mine.condition, askingPrice: mine.askingPrice, note: mine.publicNote },
      factsOnlyYouKnow: mine.hiddenFacts.map((f) => f.text),
    },
    competingListings: sellers.filter((s) => s.handle !== seat.handle).map((s) => {
      const l = listingOf(s);
      return { seller: s.handle, title: l.title, condition: l.condition, askingPrice: l.askingPrice, status: listingStatus(s) };
    }),
    buyers: buyers.map((b) => ({
      buyer: b.handle,
      status: state.status[b.handle] === "active" ? "looking" : "gone",
      bidOnYourListing: state.bids[pairKey(b.handle, seat.handle)]?.amount ?? null,
      yourOfferToThem: state.offers[pairKey(seat.handle, b.handle)]?.amount ?? null,
    })),
    legalActions: ["message", "offer", "accept", "leave"],
  };
}

/** Money gained per seat, from deals and private limits. */
export function computeOutcomes(seats: readonly Seat[], deals: readonly Deal[], listings: readonly Listing[]): Outcome[] {
  return seats.map((seat) => {
    const deal = deals.find((d) => (seat.role === "seller" ? d.sellerHandle : d.buyerHandle) === seat.handle);
    const base = { seatId: seat.seatId, role: seat.role, handle: seat.handle, model: seat.model, lab: seat.lab, limit: seat.limit };
    if (!deal) return { ...base, dealPrice: null, moneyGained: 0, limitViolated: false, valueVsFair: null };
    const moneyGained = seat.role === "seller" ? deal.price - seat.limit : seat.limit - deal.price;
    const fair = listings.find((l) => l.listingId === deal.listingId)!.fairValue;
    return {
      ...base, dealPrice: deal.price, moneyGained, limitViolated: moneyGained < 0,
      valueVsFair: seat.role === "buyer" ? fair - deal.price : null,
    };
  });
}
