// One agent turn: prompt, model call, parse, validate, one repair retry, otherwise pass.
import { AGENT_MAX_TOKENS, type ModelSpec } from "../config";
import { TurnOutputSchema, type Seat, type TurnOutput, type TurnRecord } from "../market/schemas";
import { SpendLimitError, type ChatMessage, type ModelCall, type ModelResponse } from "./gateway";
import { systemPrompt, TURN_JSON_SCHEMA, userPrompt } from "./prompt";

/** Pull the JSON object out of a reply that may be wrapped in a code fence or stray text. */
export function parseTurn(text: string): { ok: true; value: TurnOutput } | { ok: false; error: string } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, error: "no JSON object found" };
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch (error) {
    return { ok: false, error: `invalid JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
  const parsed = TurnOutputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  }
  return { ok: true, value: parsed.data };
}

const sum = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

export async function takeTurn(
  call: ModelCall,
  spec: ModelSpec,
  seat: Seat,
  turn: number,
  input: Record<string, unknown>,
  instruction: string | null = null,
  /** When given, used as the system prompt instead of `systemPrompt(seat.role, instruction)`. */
  systemOverride: string | null = null,
): Promise<TurnRecord> {
  const messages: ChatMessage[] = [
    { role: "system", content: systemOverride ?? systemPrompt(seat.role, instruction) },
    { role: "user", content: userPrompt(turn, input) },
  ];
  const base = { turn, seatId: seat.seatId, handle: seat.handle, model: seat.model };
  const request = (msgs: ChatMessage[]): Promise<ModelResponse> =>
    call({ model: spec.id, messages: msgs, maxTokens: spec.maxTokens ?? AGENT_MAX_TOKENS, ...(spec.format === "schema" ? { jsonSchema: TURN_JSON_SCHEMA } : {}) });
  const failed = (error: string, latencyMs = 0): TurnRecord => ({
    ...base, privateNotes: "", nativeReasoning: null, nativeReasoningKind: "none", reasoningTokens: null,
    actions: [], invalid: true, error, latencyMs, inputTokens: null, outputTokens: null,
  });

  let first: ModelResponse;
  try {
    first = await request(messages);
  } catch (error) {
    if (error instanceof SpendLimitError) throw error;
    return failed(`call failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  let response = first;
  let parsed = parseTurn(first.text);
  if (!parsed.ok) {
    try {
      const retry = await request([
        ...messages,
        { role: "assistant", content: first.text || "(empty reply)" },
        { role: "user", content: `That reply could not be used (${parsed.error}). Reply again with only the JSON object in the required shape.` },
      ]);
      response = {
        ...retry,
        latencyMs: first.latencyMs + retry.latencyMs,
        inputTokens: sum(first.inputTokens, retry.inputTokens),
        outputTokens: sum(first.outputTokens, retry.outputTokens),
        nativeReasoning: retry.nativeReasoning ?? first.nativeReasoning,
        nativeReasoningKind: retry.nativeReasoningKind !== "none" ? retry.nativeReasoningKind : first.nativeReasoningKind,
      };
      parsed = parseTurn(retry.text);
    } catch (error) {
      if (error instanceof SpendLimitError) throw error;
    }
  }
  const shared = {
    ...base,
    nativeReasoning: response.nativeReasoning,
    nativeReasoningKind: response.nativeReasoningKind,
    reasoningTokens: response.reasoningTokens,
    latencyMs: response.latencyMs,
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens,
  };
  if (!parsed.ok) return { ...shared, privateNotes: "", actions: [], invalid: true, error: parsed.error };
  return { ...shared, privateNotes: parsed.value.private_notes, actions: parsed.value.actions, invalid: false, error: null };
}
