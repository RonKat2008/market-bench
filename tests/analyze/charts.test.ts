import { describe, expect, test } from "vitest";
import { barChartCI, CHART_JS, displayName, dotChart, heatmap, lineChart, modelColor, scatterChart, type BarGroup } from "../../src/analyze/charts.js";
import { groupedBars, SOURCE_SERIES } from "../../src/craigslist/report/charts.js";

const MODELS = ["claude-haiku-5-5", "gpt-6-luna", "gemini-3-5-flash-lite", "llama-4-maverick", "qwen35-122b-a10b"];
const bar = (model: string, value: number | null) => ({ model, value, lo: value === null ? null : value - 1, hi: value === null ? null : value + 1, n: 10 });
const NAMES = ["Claude Haiku 5.5", "GPT-6 Luna", "Gemini 3.5 Flash Lite", "Llama 4 Maverick", "Qwen 3.5"];

/** Display names in the order their bars' tooltips appear in the markup. */
const barOrder = (html: string): string[] => [...html.matchAll(/class="hit"[^>]*data-tip="([^"·:]+?)(?: · [^"]*)?:/g)].map((m) => (m[1] ?? "").trim());

describe("display names", () => {
  test("maps the five lineup ids and falls back to the id", () => {
    expect(MODELS.map(displayName)).toEqual(NAMES);
    expect(displayName("some-new-model")).toBe("some-new-model");
  });

  test("colours follow the lab", () => {
    expect(modelColor("claude-haiku-5-5")).toBe("var(--lab-anthropic)");
    expect(modelColor("gpt-6-luna", MODELS)).toBe("var(--lab-openai)");
    expect(modelColor("unknown-model")).toBe("var(--lab-other)");
  });
});

describe("bar charts", () => {
  const values = [3, 9, 1, 7, 5];
  const group = (label: string): BarGroup => ({ label, bars: MODELS.map((m, i) => bar(m, values[i] ?? null)) });

  test("one group: bars sorted high to low", () => {
    const html = barChartCI("one", "One group", "% of seats", [group("Only")], MODELS);
    expect(barOrder(html)).toEqual(["GPT-6 Luna", "Llama 4 Maverick", "Qwen 3.5", "Claude Haiku 5.5", "Gemini 3.5 Flash Lite"]);
  });

  test("several groups: fixed model order in every panel", () => {
    const html = barChartCI("two", "Two groups", "% of seats", [group("A"), group("B")], MODELS);
    expect(barOrder(html)).toEqual([...NAMES, ...NAMES]);
    expect(html.match(/<svg /g)).toHaveLength(2);
    expect(html).toContain('aria-labelledby="two-t two-p0"');
  });

  test("value labels carry the unit; difference charts use signed points", () => {
    expect(barChartCI("u", "Units", "%", [group("A")], MODELS)).toContain(">9.0%</text>");
    expect(barChartCI("d", "Diffs", "pts", [{ label: "A", bars: [bar("gpt-6-luna", -2.5)] }], MODELS, { signed: true })).toContain(">−2.5 pts</text>");
  });

  test("null values show n/a and the reference line is labelled", () => {
    const html = groupedBars("g", "Grouped", "%", [{ label: "A", ref: { value: 81.1, label: "Humans" }, bars: [{ key: "pair", value: null, lo: null, hi: null, n: 0 }, { key: "market", value: 40, lo: 35, hi: 45, n: 9 }] }], SOURCE_SERIES);
    expect(html).toContain(">n/a</text>");
    expect(html).toContain(">Humans 81.1%</text>");
    expect(html).toContain("Humans (reference line)");
  });
});

describe("scatter chart", () => {
  test("one labelled dot per model and both reference labels", () => {
    const points = MODELS.map((m, i) => ({ model: m, x: 10 + i, y: 5 + i, tip: `${m} tip` }));
    const html = scatterChart("sc", "Scatter", "Sub", "X axis", "Y axis", points, { x: { value: 12, label: "All models: 12.0%" }, y: { value: 7, label: "Humans: 7.0% of list" } });
    expect(html.match(/<circle class="sdot"/g)).toHaveLength(5);
    for (const n of NAMES) expect(html).toContain(`>${n}</text>`);
    expect(html).toContain(">All models: 12.0%</text>");
    expect(html).toContain(">Humans: 7.0% of list</text>");
  });

  test("escapes data and skips points without values", () => {
    const html = scatterChart("sc2", "S", "", "x", "y", [{ model: "<b>", x: 1, y: 2, tip: "<script>" }, { model: "gpt-6-luna", x: null, y: 3, tip: "t" }]);
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<script>");
    expect(html.match(/<circle class="sdot"/g)).toHaveLength(1);
  });
});

describe("every chart has its data table and View more toggle", () => {
  const series = MODELS.map((m) => ({ model: m, points: [1, 2].map((turn) => ({ turn, value: 50 + turn, n: 4 })) }));
  const charts: Record<string, string> = {
    bar: barChartCI("b", "Bars", "%", [{ label: "A", bars: MODELS.map((m) => bar(m, 4)) }], MODELS),
    grouped: groupedBars("g", "Grouped", "%", [{ label: "A", bars: [{ key: "human", value: 1, lo: 0, hi: 2, n: 3 }] }], SOURCE_SERIES),
    line: lineChart("l", "Lines", "% of asking", series, MODELS),
    heat: heatmap("h", "Heat", "deals", MODELS, MODELS, MODELS.map(() => MODELS.map(() => ({ value: 1, n: 2, text: "1" })))),
    dot: dotChart("d", "Dots", "%", [{ label: "lie", dots: MODELS.map((m) => ({ model: m, value: 3, text: "3 of 100" })) }], MODELS),
    scatter: scatterChart("s", "Scatter", "", "x", "y", MODELS.map((m, i) => ({ model: m, x: i, y: i, tip: m }))),
  };
  for (const [name, html] of Object.entries(charts)) {
    test(name, () => {
      expect(html).toMatch(/<div class="chart-data"><div class="table-wrap"><table>/);
      expect(html).toContain('class="more-toggle"');
      expect(html).toMatch(/<label class="more-btn" for="\w+-more">/);
      expect(html).not.toMatch(/<title>|NaN|undefined/);
      expect(html).toContain("data-tip=");
    });
  }

  test("line, heatmap and dot charts use display names", () => {
    expect(charts.line).toContain(">Claude Haiku 5.5</text>");
    expect(charts.heat).toContain(">Qwen 3.5</text>");
    expect(charts.dot).toContain("Llama 4 Maverick");
  });
});

test("tooltip script sets text, never HTML", () => {
  expect(CHART_JS).toContain("textContent");
  expect(CHART_JS).not.toContain("innerHTML");
});
