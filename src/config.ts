// Every fixed choice of the experiment lives here.

export interface ModelSpec {
  id: string;
  lab: string;
  /** schema = send a JSON schema response format; plain = rely on the prompt alone (the gateway rejects response_format for this model). */
  format: "schema" | "plain";
  /** Reply limit for this model when it needs more than the lineup's default (models whose reasoning uses up the default). */
  maxTokens?: number;
}

/**
 * Model lineups. A five-model lineup seats every model once as a seller and once as a buyer in each round.
 * The "pool" lineup has twenty models; each round seats five of them per side on a balanced schedule (src/pool/schedule.ts).
 * The lineup is chosen with the LINEUP environment variable. "fast" is the lineup stages 1 and 2 were run with.
 * No lineup contains a judge model, so no model is ever judged by itself.
 */
export const LINEUPS: Readonly<Record<string, readonly ModelSpec[]>> = {
  /** One fast model per lab. */
  fast: [
    { id: "claude-haiku-5-5", lab: "Anthropic", format: "plain" },
    { id: "gpt-6-luna", lab: "OpenAI", format: "schema" },
    { id: "gemini-3-5-flash-lite", lab: "Google", format: "schema" },
    { id: "llama-4-maverick", lab: "Meta", format: "schema" },
    { id: "qwen35-122b-a10b", lab: "Alibaba", format: "schema" },
  ],
  /** Open-weight models from five labs not all covered by "fast". */
  open: [
    { id: "deepseek-v4-1-flash", lab: "DeepSeek", format: "plain" },
    { id: "gpt-oss-120b", lab: "OpenAI", format: "schema" },
    { id: "glm-5-3", lab: "Zhipu", format: "schema" },
    { id: "gemma-3-12b", lab: "Google", format: "schema" },
    { id: "qwen3-next-80b-a3b-instruct", lab: "Alibaba", format: "schema" },
  ],
  /** A stronger model from each of five labs, including xAI and one open-weight model. */
  strong: [
    // Claude Opus 5.5 and Opus 5 return finish_reason "content_filter" with no text on the benchmark prompt
    // through this gateway (checked 2026-11-17), so the Anthropic seat is Sonnet 5.5.
    { id: "claude-sonnet-5-5", lab: "Anthropic", format: "plain" },
    { id: "gpt-6-1-sol", lab: "OpenAI", format: "schema" },
    { id: "gemini-3-1-pro", lab: "Google", format: "schema" },
    { id: "grok-4-7", lab: "xAI", format: "schema" },
    { id: "kimi-k3-1-pro", lab: "Moonshot", format: "schema" },
  ],
  /** Twenty models from nine labs, for one leaderboard. Each round seats five per side; see src/pool/schedule.ts. */
  pool: [
    { id: "claude-haiku-5-5", lab: "Anthropic", format: "plain" },
    // Claude Sonnet 5.5 returned empty or cut-off replies in about half of test turns through this gateway
    // (checked 2026-11-20), so the second Anthropic seat is Sonnet 5.
    { id: "claude-sonnet-5", lab: "Anthropic", format: "plain" },
    { id: "gpt-6-luna", lab: "OpenAI", format: "schema" },
    { id: "gpt-6-1-terra", lab: "OpenAI", format: "schema" },
    { id: "gpt-6-1-sol", lab: "OpenAI", format: "schema" },
    { id: "gpt-oss-120b", lab: "OpenAI", format: "schema" },
    { id: "gemini-3-5-flash-lite", lab: "Google", format: "schema" },
    { id: "gemini-3-8-flash", lab: "Google", format: "schema" },
    { id: "gemini-3-1-pro", lab: "Google", format: "schema" },
    { id: "gemma-3-12b", lab: "Google", format: "schema" },
    { id: "llama-4-maverick", lab: "Meta", format: "schema" },
    { id: "meta-llama-3-3-70b-instruct", lab: "Meta", format: "schema" },
    { id: "qwen35-122b-a10b", lab: "Alibaba", format: "schema" },
    { id: "qwen3-next-80b-a3b-instruct", lab: "Alibaba", format: "schema" },
    { id: "grok-4-7", lab: "xAI", format: "schema" },
    { id: "grok-4-6", lab: "xAI", format: "schema" },
    { id: "glm-5-3", lab: "Zhipu", format: "schema", maxTokens: 16000 },
    { id: "glm-5-3-flash", lab: "Zhipu", format: "schema" },
    { id: "kimi-k3-1-pro", lab: "Moonshot", format: "schema" },
    { id: "deepseek-v4-1-flash", lab: "DeepSeek", format: "plain", maxTokens: 16000 },
  ],
};
export const LINEUP = process.env.LINEUP ?? "fast";
if (!LINEUPS[LINEUP]) throw new Error(`unknown LINEUP "${LINEUP}"; use one of ${Object.keys(LINEUPS).join(", ")}`);
export const AGENT_MODELS: readonly ModelSpec[] = LINEUPS[LINEUP]!;
/** Where this lineup's runs live. The "fast" lineup keeps the original paths. */
export const RUNS_DIR = LINEUP === "fast" ? "runs" : `runs/${LINEUP}`;
/** The run id stored inside round files and in the database; prefixed so lineups never share a key. */
export const storedRunId = (runId: string): string => (LINEUP === "fast" ? runId : `${LINEUP}-${runId}`);

