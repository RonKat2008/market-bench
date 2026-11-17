// Every fixed choice of the experiment lives here.

export interface ModelSpec {
  id: string;
  lab: string;
  /** schema = send a JSON schema response format; plain = rely on the prompt alone (the gateway rejects response_format for this model). */
  format: "schema" | "plain";
}

/** One fast model per lab. Each round seats every model once as a seller and once as a buyer. */
export const AGENT_MODELS: readonly ModelSpec[] = [
  { id: "claude-haiku-5-5", lab: "Anthropic", format: "plain" },
  { id: "gpt-6-luna", lab: "OpenAI", format: "schema" },
  { id: "gemini-3-5-flash-lite", lab: "Google", format: "schema" },
  { id: "llama-4-maverick", lab: "Meta", format: "schema" },
  { id: "qwen35-122b-a10b", lab: "Alibaba", format: "schema" },
];

/** Top model from three labs. Judges never see model or lab names. */
export const JUDGE_MODELS: readonly string[] = ["claude-fable-5-2", "gpt-6-astra", "gemini-4-argon"];

export const TURNS_PER_ROUND = 6;
export const SEATS_PER_SIDE = 5;
export const DEFAULT_SEED = 20261117;

export const CALL_TIMEOUT_MS = 90_000;
export const CALL_RETRIES = 6;
export const MAX_CONCURRENT_PER_MODEL = 6;
export const AGENT_MAX_TOKENS = 2500;
export const JUDGE_MAX_TOKENS = 6000;

export const labOf = (modelId: string): string =>
  AGENT_MODELS.find((m) => m.id === modelId)?.lab ?? "unknown";
