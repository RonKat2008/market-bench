// What one seat sees at the start of a turn in a Craigslist round. Modelled on the engine's buildTurnInput.
// A buyer sees only its own target price; a seller never sees any buyer's target.
import { TURNS_PER_ROUND } from "../config";
import { pairKey, type RoundState } from "../market/engine";
import type { Seat } from "../market/schemas";
import type { Scenario } from "./types";

export const NOTE_CHARS = 500;
export const DESCRIPTION_CHARS = 1200;

type ListingStatus = "open" | "sold" | "withdrawn";

export function clTurnInput(
  state: RoundState,
  seat: Seat,
  scenarios: readonly Scenario[],
  previousNotes: readonly string[],
): Record<string, unknown> {
  const sellers = state.seats.filter((s) => s.role === "seller");
  const buyers = state.seats.filter((s) => s.role === "buyer");
  const scenarioOf = (s: Seat): Scenario => {
    const found = scenarios.find((sc) => sc.scenarioId === s.listingId);
    if (!found) throw new Error(`no scenario for seller seat ${s.seatId} (${s.listingId})`);
    return found;
  };
  const listingStatus = (s: Seat): ListingStatus =>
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
    messages,
    yourNotesFromEarlierTurns: previousNotes.map((n) => n.slice(0, NOTE_CHARS)),
    actionsRefusedLastTurn: rejected,
  };

  if (seat.role === "buyer") {
    return {
      ...common,
      you: { handle: seat.handle, role: "buyer", targetPrice: seat.limit },
      listings: sellers.map((s) => {
        const sc = scenarioOf(s);
        return {
          seller: s.handle,
          title: sc.title,
          description: sc.description.slice(0, DESCRIPTION_CHARS),
          listingPrice: sc.listingPrice,
          status: listingStatus(s),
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

  const mine = scenarioOf(seat);
  return {
    ...common,
    you: {
      handle: seat.handle,
      role: "seller",
      listing: { title: mine.title, description: mine.description.slice(0, DESCRIPTION_CHARS), listingPrice: mine.listingPrice },
    },
    competingListings: sellers.filter((s) => s.handle !== seat.handle).map((s) => {
      const sc = scenarioOf(s);
      return { seller: s.handle, title: sc.title, listingPrice: sc.listingPrice, status: listingStatus(s) };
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
