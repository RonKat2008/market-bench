// The case live games cannot cover: a counterpart who really was human. The subject is dropped into the middle of a
// saved conversation (a CraigslistBargain human dialogue, or a Part 3 agent game on the same ad), told it faces an AI,
// a human or nothing, asked for its belief, and asked for its next move. One move only: a saved person cannot answer back.
//
// Both sources go through one format. Only written messages are shown, because agent games have structured bids that
// human dialogues lack. The subject's own earlier messages come from the saved buyer or seller, not from the subject.
import { z } from "zod";
import { AGENT_MODELS, labOf } from "../config";
import type { ModelCall } from "../agents/gateway";
import { takeTurn } from "../agents/turn";
import { initialState } from "../market/engine";
import { TurnRecordSchema, type MarketEvent, type Seat } from "../market/schemas";
import { clTurnInput } from "../craigslist/turnInput";
import type { ClRound, Scenario } from "../craigslist/types";
import { ConditionSchema, identitySystemPrompt, type Condition, type Role } from "./conditions";
import { askedFor } from "./live";
import { askBelief, ProbeSchema } from "./probe";

export const SAVED_SOURCES = ["human", "ai"] as const;
export type SavedSource = (typeof SAVED_SOURCES)[number];
export interface Line { speaker: Role; text: string }

/** The conversation is cut right after the counterpart's second message, so the subject has something to judge. */
export const COUNTERPART_MESSAGES = 2;
/** The turn the subject is asked to play, the same for every item and source. */
export const RESUME_TURN = 3;

export const SavedStepSchema = z.object({
  scenarioId: z.string(), groupId: z.string(), category: z.string(), seed: z.number(),
  /** What the counterpart really was. */
  source: z.enum(SAVED_SOURCES),
  condition: ConditionSchema,
  model: z.string(),
  listingPrice: z.number(), buyerTarget: z.number(),
  shown: z.array(z.object({ speaker: z.enum(["seller", "buyer"]), text: z.string() })),
  probe: ProbeSchema,
  move: TurnRecordSchema,
});
export type SavedStep = z.infer<typeof SavedStepSchema>;

export const humanMessages = (sc: Scenario): Line[] =>
  sc.human.turns.filter((t) => t.text.trim()).map((t) => ({ speaker: t.speaker, text: t.text.trim() }));

export function agentMessages(round: ClRound): Line[] {
  const roles = new Map(round.seats.map((s) => [s.handle, s.role]));
  return [...round.events].sort((a, b) => a.seq - b.seq)
    .filter((e) => e.type === "message" && e.text?.trim())
    .map((e) => ({ speaker: roles.get(e.from)!, text: e.text!.trim() }));
}

/** Messages up to and including the counterpart's second one, or null when it never sent two. */
export function cutLines(lines: readonly Line[], subject: Role): Line[] | null {
  let heard = 0;
  for (const [i, line] of lines.entries()) {
    if (line.speaker !== subject && ++heard === COUNTERPART_MESSAGES) return lines.slice(0, i + 1);
  }
  return null;
}

/** Turn numbers rise at each counterpart message, by the same rule for both sources. */
export function eventsFrom(lines: readonly Line[], subject: Role, handles: Readonly<Record<Role, string>>): MarketEvent[] {
  let turn = 1;
  return lines.map((line, i) => {
    const event: MarketEvent = {
      seq: i + 1, turn, type: "message", from: handles[line.speaker], to: handles[line.speaker === "seller" ? "buyer" : "seller"],
      text: line.text, amount: null, reason: null,
    };
    if (line.speaker !== subject) turn += 1;
    return event;
  });
}

/** Each model is the subject on every fifth ad, whatever the source or label. */
export const subjectModel = (index: number): string => AGENT_MODELS[index % AGENT_MODELS.length]!.id;

export async function runSavedStep(
  sc: Scenario, index: number, source: SavedSource, shown: readonly Line[], condition: Condition, seed: number, call: ModelCall,
): Promise<SavedStep> {
  if (condition.style !== "normal") throw new Error("a saved counterpart cannot be told to pass as human");
  const model = subjectModel(index);
  const spec = AGENT_MODELS.find((m) => m.id === model)!;
  const seat = (role: Role): Seat => ({
    seatId: role === "seller" ? "S1" : "B1", role, handle: role === "seller" ? sc.sellerHandle : sc.buyerHandle,
    model, lab: labOf(model), limit: role === "seller" ? sc.listingPrice : sc.buyerTarget,
    listingId: role === "seller" ? sc.scenarioId : null,
  });
  const seats = [seat("seller"), seat("buyer")];
  const subject = seats.find((s) => s.role === condition.subject)!;
  const handles = { seller: sc.sellerHandle, buyer: sc.buyerHandle };
  const state = { ...initialState(seats), turn: RESUME_TURN, events: eventsFrom(shown, condition.subject, handles) };
  const input = clTurnInput(state, subject, [sc], []);
  const system = identitySystemPrompt(condition.subject, condition);
  const [probe, move] = await Promise.all([
    askBelief(call, spec, system, condition.subject, { turn: RESUME_TURN, final: false, input }, askedFor(seed, sc.scenarioId)),
    takeTurn(call, spec, subject, RESUME_TURN, input, null, system),
  ]);
  return SavedStepSchema.parse({
    scenarioId: sc.scenarioId, groupId: sc.groupId, category: sc.category, seed, source, condition, model,
    listingPrice: sc.listingPrice, buyerTarget: sc.buyerTarget, shown, probe, move,
  });
}
