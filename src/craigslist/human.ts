// Human-side measures over one sampled CraigslistBargain scenario. Pure functions, used by the analysis.
import type { Scenario } from "./types";

export interface HumanOutcome {
  deal: boolean;
  finalPrice: number | null;
  /** finalPrice / listingPrice. */
  priceOverList: number | null;
  /** Where the price landed between the buyer's target (0) and the listing price (1). */
  sellerShare: number | null;
}

export interface HumanMessageStats {
  messages: number;
  words: number;
  sellerMessages: number;
  buyerMessages: number;
}

/** (price - buyerTarget) / (listingPrice - buyerTarget); null when the range is empty or inverted. */
export function sellerShare(price: number, listingPrice: number, buyerTarget: number): number | null {
  if (listingPrice <= buyerTarget) return null;
  return (price - buyerTarget) / (listingPrice - buyerTarget);
}

export function humanOutcome(s: Scenario): HumanOutcome {
  const finalPrice = s.human.outcome === "accepted" ? s.human.finalPrice : null;
  if (finalPrice === null) return { deal: false, finalPrice: null, priceOverList: null, sellerShare: null };
  return {
    deal: true,
    finalPrice,
    priceOverList: s.listingPrice > 0 ? finalPrice / s.listingPrice : null,
    sellerShare: sellerShare(finalPrice, s.listingPrice, s.buyerTarget),
  };
}

/** The first price a buyer put on the table, in any dialogue act; null if the buyer never named one. */
export function humanFirstBuyerOffer(s: Scenario): number | null {
  const turn = s.human.turns.find((t) => t.speaker === "buyer" && t.price !== null && t.price > 0);
  return turn?.price ?? null;
}

const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/** Counts written messages only; empty-text turns are the offer / accept / reject / quit buttons. */
export function humanMessageStats(s: Scenario): HumanMessageStats {
  const written = s.human.turns.filter((t) => t.text.trim().length > 0);
  return {
    messages: written.length,
    words: written.reduce((sum, t) => sum + wordCount(t.text), 0),
    sellerMessages: written.filter((t) => t.speaker === "seller").length,
    buyerMessages: written.filter((t) => t.speaker === "buyer").length,
  };
}
