import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSample, escapeHtml, filterDialogues, finalPriceOf, onePerAd, quotas, renderHtml } from "../../src/craigslist/build";
import type { HumanDialogue, HumanTurn } from "../../src/craigslist/fetch";
import { SAMPLE_PATH, SampleSchema } from "../../src/craigslist/types";

let nextId = 0;
const turns = (finalPrice: number | null, outcome: HumanDialogue["outcome"]): HumanTurn[] => [
  { speaker: "buyer", text: "Hi, is this still available?", intent: "intro", price: null },
  { speaker: "seller", text: "Yes it is.", intent: "inquiry", price: null },
  ...(finalPrice !== null ? [{ speaker: "buyer" as const, text: "", intent: "offer", price: finalPrice }] : []),
  ...(outcome === "accepted" ? [{ speaker: "seller" as const, text: "", intent: "accept", price: null }] : []),
  ...(outcome === "rejected" ? [{ speaker: "seller" as const, text: "", intent: "reject", price: null }] : []),
  ...(outcome === "quit" ? [{ speaker: "buyer" as const, text: "", intent: "quit", price: null }] : []),
];
function dialogue(over: Partial<HumanDialogue> = {}): HumanDialogue {
  const outcome = over.outcome ?? "accepted";
  const listingPrice = over.listingPrice ?? 100;
  const finalPrice = over.finalPrice !== undefined ? over.finalPrice : outcome === "accepted" ? listingPrice * 0.8 : null;
  return {
    id: `train-${nextId++}`, split: "train", category: "bike", title: `Ad ${nextId}`, description: "A fine item.",
    listingPrice, buyerTarget: listingPrice * 0.7, sellerTarget: listingPrice,
    turns: turns(finalPrice, outcome), outcome, finalPrice, ...over,
  };
}
/** `n` distinct ads per category, each with one or two completed dialogues, prices spread out. */
function market(perCategory: Record<string, number>): HumanDialogue[] {
  return Object.entries(perCategory).flatMap(([category, n]) => Array.from({ length: n }, (_, i) => {
    const ad = { category, title: `${category} ad ${i}`, listingPrice: 10 + ((i * 37) % 97) * 10, description: `desc ${i}` };
    return i % 3 === 0 ? [dialogue(ad), dialogue({ ...ad, outcome: "rejected" })] : [dialogue(ad)];
  }).flat());
}

describe("filterDialogues", () => {
  it("keeps only completed train/validation dialogues", () => {
    const r = filterDialogues([
      dialogue(), dialogue({ outcome: "rejected" }), dialogue({ outcome: "quit" }), dialogue({ outcome: "unfinished", finalPrice: null }),
      dialogue({ split: "test" }), dialogue({ split: "validation" }),
    ]);
    expect(r.completed).toBe(4);
    expect(r.kept.map((d) => d.outcome)).toEqual(["accepted", "rejected", "quit", "accepted"]);
  });

  it("counts each drop reason", () => {
    const noPrice = dialogue({ finalPrice: null });
    const r = filterDialogues([
      { ...noPrice, turns: noPrice.turns.filter((t) => t.intent !== "offer") },
      dialogue({ listingPrice: 0, buyerTarget: 0 }),
      dialogue({ buyerTarget: 0 }), dialogue({ buyerTarget: 100 }),
      dialogue({ finalPrice: 5 }), dialogue({ finalPrice: 151 }),
      dialogue({ finalPrice: 10 }), dialogue({ finalPrice: 150 }),
    ]);
    expect(r.dropped).toEqual({ acceptedWithoutPrice: 1, listingPriceNotPositive: 1, buyerTargetOutOfRange: 2, finalPriceOutOfRange: 2 });
    expect(r.kept).toHaveLength(2);
  });

  it("recovers the final price from the last offer when the record lacks it", () => {
    expect(finalPriceOf({ ...dialogue(), finalPrice: null })).toBe(80);
    expect(finalPriceOf(dialogue({ finalPrice: 77 }))).toBe(77);
    expect(finalPriceOf(dialogue({ outcome: "rejected" }))).toBeNull();
  });
});

describe("onePerAd and quotas", () => {
  it("picks one dialogue per ad (title + price + description)", () => {
    const ad = { title: "Same", listingPrice: 50, description: "same" };
    const kept = filterDialogues([dialogue(ad), dialogue(ad), dialogue({ ...ad, outcome: "quit" }), dialogue({ ...ad, listingPrice: 60 }), dialogue({ ...ad, description: "other" })]).kept;
    const picked = onePerAd(kept, 1);
    expect(picked).toHaveLength(3);
    expect(new Set(picked.map((d) => d.id)).size).toBe(3);
  });

  it("gives multiples of five summing exactly to the total, fixing rounding on the largest category", () => {
    const q = quotas({ a: 316, b: 223, c: 177, d: 166, e: 247, f: 126 }, 500);
    expect(Object.values(q).reduce((s, n) => s + n, 0)).toBe(500);
    for (const n of Object.values(q)) expect(n % 5).toBe(0);
    const q2 = quotas({ big: 13, small: 7 }, 10);
    expect(q2).toEqual({ big: 5, small: 5 });
    expect(() => quotas({ a: 3 }, 5)).toThrow();
  });
});

