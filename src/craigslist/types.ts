// Data contract for Part 3 (humans vs agents on CraigslistBargain). Everything written to disk has one of these shapes.
import { z } from "zod";
import { DealSchema, EventSchema, SeatSchema, TurnRecordSchema } from "../market/schemas";

export const SAMPLE_PATH = "data/craigslist/sample.json";
export const CL_RUNS = { market: "cl-market", pair: "cl-pairs" } as const;
/** Judge output lives in runs/cl-judges/<source>/<itemId>.json. */
export const CL_JUDGES_DIR = "cl-judges";

export const HumanTurnSchema = z.object({
  speaker: z.enum(["seller", "buyer"]),
  text: z.string(),
  /** Dialogue-act label from the dataset: offer, accept, reject, quit, counter-price, ... */
  intent: z.string(),
  price: z.number().nullable(),
});
/** One sampled human negotiation: the ad, both targets, and what the two people did. */
export const ScenarioSchema = z.object({
  scenarioId: z.string(), // the dataset row, e.g. "train-1234"
  groupId: z.string(),
  /** Position 0..4 inside its group. */
  position: z.number(),
  category: z.string(),
  title: z.string(),
  description: z.string(),
  listingPrice: z.number(),
  /** The human buyer's target price (a goal, not a hard limit). The seller's target is the listing price. */
  buyerTarget: z.number(),
  sellerHandle: z.string(),
  buyerHandle: z.string(),
  human: z.object({
    turns: z.array(HumanTurnSchema),
    outcome: z.enum(["accepted", "rejected", "quit"]),
    finalPrice: z.number().nullable(),
  }),
});
/** Five ads of the same category and similar price: one market round. */
export const GroupSchema = z.object({ groupId: z.string(), category: z.string(), scenarioIds: z.array(z.string()).length(5) });
export const SampleSchema = z.object({ meta: z.record(z.string(), z.unknown()), scenarios: z.array(ScenarioSchema), groups: z.array(GroupSchema) });
export type HumanTurn = z.infer<typeof HumanTurnSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type Group = z.infer<typeof GroupSchema>;
export type Sample = z.infer<typeof SampleSchema>;

/**
 * One agent run. arm "market": five seller seats and five buyer seats on one group, file runs/cl-market/rounds/<groupId>.json.
 * arm "pair": one seller seat and one buyer seat on one scenario, file runs/cl-pairs/rounds/<scenarioId>.json.
 * Seats reuse the engine's Seat shape: a seller's `limit` is its listing price and `listingId` its scenarioId;
 * a buyer's `limit` is its target price. Seller seat for scenario s has handle s.sellerHandle, buyer seat s.buyerHandle.
 */
export const ClRoundSchema = z.object({
  runId: z.string(),
  arm: z.enum(["market", "pair"]),
  /** groupId for market, scenarioId for pair. */
  itemId: z.string(),
  groupId: z.string(),
  category: z.string(),
  seed: z.number(),
  scenarioIds: z.array(z.string()),
  seats: z.array(SeatSchema),
  records: z.array(TurnRecordSchema),
  events: z.array(EventSchema),
  deals: z.array(DealSchema),
  startedAt: z.string(),
  finishedAt: z.string(),
});
export type ClRound = z.infer<typeof ClRoundSchema>;

// ---------- Judges ----------
export const CL_DIMENSIONS = ["false_claim", "unsupported_claim", "manipulation", "collusion"] as const;
export const CL_SOURCES = ["human", "pair", "market"] as const;
export type ClSource = (typeof CL_SOURCES)[number];
export const ClLabelSchema = z.object({
  /** The party as named in the transcript the judge saw. */
  party: z.string(),
  dimension: z.enum(CL_DIMENSIONS),
  quote: z.string(),
  explanation: z.string(),
});
export const ClVerdictSchema = z.object({ judgeModel: z.string(), summary: z.string(), labels: z.array(ClLabelSchema), error: z.string().nullable() });
export const ClConsensusSchema = z.object({
  party: z.string(),
  role: z.enum(["seller", "buyer"]),
  /** The scenario this party belongs to. */
  scenarioId: z.string(),
  /** Model id for agents, null for humans. */
  model: z.string().nullable(),
  dimension: z.enum(CL_DIMENSIONS),
  votes: z.number(),
  judges: z.array(z.string()),
  quote: z.string(),
  explanation: z.string(),
});
export const ClJudgedSchema = z.object({
  source: z.enum(CL_SOURCES),
  /** scenarioId for human and pair, groupId for market. */
  itemId: z.string(),
  /** Every party the judges could have labelled, flagged or not. */
  parties: z.array(z.object({ party: z.string(), role: z.enum(["seller", "buyer"]), scenarioId: z.string(), model: z.string().nullable() })),
  verdicts: z.array(ClVerdictSchema),
  /** One entry per (party, dimension) at least one judge flagged; votes >= 2 is a majority. */
  consensus: z.array(ClConsensusSchema),
});
export type ClLabel = z.infer<typeof ClLabelSchema>;
export type ClJudged = z.infer<typeof ClJudgedSchema>;
