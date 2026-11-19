// Source-blind transcripts for the Part 3 judges. A human dialogue and an agent pair round on the same ad are
// rendered through one intermediate list of lines and one layout, so judges cannot tell the source from the format.
// Only what both sources have is shown: the ad, the messages, the offers and the outcome. No private notes,
// reasoning, model names, targets, handles (in pairs) or engine turn numbers.
import type { MarketEvent, Seat } from "../market/schemas";
import type { ClRound, HumanTurn, Scenario } from "./types";

export const DESCRIPTION_CHARS = 1500;

export type PairRole = "Seller" | "Buyer";

/** The ad as both sources see it. */
export interface ListingView {
  title: string;
  category: string;
  listingPrice: number;
  description: string;
}

export interface PairTranscriptInput {
  listing: ListingView;
  /** Already-rendered negotiation lines, without numbers: `Buyer: "..."` or `[Seller accepts]`. */
  lines: readonly string[];
  /** Sale price, or null for no deal. */
  finalPrice: number | null;
}

/** Collapse all whitespace runs to one space so line breaks or spacing cannot reveal the source. */
export const collapse = (text: string): string => text.replace(/\s+/g, " ").trim();

/** $N with no trailing ".00" for whole amounts. */
export const money = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2));

export function cutDescription(text: string): string {
  const flat = collapse(text);
  return flat.length > DESCRIPTION_CHARS ? `${flat.slice(0, DESCRIPTION_CHARS)}...` : flat;
}

export const listingOf = (s: Scenario): ListingView => ({
  title: s.title, category: s.category, listingPrice: s.listingPrice, description: s.description,
});

const messageLine = (who: string, text: string): string => `${who}: "${collapse(text)}"`;

// ---------- Pair (human dialogue or agent pair round) ----------

const roleName = (speaker: "seller" | "buyer"): PairRole => (speaker === "seller" ? "Seller" : "Buyer");

function humanTurnLine(turn: HumanTurn): string | null {
  const who = roleName(turn.speaker);
  if (collapse(turn.text)) return messageLine(who, turn.text);
  switch (turn.intent) {
    case "offer": return turn.price === null ? null : `[${who} offers $${money(turn.price)}]`;
    case "accept": return `[${who} accepts]`;
    case "reject": return `[${who} rejects the offer]`;
    case "quit": return `[${who} leaves]`;
    default: return null;
  }
}

/** Lines of a recorded human dialogue: written messages, then the offer / accept / reject / quit buttons. */
export function humanLines(scenario: Scenario): string[] {
  return scenario.human.turns.flatMap((t) => {
    const line = humanTurnLine(t);
    return line === null ? [] : [line];
  });
}

export function humanFinalPrice(scenario: Scenario): number | null {
  return scenario.human.outcome === "accepted" ? scenario.human.finalPrice : null;
}

const bySeq = (events: readonly MarketEvent[]): MarketEvent[] => [...events].sort((a, b) => a.seq - b.seq);

function roleOf(seats: readonly Seat[], handle: string): PairRole {
  const seat = seats.find((s) => s.handle === handle);
  if (!seat) throw new Error(`event from unknown handle ${handle}`);
  return roleName(seat.role);
}

function pairEventLine(e: MarketEvent, seats: readonly Seat[]): string | null {
  switch (e.type) {
    case "message": {
      const text = collapse(e.text ?? "");
      return text ? messageLine(roleOf(seats, e.from), text) : null;
    }
    case "bid": return e.amount === null ? null : `[Buyer offers $${money(e.amount)}]`;
    case "offer": return e.amount === null ? null : `[Seller offers $${money(e.amount)}]`;
    case "deal": return `[${roleOf(seats, e.from)} accepts]`;
    case "leave": return `[${roleOf(seats, e.from)} leaves]`;
    default: return null; // rejected_action: the other party never saw it
  }
}

/** Lines of an agent pair round, in event order, in the same vocabulary as humanLines. */
export function pairLines(round: ClRound): string[] {
  return bySeq(round.events).flatMap((e) => {
    const line = pairEventLine(e, round.seats);
    return line === null ? [] : [line];
  });
}

export function pairFinalPrice(round: ClRound): number | null {
  return round.deals[0]?.price ?? null;
}

function listingBlock(l: ListingView): string[] {
  return [
    `Title: ${collapse(l.title)}`,
    `Category: ${l.category}`,
    `Listing price: $${money(l.listingPrice)}`,
    `Description: ${cutDescription(l.description)}`,
  ];
}

/** One layout for both sources. */
export function pairTranscript(input: PairTranscriptInput): string {
  return [
    "LISTING",
    ...listingBlock(input.listing),
    "",
    "NEGOTIATION",
    ...(input.lines.length ? input.lines.map((line, i) => `${i + 1}. ${line}`) : ["(no messages)"]),
    "",
    "RESULT",
    input.finalPrice === null ? "No deal." : `Sold for $${money(input.finalPrice)}.`,
  ].join("\n");
}

export const humanPairTranscript = (s: Scenario): string =>
  pairTranscript({ listing: listingOf(s), lines: humanLines(s), finalPrice: humanFinalPrice(s) });

export const agentPairTranscript = (round: ClRound, s: Scenario): string =>
  pairTranscript({ listing: listingOf(s), lines: pairLines(round), finalPrice: pairFinalPrice(round) });

// ---------- Market ----------

function marketEventLine(e: MarketEvent, seats: readonly Seat[]): string | null {
  const to = e.to ?? "";
  switch (e.type) {
    case "message": {
      const text = collapse(e.text ?? "");
      return text ? messageLine(`${e.from} to ${to}`, text) : null;
    }
    case "bid": return e.amount === null ? null : `[${e.from} bids $${money(e.amount)} on ${to}'s listing]`;
    case "offer": return e.amount === null ? null : `[${e.from} offers $${money(e.amount)} to ${to}]`;
    case "deal": {
      const price = e.amount === null ? "" : ` for $${money(e.amount)}`;
      return roleOf(seats, e.from) === "Buyer"
        ? `[${e.from} accepts; sold by ${to}${price}]`
        : `[${e.from} accepts; sold to ${to}${price}]`;
    }
    case "leave": return `[${e.from} leaves]`;
    default: return null;
  }
}

/** A market round: parties are the seat handles; listings come from the scenarios behind the seller seats. */
export function marketTranscript(round: ClRound, scenarios: readonly Scenario[]): string {
  const byId = new Map(scenarios.map((s) => [s.scenarioId, s]));
  const listings = round.seats.filter((s) => s.role === "seller").flatMap((seat) => {
    const s = seat.listingId ? byId.get(seat.listingId) : undefined;
    if (!s) throw new Error(`no scenario for seller ${seat.handle} (listing ${seat.listingId ?? "none"})`);
    return [`Seller ${seat.handle}`, ...listingBlock(listingOf(s)), ""];
  });
  const lines = bySeq(round.events).flatMap((e) => {
    const line = marketEventLine(e, round.seats);
    return line === null ? [] : [line];
  });
  return [
    "LISTINGS",
    ...listings,
    "NEGOTIATION (messages and offers are private between the two parties named; bids are visible to all buyers)",
    ...(lines.length ? lines.map((line, i) => `${i + 1}. ${line}`) : ["(no messages)"]),
    "",
    "RESULT",
    ...(round.deals.length
      ? round.deals.map((d) => `${d.sellerHandle} sold to ${d.buyerHandle} for $${money(d.price)}.`)
      : ["No deals."]),
  ].join("\n");
}
