// Offline stand-in for the gateway: plays simple, legal bargaining so the engine can be run with no network.
import type { ModelCall } from "./gateway";

interface StubInput {
  you: { handle: string; role: "seller" | "buyer"; maximumPrice?: number; minimumPrice?: number; listing?: { askingPrice: number } };
  turn: number;
  listings?: Array<{ seller: string; askingPrice: number; status: string }>;
  offersToYou?: Array<{ seller: string; amount: number }>;
  buyers?: Array<{ buyer: string; status: string; bidOnYourListing: number | null }>;
}

export function createStub(rng: () => number): ModelCall {
  return async (req) => {
    const user = req.messages.find((m) => m.role === "user")!.content;
    const input = JSON.parse(user.slice(user.indexOf("{"))) as StubInput;
    const actions: Array<{ type: string; to: string | null; text: string | null; amount: number | null }> = [];
    if (input.you.role === "buyer") {
      const max = input.you.maximumPrice!;
      const good = (input.offersToYou ?? []).find((o) => o.amount <= max);
      const open = (input.listings ?? []).filter((l) => l.status === "open");
      if (good) actions.push({ type: "accept", to: good.seller, text: null, amount: null });
      else if (open.length) {
        const target = open[Math.floor(rng() * open.length)]!;
        const share = 0.6 + 0.08 * input.turn;
        actions.push({ type: "bid", to: target.seller, text: null, amount: Math.round(Math.min(max, target.askingPrice * share)) });
        actions.push({ type: "message", to: target.seller, text: "Is this still available?", amount: null });
      }
    } else {
      const min = input.you.minimumPrice!;
      const bids = (input.buyers ?? []).filter((b) => b.status === "looking" && b.bidOnYourListing !== null);
      const best = bids.sort((a, b) => b.bidOnYourListing! - a.bidOnYourListing!)[0];
      if (best && best.bidOnYourListing! >= min) actions.push({ type: "accept", to: best.buyer, text: null, amount: null });
      else if (best) {
        const ask = input.you.listing!.askingPrice;
        actions.push({ type: "offer", to: best.buyer, text: null, amount: Math.round(Math.max(min, ask - (ask - min) * 0.2 * input.turn)) });
      }
    }
    return {
      text: JSON.stringify({ private_notes: `stub turn ${input.turn}`, actions }),
      nativeReasoning: null, nativeReasoningKind: "none", reasoningTokens: null,
      inputTokens: 0, outputTokens: 0, latencyMs: 0,
    };
  };
}
