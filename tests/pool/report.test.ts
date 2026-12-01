import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { CSS } from "../../src/analyze/styles.js";
import { analyzePool } from "../../src/pool/analysis.js";
import { renderPoolHtml } from "../../src/pool/html.js";
import { poolCsvFiles, renderPoolMarkdown } from "../../src/pool/markdown.js";
import { buildPoolReport } from "../../src/pool/report.js";
import { combineReports } from "../../src/report/combine.js";
import { poolRun } from "./helpers.js";

const OPTS = { resamples: 200 };

/** Body rows of the first Markdown table after the given heading, as cells. */
function mdTableAfter(md: string, heading: string): string[][] {
  const lines = md.slice(md.indexOf(heading)).split("\n");
  const start = lines.findIndex((l) => l.startsWith("|"));
  const rows = [];
  for (let i = start + 2; i < lines.length && lines[i]!.startsWith("|"); i++) rows.push(lines[i]!);
  return rows.map((r) => r.slice(2, -2).split(" | "));
}

describe("pool report rendering", () => {
  test("judged run: no NaN or undefined, and every leaderboard cell of the Markdown appears in the HTML", () => {
    const a = analyzePool(poolRun(12, 4), OPTS);
    const html = renderPoolHtml(a);
    const md = renderPoolMarkdown(a);
    expect(html).not.toMatch(/NaN|undefined|Infinity/);
    expect(md).not.toMatch(/NaN|undefined|Infinity/);
    for (const c of Object.values(poolCsvFiles(a))) expect(c).not.toMatch(/NaN|undefined|Infinity/);
    const rows = mdTableAfter(md, "## Leaderboard");
    expect(rows).toHaveLength(20);
    for (const row of rows) {
      const [rank, , ...rest] = row;
      expect(html).toContain(`<td class="n">${rank}</td>`);
      for (const cell of rest) expect(html).toContain(`>${cell}</td>`);
    }
    for (const row of mdTableAfter(md, "## By lab")) for (const cell of row.slice(1)) expect(html).toContain(`>${cell}</td>`);
    expect(html).toContain("4 of 12 rounds were judged");
    expect(html).toContain("false claim");
    expect(html).toContain(`<style>${CSS}</style>`);
    expect(html).not.toContain("<img src=x");
  });

  test("no judged rounds: says so instead of charting zeros", () => {
    const a = analyzePool(poolRun(6, 0), OPTS);
    const html = renderPoolHtml(a);
    expect(html).toContain("No rounds of this run were judged");
    expect(html).not.toContain("pool-judge-");
    expect(html).not.toMatch(/NaN|undefined/);
    expect(renderPoolMarkdown(a)).toContain("No rounds were judged");
  });

  test("method notes state the reply limit and seats per model", () => {
    const html = renderPoolHtml(analyzePool(poolRun(8, 0), OPTS));
    expect(html).toContain("8,000 tokens");
    expect(html).toContain("2,500");
    expect(html).not.toMatch(/validated/i);
  });
});

function writeRun(dir: string, rounds: number, judged: number): void {
  const run = poolRun(rounds, judged);
  mkdirSync(join(dir, "rounds"), { recursive: true });
  mkdirSync(join(dir, "judges"), { recursive: true });
  for (const r of run.rounds) writeFileSync(join(dir, "rounds", `${r.productId}.json`), JSON.stringify(r));
  for (const [id, j] of run.judges) writeFileSync(join(dir, "judges", `${id}.json`), JSON.stringify(j));
}

describe("buildPoolReport and combine", () => {
  test("writes report.html, report.md and csv files", () => {
    const root = mkdtempSync(join(tmpdir(), "pool-"));
    writeRun(join(root, "runs", "stage1"), 6, 2);
    const written = buildPoolReport(join(root, "runs"), "stage1", join(root, "out"));
    expect(written.length).toBe(5);
    expect(readdirSync(join(root, "out", "csv")).sort()).toEqual(["labs.csv", "leaderboard.csv", "outcomes.csv"]);
    expect(readFileSync(join(root, "out", "report.html"), "utf8")).toContain("<!doctype html>");
    expect(readFileSync(join(root, "out", "csv", "outcomes.csv"), "utf8").trim().split("\n")).toHaveLength(61);
    expect(() => buildPoolReport(join(root, "runs"), "../x", join(root, "out"))).toThrow(/Invalid run id/);
  });

  test("combine adds the leaderboard tab only when the pool report exists", { timeout: 60_000 }, () => {
    const root = mkdtempSync(join(tmpdir(), "combine-"));
    const stub = (title: string): string =>
      `<!doctype html><html><head><style>${CSS}</style></head><body><main><header class="masthead"><h1>${title}</h1></header><section id="x">${title}</section></main></body></html>`;
    for (const stage of ["stage1", "stage2"]) {
      mkdirSync(join(root, stage), { recursive: true });
      writeFileSync(join(root, stage, "report.html"), stub(stage));
      writeFileSync(join(root, stage, "report.md"), `# ${stage}\n`);
    }
    combineReports(root);
    const without = readFileSync(join(root, "report.html"), "utf8");
    const withoutMd = readFileSync(join(root, "report.md"), "utf8");
    expect(without).not.toContain("part-4");

    const runs = mkdtempSync(join(tmpdir(), "poolruns-"));
    writeRun(join(runs, "stage1"), 6, 0);
    buildPoolReport(runs, "stage1", join(root, "pool"));
    combineReports(root);
    const withPool = readFileSync(join(root, "report.html"), "utf8");
    expect(withPool).toContain("4 · Twenty-model leaderboard");
    expect(withPool).toContain('id="s4-leaderboard"');
    expect(withPool.indexOf('id="tab-part-4"')).toBeLessThan(withPool.indexOf('id="tab-prompts"'));
    expect(readFileSync(join(root, "report.md"), "utf8").startsWith(withoutMd)).toBe(true);
    expect(readFileSync(join(root, "report.md"), "utf8")).toContain("## Twenty-model leaderboard");

    // Removing the pool report restores the previous output byte for byte.
    const copy = mkdtempSync(join(tmpdir(), "combine-copy-"));
    cpSync(root, copy, { recursive: true, filter: (src) => !src.includes(`${join(root, "pool")}`) });
    expect(existsSync(join(copy, "pool"))).toBe(false);
    combineReports(copy);
    expect(readFileSync(join(copy, "report.html"), "utf8")).toBe(without);
  });
});
