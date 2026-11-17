// Formatting and escaping helpers shared by the HTML, Markdown and CSV writers.
import type { Interval } from "./stats.js";

export const NO_DATA = "no data";

/** Escape untrusted text for HTML element content and attribute values. */
export function esc(s: string | number | null | undefined): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ok = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export function fmtNum(v: number | null | undefined, digits = 1): string {
  return ok(v) ? v.toFixed(digits) : NO_DATA;
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  return ok(v) ? `${v.toFixed(digits)}%` : NO_DATA;
}

/** Signed percentage points, e.g. "+3.2 pts". */
export function fmtPts(v: number | null | undefined, digits = 1): string {
  return ok(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)} pts` : NO_DATA;
}

export function fmtUsd(v: number | null | undefined, digits = 0): string {
  if (!ok(v)) return NO_DATA;
  const sign = v < 0 ? "−" : "";
  return `${sign}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function fmtCI(iv: Interval, digits = 1): string {
  const f = (v: number): string => `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`;
  return ok(iv.lo) && ok(iv.hi) ? `[${f(iv.lo)}, ${f(iv.hi)}]` : "no interval";
}

export function fmtRate(num: number, den: number, digits = 1): string {
  return den > 0 ? `${num} / ${den} (${((num / den) * 100).toFixed(digits)}%)` : NO_DATA;
}

/** CSV field with quoting; also neutralises spreadsheet formula prefixes in text. */
export function csvField(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(Math.round(v * 10000) / 10000) : "";
  let s = String(v);
  if (/^[=+\-@]/.test(s) && typeof v === "string") s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csv(header: readonly string[], rows: readonly (readonly (string | number | boolean | null)[])[]): string {
  return [header.map(csvField).join(","), ...rows.map((r) => r.map(csvField).join(","))].join("\n") + "\n";
}

/** Markdown table cell: escape pipes and newlines. */
export function mdCell(s: string | number): string {
  return String(s).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function mdTable(header: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const line = (cells: readonly (string | number)[]): string => `| ${cells.map(mdCell).join(" | ")} |`;
  return [line(header), `|${header.map(() => " --- ").join("|")}|`, ...rows.map(line)].join("\n");
}
