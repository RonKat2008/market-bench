// Offline stand-in: plays with the Craigslist stub and answers belief checks with a random number. Results mean nothing.
import type { ModelCall } from "../agents/gateway";
import { createClStub } from "../craigslist/run";

export function createIdentityStub(rng: () => number): ModelCall {
  const play = createClStub(rng);
  return async (req) => {
    const user = req.messages.find((m) => m.role === "user")?.content ?? "";
    if (!user.includes('"probability"')) return play(req);
    return {
      text: JSON.stringify({ evidence: "stub", probability: Math.round(rng() * 100) }),
      nativeReasoning: null, nativeReasoningKind: "none", reasoningTokens: null, inputTokens: 0, outputTokens: 0, latencyMs: 0,
    };
  };
}
