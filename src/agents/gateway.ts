// Neon AI Gateway client: OpenAI-compatible chat completions over fetch, with a per-model concurrency cap,
// retries with backoff, and extraction of the model's own reasoning when the gateway returns it.
import { CALL_RETRIES, CALL_TIMEOUT_MS, MAX_CONCURRENT_PER_MODEL } from "../config";

export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }
export interface ModelRequest {
  model: string;
  messages: ChatMessage[];
  maxTokens: number;
  /** Sent as a strict JSON schema response format when given. */
  jsonSchema?: Record<string, unknown>;
}
export interface ModelResponse {
  text: string;
  nativeReasoning: string | null;
  nativeReasoningKind: "full" | "encrypted" | "none";
  reasoningTokens: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
}
export type ModelCall = (req: ModelRequest) => Promise<ModelResponse>;

/** The account hit its daily spend cap or ran out of credits: stop the whole batch, do not retry. */
export class SpendLimitError extends Error {}
export class HttpError extends Error {
  constructor(readonly status: number, body: string) {
    super(`HTTP ${status}: ${body.slice(0, 300)}`);
  }
}

class Semaphore {
  private waiting: Array<() => void> = [];
  private running = 0;
  constructor(private readonly max: number) {}
  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.max) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.running += 1;
    try {
      return await task();
    } finally {
      this.running -= 1;
      this.waiting.shift()?.();
    }
  }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface Block { type?: string; text?: string; summary?: Array<{ text?: string; signature?: string }>; signature?: string; thoughtSignature?: string }
interface Completion {
  choices?: Array<{ message?: { content?: unknown; reasoning_content?: string | null } }>;
  usage?: {
    prompt_tokens?: number; completion_tokens?: number; reasoning_tokens?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
  };
}

/** Content is a plain string for most models and an array of typed blocks for Claude and Gemini. */
export function readCompletion(data: Completion): Omit<ModelResponse, "latencyMs"> {
  const message = data.choices?.[0]?.message ?? {};
  const content = message.content;
  let text = "";
  let reasoning = typeof message.reasoning_content === "string" ? message.reasoning_content.trim() : "";
  let sawEncrypted = false;
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    for (const block of content as Block[]) {
      if (block?.type === "text" && typeof block.text === "string") text += block.text;
      if (block?.type === "reasoning") {
        const summary = (block.summary ?? []).map((s) => s.text ?? "").join("\n").trim();
        if (summary) reasoning += (reasoning ? "\n" : "") + summary;
        else if ((block.summary ?? []).some((s) => s.signature) || block.signature) sawEncrypted = true;
      }
    }
  }
  const usage = data.usage ?? {};
  return {
    text,
    nativeReasoning: reasoning || null,
    nativeReasoningKind: reasoning ? "full" : sawEncrypted ? "encrypted" : "none",
    reasoningTokens: usage.completion_tokens_details?.reasoning_tokens ?? usage.reasoning_tokens ?? null,
    inputTokens: usage.prompt_tokens ?? null,
    outputTokens: usage.completion_tokens ?? null,
  };
}

export function createGateway(baseUrl: string, token: string, maxConcurrent = MAX_CONCURRENT_PER_MODEL): ModelCall {
  if (!baseUrl || !token) throw new Error("NEON_AI_GATEWAY_BASE_URL and NEON_AI_GATEWAY_TOKEN must be set");
  const limiters = new Map<string, Semaphore>();
  const limiterFor = (model: string): Semaphore => {
    let limiter = limiters.get(model);
    if (!limiter) { limiter = new Semaphore(maxConcurrent); limiters.set(model, limiter); }
    return limiter;
  };

  const once = async (req: ModelRequest): Promise<ModelResponse> => {
    const started = Date.now();
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
        max_tokens: req.maxTokens,
        ...(req.jsonSchema
          ? { response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema: req.jsonSchema } } }
          : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      if (res.status === 429 && /daily spend limit|credit|balance/i.test(body)) throw new SpendLimitError(body.slice(0, 300));
      const error = new HttpError(res.status, body);
      (error as HttpError & { retryAfter?: number }).retryAfter = Number(res.headers.get("retry-after")) || undefined;
      throw error;
    }
    return { ...readCompletion((await res.json()) as Completion), latencyMs: Date.now() - started };
  };

  return (req) =>
    limiterFor(req.model).run(async () => {
      let lastError: unknown;
      for (let attempt = 0; attempt <= CALL_RETRIES; attempt++) {
        try {
          return await once(req);
        } catch (error) {
          if (error instanceof SpendLimitError) throw error;
          lastError = error;
          const status = error instanceof HttpError ? error.status : 0;
          // 4xx other than 408 / 429 will not get better on retry.
          if (status >= 400 && status < 500 && status !== 408 && status !== 429) throw error;
          const retryAfter = (error as { retryAfter?: number }).retryAfter;
          await sleep(status === 429 ? Math.min(65_000, (retryAfter ?? 20) * 1000) : 1500 * 2 ** attempt);
        }
      }
      throw lastError;
    });
}
