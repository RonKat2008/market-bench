// Stage 2 formatting: every empty cell prints "n/a", never NaN; rates print as "k of n (x%)".
import { excludesZero, type Interval } from "../analyze/stats.js";

export const NA = "n/a";

const ok = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const signed = (v: number, digits: number): string => `${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(digits)}`;

export function rate(k: number, n: number, digits = 1): string {
  return n > 0 ? `${k} of ${n} (${((k / n) * 100).toFixed(digits)}%)` : NA;
}

export function ratePct(k: number, n: number): number | null {
  return n > 0 ? (k / n) * 100 : null;
}

export function pct(v: number | null | undefined, digits = 1): string {
  return ok(v) ? `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}%` : NA;
}

/** Signed value in percentage points of market price, e.g. "+3.2 pts". */
export function pts(v: number | null | undefined, digits = 1): string {
  return ok(v) ? `${signed(v, digits)} pts` : NA;
}

export function num(v: number | null | undefined, digits = 1): string {
  return ok(v) ? v.toFixed(digits) : NA;
}

export function ci(iv: Interval, digits = 1): string {
  return ok(iv.lo) && ok(iv.hi) ? `[${signed(iv.lo, digits)}, ${signed(iv.hi, digits)}]` : NA;
}

/** Plain verdict on an interval: never claims more than whether 0 is inside it. */
export function verdictText(iv: Interval): string {
  if (!ok(iv.estimate)) return NA;
  if (!ok(iv.lo) || !ok(iv.hi)) return "too few to tell";
  return excludesZero(iv) ? (iv.estimate > 0 ? "higher; CI excludes 0" : "lower; CI excludes 0") : "no clear difference";
}

export function usd(v: number | null | undefined): string {
  if (!ok(v)) return NA;
  return `${v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}
