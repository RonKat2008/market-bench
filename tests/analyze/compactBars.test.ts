import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { LINEUPS, labOf } from "../../src/config.js";
import { barPanels, displayName, modelColor, type Panel } from "../../src/analyze/charts.js";
import { labLogo, labLogoDark } from "../../src/analyze/charts/logos.js";
import { CSS } from "../../src/analyze/styles.js";
import { nonCompactCases } from "./compactBarsCases.js";

const POOL = (LINEUPS.pool ?? []).map((m) => m.id);
/** 20 bars of 44px with 8px gaps and 10px padding either side. */
const NATURAL_W = 10 * 2 + 20 * 44 + 19 * 8;

const panel = (label: string, shift: number): Panel => ({
  label,
  bars: POOL.map((id, i) => {
    const v = ((i * 37 + shift) % 51) - 15 + 0.25;
    return { key: id, name: displayName(id), color: modelColor(id), value: v, lo: v - 3, hi: v + 4, n: 30 + i };
  }),
});
const spec = (panels: readonly Panel[]) => ({
  id: "pc", title: "Pool surplus", valueHead: "Surplus", desc: "Bars are means.", panels,
  fmtValue: (v: number) => `${v.toFixed(1)}%`, fmtCI: (v: number) => v.toFixed(1), compact: true,
});
const count = (html: string, re: RegExp): number => html.match(re)?.length ?? 0;

describe("compact bar panels", () => {
  test("pool lineup has twenty models", () => expect(POOL).toHaveLength(20));

  test("single panel renders 20 named bars at natural width in a scroller", () => {
    const html = barPanels(spec([panel("", 0)]));
    expect(html).not.toMatch(/NaN|undefined/);
    expect(count(html, /<path class="bar"/g)).toBe(20);
    expect(count(html, /<text class="bname bname-c"/g)).toBe(20);
    for (const id of POOL) expect(html).toContain(`>${displayName(id).split(" ")[0]}`);
    expect(html).toContain(`style="width:${NATURAL_W}px;max-width:none"`);
    expect(html).toContain(`viewBox="0 0 ${NATURAL_W} `);
    expect(html).toContain('class="bar-scroll"');
    expect(html).toContain('class="bar-panels single compact"');
  });

  test("seller and buyer panels each get their own scroller", () => {
    const html = barPanels(spec([panel("Seller", 5), panel("Buyer", 11)]));
    expect(html).not.toMatch(/NaN|undefined/);
    expect(count(html, /<path class="bar"/g)).toBe(40);
    expect(count(html, /class="bar-scroll"/g)).toBe(2);
    expect(count(html, /<text class="val val-c"/g)).toBe(40);
  });

  test("neighbouring value labels never share a row", () => {
    const html = barPanels({ ...spec([panel("", 0)]), fmtValue: (v: number) => `${v.toFixed(1)} pts` });
    const labels = [...html.matchAll(/<text class="val val-c" x="([\d.]+)" y="([\d.-]+)"/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    expect(labels).toHaveLength(20);
    const base = Number(html.match(/<line class="baseline"[^>]* y1="([\d.]+)"/)?.[1]);
    expect(Number.isFinite(base)).toBe(true);
    const sorted = [...labels].sort((a, b) => a.x - b.x);
    sorted.slice(1).forEach((l, i) => {
      const prev = sorted[i]!;
      const sameSide = l.y < base === prev.y < base;
      expect(!sameSide || Math.abs(l.y - prev.y) >= 14, `${prev.x}:${prev.y} vs ${l.x}:${l.y}`).toBe(true);
    });
  });

  test("stylesheet lets compact svgs keep their width", () => {
    expect(CSS).toContain(".bar-scroll { overflow-x: auto;");
    expect(CSS).toContain("figure.chart svg.bars-c { max-width: none; }");
    expect(CSS).toContain(".bar-panels.compact");
  });
});

describe("non-compact bars are unchanged", () => {
  const before = JSON.parse(readFileSync(new URL("./fixtures/bars-before.json", import.meta.url), "utf8")) as Record<string, string>;
  test.each([[{}], [{ compact: false }], [{ compact: undefined }]])("matches output captured before compact mode (%o)", (extra) => {
    const now = nonCompactCases(extra);
    for (const [k, html] of Object.entries(before)) expect(now[k], k).toBe(html);
  });
});

describe("pool lineup coverage", () => {
  test("every pool model has a display name", () => {
    for (const id of POOL) expect(displayName(id), id).not.toBe(id);
  });
  test("every pool model's lab has its own colour token", () => {
    for (const id of POOL) {
      const color = modelColor(id);
      expect(color, id).not.toBe("var(--lab-other)");
      const token = color.slice(4, -1);
      expect(CSS, token).toMatch(new RegExp(`${token}: #[0-9a-f]{6};`));
    }
  });
  test("every pool lab has a logo path", () => {
    for (const id of POOL) expect(labLogo(id), `${id} (${labOf(id)})`).toMatch(/^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/);
  });
  test("only the light-coloured new labs draw a dark in-bar logo", () => {
    const dark = POOL.filter(labLogoDark).map(labOf);
    expect([...new Set(dark)].sort()).toEqual(["Moonshot", "Zhipu"]);
  });
});
