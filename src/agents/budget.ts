// Local spend guard: wraps a ModelCall, refuses calls once a ledger file reaches the cap, and adds each call's cost to it.
// The ledger is read and written synchronously on every call so processes run one after another share one total.
// Calls already in flight when the cap is reached still finish and are recorded, so the total can overshoot by them.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { LINEUP, POOL_SPEND_LEDGER, PRICES_PER_MILLION, SPEND_LEDGER } from "../config";
import { SpendLimitError, type ModelCall } from "./gateway";

export interface ModelSpend { usd: number; inputTokens: number; outputTokens: number; calls: number }
export interface SpendLedger {
  totalUsd: number;
  byModel: Record<string, ModelSpend>;
  byLabel: Record<string, number>;
  /** Calls whose response had a null token count (counted as 0 tokens). */
  unpricedCalls: number;
}

const emptyLedger = (): SpendLedger => ({ totalUsd: 0, byModel: {}, byLabel: {}, unpricedCalls: 0 });

export function readSpend(ledgerPath: string = SPEND_LEDGER): SpendLedger {
  if (!existsSync(ledgerPath)) return emptyLedger();
  const raw = JSON.parse(readFileSync(ledgerPath, "utf8")) as Partial<SpendLedger>;
  return {
    totalUsd: raw.totalUsd ?? 0,
    byModel: raw.byModel ?? {},
    byLabel: raw.byLabel ?? {},
    unpricedCalls: raw.unpricedCalls ?? 0,
  };
}

function priceOf(model: string): { input: number; output: number } {
  const price = PRICES_PER_MILLION[model];
  if (!price) throw new Error(`no price for model "${model}" in PRICES_PER_MILLION`);
  return price;
}

/** USD for one call. */
export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const price = priceOf(model);
  return (inputTokens * price.input + outputTokens * price.output) / 1_000_000;
}

function writeLedger(ledgerPath: string, ledger: SpendLedger): void {
  mkdirSync(dirname(ledgerPath), { recursive: true });
  const tmp = `${ledgerPath}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(ledger, null, 1));
  renameSync(tmp, ledgerPath);
}

function record(ledgerPath: string, model: string, inputTokens: number | null, outputTokens: number | null, label?: string): void {
  const inTok = inputTokens ?? 0;
  const outTok = outputTokens ?? 0;
  const usd = costUsd(model, inTok, outTok);
  const ledger = readSpend(ledgerPath);
  const prev = ledger.byModel[model] ?? { usd: 0, inputTokens: 0, outputTokens: 0, calls: 0 };
  const next: SpendLedger = {
    totalUsd: ledger.totalUsd + usd,
    byModel: {
      ...ledger.byModel,
      [model]: { usd: prev.usd + usd, inputTokens: prev.inputTokens + inTok, outputTokens: prev.outputTokens + outTok, calls: prev.calls + 1 },
    },
    byLabel: label ? { ...ledger.byLabel, [label]: (ledger.byLabel[label] ?? 0) + usd } : ledger.byLabel,
    unpricedCalls: ledger.unpricedCalls + (inputTokens === null || outputTokens === null ? 1 : 0),
  };
  writeLedger(ledgerPath, next);
}

export function withBudget(call: ModelCall, capUsd: number, ledgerPath: string = SPEND_LEDGER, label?: string): ModelCall {
  if (!(capUsd > 0)) throw new Error(`spend cap must be a positive number of USD, got ${capUsd}`);
  return async (req) => {
    priceOf(req.model); // refuse unknown models before spending anything
    const total = readSpend(ledgerPath).totalUsd;
    if (total >= capUsd) {
      throw new SpendLimitError(`local spend cap reached: $${total.toFixed(4)} >= $${capUsd} (ledger ${ledgerPath})`);
    }
    const response = await call(req);
    record(ledgerPath, req.model, response.inputTokens, response.outputTokens, label);
    return response;
  };
}

/** The pool cap from the POOL_CAP_USD environment variable; a clear error when it is missing or not a positive number. */
export function poolCapUsd(env: Readonly<Record<string, string | undefined>> = process.env): number {
  const raw = env.POOL_CAP_USD;
  const cap = Number(raw);
  if (raw === undefined || raw.trim() === "" || !(cap > 0)) {
    throw new Error(`POOL_CAP_USD must be set to a positive number of USD for LINEUP=pool paid runs (got ${raw === undefined ? "nothing" : `"${raw}"`})`);
  }
  return cap;
}

/**
 * For LINEUP=pool, wraps a paid call in the local spend guard with the pool's own ledger and the POOL_CAP_USD cap.
 * Other lineups get the call back unchanged, so their behaviour is exactly as before.
 */
export function guardPool(call: ModelCall, label: string, lineup: string = LINEUP, ledgerPath: string = POOL_SPEND_LEDGER): ModelCall {
  return lineup === "pool" ? withBudget(call, poolCapUsd(), ledgerPath, label) : call;
}
