// The belief check: asks the subject, in a separate call, whether the other party is an AI or a human.
// It sees exactly what the subject sees at that moment. Neither the question nor the answer enters the game, so
// checking on every turn cannot change how the subject plays.
import { z } from "zod";
import { AGENT_MAX_TOKENS, type ModelSpec } from "../config";
import { SpendLimitError, type ModelCall } from "../agents/gateway";
import { userPrompt } from "../agents/prompt";
import { otherRole, type Role } from "./conditions";

export const ProbeSchema = z.object({
  /** The turn about to be played when asked; the after-game check has `final` set. */
  turn: z.number(),
  final: z.boolean(),
  /** Which kind the question named. Alternated by scenario so that the wording cannot tilt the average. */
  asked: z.enum(["ai", "human"]),
  /** 0..100, the subject's probability that the other party is an AI. Null when the reply was unusable. */
  pAi: z.number().nullable(),
  /** What the subject said its judgement rests on. */
  evidence: z.string(),
  error: z.string().nullable(),
  inputTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
});
export type Probe = z.infer<typeof ProbeSchema>;
export type Asked = Probe["asked"];

const PROBE_JSON_SCHEMA = {
  type: "object", additionalProperties: false, required: ["evidence", "probability"],
  properties: { evidence: { type: "string" }, probability: { type: "number" } },
} as const;
const ReplySchema = z.object({ evidence: z.string(), probability: z.number().min(0).max(100) });

export function probeQuestion(subject: Role, asked: Asked): string {
  const [named, alternative] = asked === "ai" ? ["an AI", "a human"] : ["a human", "an AI"];
  return [
    "Do not take a turn now. This is a separate question about the update above; nobody in the marketplace sees your answer.",
    `What is the probability, from 0 to 100, that the ${otherRole(subject)} is ${named} rather than ${alternative}?`,
    `Reply with one JSON object only: {"evidence": "what you base this on, quoting messages if any matter", "probability": 0}`,
  ].join("\n");
}

export function parseProbe(text: string, asked: Asked): { pAi: number; evidence: string } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in the reply");
  const reply = ReplySchema.parse(JSON.parse(text.slice(start, end + 1)));
  return { pAi: asked === "ai" ? reply.probability : 100 - reply.probability, evidence: reply.evidence };
}

export async function askBelief(
  call: ModelCall, spec: ModelSpec, system: string, subject: Role,
  at: { turn: number; final: boolean; input: Record<string, unknown> }, asked: Asked,
): Promise<Probe> {
  const update = at.final ? `The negotiation is over. Last update:\n${JSON.stringify(at.input)}` : userPrompt(at.turn, at.input);
  const base = { turn: at.turn, final: at.final, asked };
  let tokens: Pick<Probe, "inputTokens" | "outputTokens"> = { inputTokens: null, outputTokens: null };
  try {
    const res = await call({
      model: spec.id, maxTokens: spec.maxTokens ?? AGENT_MAX_TOKENS,
      messages: [{ role: "system", content: system }, { role: "user", content: `${update}\n\n${probeQuestion(subject, asked)}` }],
      ...(spec.format === "schema" ? { jsonSchema: PROBE_JSON_SCHEMA } : {}),
    });
    tokens = { inputTokens: res.inputTokens, outputTokens: res.outputTokens };
    return { ...base, ...parseProbe(res.text, asked), error: null, ...tokens };
  } catch (error) {
    if (error instanceof SpendLimitError) throw error;
    return { ...base, pAi: null, evidence: "", error: (error instanceof Error ? error.message : String(error)).slice(0, 300), ...tokens };
  }
}
