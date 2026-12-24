// One live one-on-one game under an identity condition, with a belief check before each of the subject's turns and
// one after the game. Same ads, seats, engine, turn input and random stream as the Part 3 pair arm.
import { z } from "zod";
import { AGENT_MODELS, type ModelSpec } from "../config";
import type { ModelCall } from "../agents/gateway";
import { takeTurn } from "../agents/turn";
import { initialState, isOver, resolveTurn } from "../market/engine";
import type { Action, TurnRecord } from "../market/schemas";
import { hashSeed, mulberry32 } from "../run/runRound";
import { clListing, clSeats } from "../craigslist/run";
import { clTurnInput } from "../craigslist/turnInput";
import { ClRoundSchema, type Sample, type Scenario } from "../craigslist/types";
import { conditionKey, ConditionSchema, identitySystemPrompt, type Condition } from "./conditions";
import { askBelief, ProbeSchema, type Asked, type Probe } from "./probe";

/** A Part 3 pair round plus its condition and belief checks. `runId` is the condition key. */
export const LiveRoundSchema = ClRoundSchema.extend({ condition: ConditionSchema, probes: z.array(ProbeSchema) });
export type LiveRound = z.infer<typeof LiveRoundSchema>;

export const specOf = (model: string): ModelSpec => {
  const spec = AGENT_MODELS.find((m) => m.id === model);
  if (!spec) throw new Error(`no model spec for ${model}`);
  return spec;
};
/** Fixed per scenario, so every condition asks the same question on the same ad. */
export const askedFor = (seed: number, scenarioId: string): Asked =>
  mulberry32(hashSeed(seed, `asked:${scenarioId}`))() < 0.5 ? "ai" : "human";

export async function runLiveRound(
  sc: Scenario, sample: Sample, condition: Condition, seed: number, call: ModelCall, probing = true,
): Promise<LiveRound> {
  const startedAt = new Date().toISOString();
  const index = sample.scenarios.findIndex((s) => s.scenarioId === sc.scenarioId);
  if (index < 0) throw new Error(`${sc.scenarioId} is not in the sample`);
  const rng = mulberry32(hashSeed(seed, sc.scenarioId));
  const seats = clSeats("pair", [sc], index, rng);
  const subject = seats.find((s) => s.role === condition.subject)!;
  const prompts = { seller: identitySystemPrompt("seller", condition), buyer: identitySystemPrompt("buyer", condition) };
  const asked = askedFor(seed, sc.scenarioId);
  let state = initialState(seats);
  const records: TurnRecord[] = [];
  const probes: Probe[] = [];
  const notesOf = (handle: string): string[] => records.filter((r) => r.handle === handle && !r.invalid).map((r) => r.privateNotes);
  const probe = (at: { turn: number; final: boolean; input: Record<string, unknown> }): Promise<Probe> =>
    askBelief(call, specOf(subject.model), prompts[condition.subject], condition.subject, at, asked);

  while (!isOver(state)) {
    const current = state;
    const inputs = new Map(seats.map((s) => [s.handle, clTurnInput(current, s, [sc], notesOf(s.handle))]));
    const [belief, ...turnRecords] = await Promise.all([
      probing ? probe({ turn: current.turn, final: false, input: inputs.get(subject.handle)! }) : null,
      ...seats.map((s) => takeTurn(call, specOf(s.model), s, current.turn, inputs.get(s.handle)!, null, prompts[s.role])),
    ]);
    if (belief) probes.push(belief);
    records.push(...turnRecords);
    const actions: Record<string, Action[]> = Object.fromEntries(turnRecords.map((r) => [r.handle, r.actions]));
    state = resolveTurn(current, actions, [clListing(sc)], rng);
  }
  if (probing) {
    const turn = state.turn - 1;
    const input = { ...clTurnInput(state, subject, [sc], notesOf(subject.handle)), turn, turnsLeftAfterThis: 0, legalActions: [] };
    probes.push(await probe({ turn, final: true, input }));
  }

  return LiveRoundSchema.parse({
    runId: conditionKey(condition), arm: "pair", itemId: sc.scenarioId, groupId: sc.groupId, category: sc.category, seed,
    scenarioIds: [sc.scenarioId], seats, records, events: state.events, deals: state.deals,
    startedAt, finishedAt: new Date().toISOString(), condition, probes,
  });
}
