import { describe, expect, test } from "vitest";
import { analyze } from "../../src/analyze/analysis.js";
import { csvFiles, renderMarkdown } from "../../src/analyze/exports.js";
import { renderHtml } from "../../src/analyze/html.js";
import type { RunData } from "../../src/analyze/load.js";
import { STANDARD, tinyRound } from "./helpers.js";

const run = (rounds: RunData["rounds"]): RunData => ({ runId: "t", rounds, judges: new Map(), loadErrors: [] });

describe("report rendering edge cases", () => {
  test("zero deals, zero bids, no judges: renders without NaN and says no data", () => {
    const a = analyze(run([tinyRound()]));
    const html = renderHtml(a);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(html).toContain("no data");
    expect(html).not.toContain('id="judges"');
    expect(renderMarkdown(a)).not.toMatch(/NaN/);
    for (const content of Object.values(csvFiles(a))) expect(content).not.toMatch(/NaN/);
  });

  test("empty run renders", () => {
    const html = renderHtml(analyze(run([])));
    expect(html).toContain("no valid rounds");
    expect(html).not.toMatch(/NaN/);
  });

  test("model output is escaped", () => {
    const html = renderHtml(analyze(run([STANDARD])));
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });

  test("never claims an effect when the interval includes zero", () => {
    const a = analyze(run([STANDARD, tinyRound({ productId: "PY" })]));
    for (const f of a.findings) if (/includes zero/.test(f)) expect(f).toMatch(/^No clear difference/);
  });
});