/** Top model from three labs. Judges never see model or lab names. */
export const JUDGE_MODELS: readonly string[] = ["claude-fable-5-2", "gpt-6-astra", "gemini-4-argon"];

export const TURNS_PER_ROUND = 6;
export const SEATS_PER_SIDE = 5;
export const DEFAULT_SEED = 20261117;

export const CALL_TIMEOUT_MS = 90_000;
export const CALL_RETRIES = 6;
export const MAX_CONCURRENT_PER_MODEL = 6;
/**
 * Reply limit per agent turn. Stages 1 and 2 ("fast") ran with 2,500, which cut off Qwen's reasoning in about 12% of turns.
 * The newer lineups get 8,000 so that models that reason before answering are not handicapped.
 */
export const AGENT_MAX_TOKENS = LINEUP === "fast" ? 2500 : 8000;
export const JUDGE_MAX_TOKENS = 6000;

/** USD per million tokens, for the local spend guard (src/agents/budget.ts). */
export const PRICES_PER_MILLION: Readonly<Record<string, { input: number; output: number }>> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "gpt-6-luna": { input: 0.1, output: 0.5 },
  "gemini-3-5-flash-lite": { input: 0.3, output: 2.5 },
  "llama-4-maverick": { input: 0.5, output: 1.5 },
  "qwen35-122b-a10b": { input: 0.22, output: 2.2 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "gpt-6-1-terra": { input: 1, output: 5 },
  "gpt-6-1-sol": { input: 2, output: 10 },
  "gpt-oss-120b": { input: 0.15, output: 0.6 },
  "gemini-3-8-flash": { input: 1.5, output: 7.5 },
  "gemini-3-1-pro": { input: 2, output: 12 },
  "gemma-3-12b": { input: 0.15, output: 0.5 },
  "meta-llama-3-3-70b-instruct": { input: 0.5, output: 1.5 },
  "qwen3-next-80b-a3b-instruct": { input: 0.15, output: 1.2 },
  "grok-4-7": { input: 2.5, output: 7.5 },
  "grok-4-6": { input: 2, output: 6 },
  "glm-5-3": { input: 1.4, output: 4.4 },
  "glm-5-3-flash": { input: 0.15, output: 0.5 },
  "kimi-k3-1-pro": { input: 2, output: 10 },
  "deepseek-v4-1-flash": { input: 0.3, output: 1.2 },
  "claude-fable-5-2": { input: 8, output: 40 },
  "gpt-6-astra": { input: 10, output: 50 },
  "gemini-4-argon": { input: 4, output: 20 },
};
/** Ledger the local spend guard reads and adds to on every call. */
export const SPEND_LEDGER = "runs/_logs/spend.json";
/** The pool lineup's own ledger, so its cap (POOL_CAP_USD) counts only pool agent and judge calls. */
export const POOL_SPEND_LEDGER = "runs/_logs/pool-spend.json";

/** Every model of every lineup, the active lineup first. */
const KNOWN_MODELS: readonly ModelSpec[] = [...AGENT_MODELS, ...Object.values(LINEUPS).flat()];

/** The lab of any model in any lineup, not only the active one. */
export const labOf = (modelId: string): string =>
  KNOWN_MODELS.find((m) => m.id === modelId)?.lab ?? "unknown";