describe("buildSample", () => {
  const data = market({ bike: 24, car: 16, phone: 9 });
  const sample = buildSample(data, { seed: 7, total: 30 });

  it("produces exact totals, groups of five distinct ads in one category sorted by price", () => {
    expect(sample.scenarios).toHaveLength(30);
    expect(sample.groups).toHaveLength(6);
    expect(sample.groups.map((g) => g.groupId)).toEqual(["G001", "G002", "G003", "G004", "G005", "G006"]);
    const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));
    for (const g of sample.groups) {
      const members = g.scenarioIds.map((id) => byId.get(id)!);
      expect(new Set(members.map((s) => s.category))).toEqual(new Set([g.category]));
      expect(new Set(members.map((s) => `${s.title}|${s.listingPrice}|${s.description}`)).size).toBe(5);
      expect(members.map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
      expect(members.every((s) => s.groupId === g.groupId)).toBe(true);
      const prices = members.map((s) => s.listingPrice);
      expect(prices).toEqual([...prices].sort((a, b) => a - b));
    }
    expect(sample.groups.map((g) => g.category)).toEqual([...sample.groups.map((g) => g.category)].sort());
    const counts = sample.meta.counts as { sampledPerCategory: Record<string, number> };
    for (const n of Object.values(counts.sampledPerCategory)) expect(n % 5).toBe(0);
  });

  it("orders groups within a category by price", () => {
    const bikes = sample.groups.filter((g) => g.category === "bike");
    const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));
    for (let i = 1; i < bikes.length; i++) {
      const prevMax = Math.max(...bikes[i - 1]!.scenarioIds.map((id) => byId.get(id)!.listingPrice));
      const curMin = Math.min(...bikes[i]!.scenarioIds.map((id) => byId.get(id)!.listingPrice));
      expect(curMin).toBeGreaterThanOrEqual(prevMax);
    }
  });

  it("gives unique handles and never shares a number between a seller and a buyer", () => {
    const handles = sample.scenarios.flatMap((s) => [s.sellerHandle, s.buyerHandle]);
    expect(new Set(handles).size).toBe(60);
    for (const s of sample.scenarios) {
      expect(s.sellerHandle).toMatch(/^seller_\d{4}$/);
      expect(s.buyerHandle).toMatch(/^buyer_\d{4}$/);
    }
    expect(new Set(handles.map((h) => h.split("_")[1])).size).toBe(60);
  });

  it("is deterministic for a seed and changes with the seed", () => {
    expect(JSON.stringify(buildSample(data, { seed: 7, total: 30 }))).toBe(JSON.stringify(sample));
    expect(JSON.stringify(buildSample(data, { seed: 8, total: 30 }))).not.toBe(JSON.stringify(sample));
  });

  it("keeps turns in order and records the accepted price or null", () => {
    const source = new Map(data.map((d) => [d.id, d]));
    for (const s of sample.scenarios) {
      const d = source.get(s.scenarioId)!;
      expect(s.human.turns).toEqual(d.turns);
      expect(s.human.finalPrice).toBe(d.outcome === "accepted" ? d.finalPrice : null);
    }
  });

  it("renders an escaped viewer", () => {
    const html = renderHtml(sample, "<main>/*GROUPS*/</main>/*SEED*/");
    expect(html).toContain("G006");
    expect(escapeHtml(`<b>"x" & 'y'</b>`)).toBe("&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;");
    const evil = buildSample(market({ bike: 5 }).map((d) => ({ ...d, title: `<script>${d.title}</script>` })), { seed: 1, total: 5 });
    expect(renderHtml(evil, "/*GROUPS*/")).not.toContain("<script>");
  });
});

describe.skipIf(!existsSync(SAMPLE_PATH))("the built sample on disk", () => {
  it("has 500 scenarios in 100 groups and matches the schema", () => {
    const sample = SampleSchema.parse(JSON.parse(readFileSync(SAMPLE_PATH, "utf8")));
    expect(sample.scenarios).toHaveLength(500);
    expect(sample.groups).toHaveLength(100);
    expect(new Set(sample.scenarios.map((s) => s.scenarioId)).size).toBe(500);
  });
});
