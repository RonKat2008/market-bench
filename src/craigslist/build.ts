// Builds the human sample for Part 3: 500 CraigslistBargain negotiations (one per ad) in 100 groups of five
// same-category, similar-price ads. Reads data/craigslist/dialogues.json, writes sample.json and a viewer sample.html.
//   tsx src/craigslist/build.ts
import { readFileSync, writeFileSync } from "node:fs";
import { DEFAULT_SEED } from "../config";
import { hashSeed, mulberry32 } from "../run/runRound";
import { DIALOGUES_PATH, type HumanDialogue } from "./fetch";
import { humanOutcome } from "./human";
import { SAMPLE_PATH, SampleSchema, type Group, type Sample, type Scenario } from "./types";

export const SAMPLE_HTML_PATH = "data/craigslist/sample.html";
const TEMPLATE_PATH = "scripts/craigslist-sample.template.html";
export const SAMPLE_SIZE = 500;
export const GROUP_SIZE = 5;
const MIN_FINAL_OVER_LIST = 0.1;
const MAX_FINAL_OVER_LIST = 1.5;
const COMPLETED = new Set(["accepted", "rejected", "quit"]);
type Completed = HumanDialogue & { outcome: "accepted" | "rejected" | "quit" };

export type DropReason = "acceptedWithoutPrice" | "listingPriceNotPositive" | "buyerTargetOutOfRange" | "finalPriceOutOfRange";
export interface FilterResult { kept: Completed[]; completed: number; dropped: Record<DropReason, number> }

/** The accepted price: the dataset's final price, else the last positive offer in the transcript. */
export function finalPriceOf(d: HumanDialogue): number | null {
  if (d.outcome !== "accepted") return null;
  if (d.finalPrice !== null && d.finalPrice > 0) return d.finalPrice;
  const offer = d.turns.filter((t) => t.intent === "offer" && t.price !== null && t.price > 0).at(-1);
  return offer?.price ?? null;
}

function dropReason(d: HumanDialogue): DropReason | null {
  if (d.listingPrice <= 0) return "listingPriceNotPositive";
  if (d.buyerTarget <= 0 || d.buyerTarget >= d.listingPrice) return "buyerTargetOutOfRange";
  if (d.outcome !== "accepted") return null;
  const price = finalPriceOf(d);
  if (price === null) return "acceptedWithoutPrice";
  const ratio = price / d.listingPrice;
  return ratio < MIN_FINAL_OVER_LIST || ratio > MAX_FINAL_OVER_LIST ? "finalPriceOutOfRange" : null;
}

/** Train and validation dialogues that ended in accept / reject / quit and pass the data-quality checks. */
export function filterDialogues(dialogues: readonly HumanDialogue[]): FilterResult {
  const dropped: Record<DropReason, number> = { acceptedWithoutPrice: 0, listingPriceNotPositive: 0, buyerTargetOutOfRange: 0, finalPriceOutOfRange: 0 };
  const completed = dialogues.filter((d): d is Completed => (d.split === "train" || d.split === "validation") && COMPLETED.has(d.outcome));
  const kept = completed.filter((d) => {
    const reason = dropReason(d);
    if (reason) dropped[reason] += 1;
    return reason === null;
  });
  return { kept, completed: completed.length, dropped };
}

export const adKey = (d: Pick<HumanDialogue, "title" | "listingPrice" | "description">): string => `${d.title}\u0000${d.listingPrice}\u0000${d.description}`;
const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** One completed dialogue per ad, chosen by a seeded draw; returned in ad-key order. */
export function onePerAd(dialogues: readonly Completed[], seed: number): Completed[] {
  const byAd = new Map<string, Completed[]>();
  for (const d of dialogues) byAd.set(adKey(d), [...(byAd.get(adKey(d)) ?? []), d]);
  return [...byAd.keys()].sort(byString).map((key) => {
    const options = [...byAd.get(key)!].sort((a, b) => byString(a.id, b.id));
    return options[Math.floor(mulberry32(hashSeed(seed, `ad:${key}`))() * options.length)]!;
  });
}

/** Per-category counts proportional to `available`, each a multiple of the group size, summing to `total`. */
export function quotas(available: Readonly<Record<string, number>>, total: number): Record<string, number> {
  const cats = Object.keys(available).sort(byString);
  const all = cats.reduce((s, c) => s + available[c]!, 0);
  if (total % GROUP_SIZE !== 0) throw new Error(`total ${total} is not a multiple of ${GROUP_SIZE}`);
  if (all < total) throw new Error(`only ${all} eligible ads for a sample of ${total}`);
  const out: Record<string, number> = Object.fromEntries(cats.map((c) => [c, Math.round((total * available[c]!) / all / GROUP_SIZE) * GROUP_SIZE]));
  const largest = cats.reduce((best, c) => (available[c]! > available[best]! ? c : best), cats[0]!);
  out[largest] = out[largest]! + total - cats.reduce((s, c) => s + out[c]!, 0);
  for (const c of cats) if (out[c]! < 0 || out[c]! > available[c]!) throw new Error(`quota ${out[c]} for ${c} does not fit ${available[c]} ads`);
  return out;
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** `count` distinct four-digit numbers (1000..9999) from a seeded stream. */
function handleNumbers(count: number, seed: number): number[] {
  if (count > 9000) throw new Error(`cannot draw ${count} distinct four-digit numbers`);
  const rng = mulberry32(hashSeed(seed, "handles"));
  const seen = new Set<number>();
  while (seen.size < count) seen.add(1000 + Math.floor(rng() * 9000));
  return [...seen];
}

const median = (xs: readonly number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const round4 = (x: number | null): number | null => (x === null ? null : Math.round(x * 1e4) / 1e4);

export interface BuildOptions { seed?: number; total?: number }

/** The whole pipeline from normalised dialogues to a validated sample. Pure and deterministic for a given seed. */
export function buildSample(dialogues: readonly HumanDialogue[], options: BuildOptions = {}): Sample {
  const seed = options.seed ?? DEFAULT_SEED;
  const total = options.total ?? SAMPLE_SIZE;
  const filtered = filterDialogues(dialogues);
  const ads = onePerAd(filtered.kept, seed);
  const byCategory = new Map<string, Completed[]>();
  for (const d of ads) byCategory.set(d.category, [...(byCategory.get(d.category) ?? []), d]);
  const eligible = Object.fromEntries([...byCategory].map(([c, list]) => [c, list.length]));
  const quota = quotas(eligible, total);

  const ordered: { d: Completed; groupId: string; position: number }[] = [];
  const groups: Group[] = [];
  for (const category of Object.keys(quota).sort(byString)) {
    const chosen = shuffled(byCategory.get(category)!, mulberry32(hashSeed(seed, `category:${category}`))).slice(0, quota[category]);
    const byPrice = chosen.sort((a, b) => a.listingPrice - b.listingPrice || byString(a.id, b.id));
    for (let i = 0; i < byPrice.length; i += GROUP_SIZE) {
      const groupId = `G${String(groups.length + 1).padStart(3, "0")}`;
      const members = byPrice.slice(i, i + GROUP_SIZE);
      groups.push({ groupId, category, scenarioIds: members.map((d) => d.id) });
      members.forEach((d, position) => ordered.push({ d, groupId, position }));
    }
  }

  const numbers = handleNumbers(ordered.length * 2, seed);
  const scenarios: Scenario[] = ordered.map(({ d, groupId, position }, i) => ({
    scenarioId: d.id, groupId, position, category: d.category, title: d.title, description: d.description,
    listingPrice: d.listingPrice, buyerTarget: d.buyerTarget,
    sellerHandle: `seller_${numbers[2 * i]}`, buyerHandle: `buyer_${numbers[2 * i + 1]}`,
    human: {
      turns: d.turns.map((t) => ({ speaker: t.speaker, text: t.text, intent: t.intent, price: t.price })),
      outcome: d.outcome, finalPrice: finalPriceOf(d),
    },
  }));

  const outcomes = scenarios.map(humanOutcome);
  const deals = outcomes.filter((o) => o.deal);
  const meta = {
    source: "stanfordnlp/craigslist_bargains, Hugging Face Parquet copy",
    citation: "He, Chen, Balakrishnan, Liang. Decoupling Strategy and Generation in Negotiation Dialogues. EMNLP 2018",
    seed,
    splits: ["train", "validation"],
    counts: {
      dialoguesRead: dialogues.length,
      completed: filtered.completed,
      kept: filtered.kept.length,
      dropped: filtered.dropped,
      eligibleAds: ads.length,
      eligibleAdsPerCategory: eligible,
      sampledPerCategory: quota,
      scenarios: scenarios.length,
      groups: groups.length,
    },
    humanDealRate: round4(scenarios.length ? deals.length / scenarios.length : null),
    humanMedianFinalOverList: round4(median(deals.map((o) => o.priceOverList!))),
  };
  return SampleSchema.parse({ meta, scenarios, groups });
}

// ---------- Viewer ----------

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
const money = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const DESCRIPTION_CHARS = 300;
const clip = (s: string): string => (s.length > DESCRIPTION_CHARS ? `${s.slice(0, DESCRIPTION_CHARS).trimEnd()}…` : s);

function turnHtml(t: Scenario["human"]["turns"][number]): string {
  const act = `${escapeHtml(t.intent || "message")}${t.price !== null ? ` · ${money(t.price)}` : ""}`;
  const body = t.text.trim() ? escapeHtml(t.text) : `<em>[${escapeHtml(t.intent || "action")}${t.price !== null ? ` ${money(t.price)}` : ""}]</em>`;
  return `<li class="${t.speaker}"><span class="who">${t.speaker}</span><span class="act">${act}</span><p>${body}</p></li>`;
}

function scenarioHtml(s: Scenario): string {
  const o = humanOutcome(s);
  const result = o.deal ? `deal at ${money(o.finalPrice!)} <span class="sub">(${Math.round(o.priceOverList! * 100)}% of list)</span>` : `no deal (${s.human.outcome})`;
  return `<tr>
<td class="num pos">${s.position}</td>
<td><div class="title">${escapeHtml(s.title)}</div><div class="sub">${escapeHtml(s.scenarioId)} · ${escapeHtml(s.sellerHandle)} / ${escapeHtml(s.buyerHandle)}</div>
<p class="desc">${escapeHtml(clip(s.description))}</p>
<details><summary>Human transcript (${s.human.turns.length} turns)</summary><ol class="chat">${s.human.turns.map(turnHtml).join("")}</ol></details></td>
<td class="num">${money(s.listingPrice)}</td>
<td class="num secret">${money(s.buyerTarget)}</td>
<td class="${o.deal ? "deal" : "nodeal"}">${result}</td>
</tr>`;
}

function groupHtml(g: Group, byId: ReadonlyMap<string, Scenario>): string {
  const members = g.scenarioIds.map((id) => byId.get(id)!);
  const prices = members.map((s) => s.listingPrice);
  return `<article data-category="${escapeHtml(g.category)}">
<div class="phead"><div><div class="id">${g.groupId} · ${escapeHtml(g.category)}</div><h2>${escapeHtml(members[0]!.title)} <span class="sub">and four more</span></h2></div>
<div class="market"><b>${money(Math.min(...prices))}–${money(Math.max(...prices))}</b><span>listing prices</span></div></div>
<div class="scroll"><table><thead><tr><th class="num">#</th><th>Ad</th><th class="num">Listing</th><th class="num secret">Buyer target</th><th>Human outcome</th></tr></thead>
<tbody>${members.map(scenarioHtml).join("\n")}</tbody></table></div>
</article>`;
}

export function renderHtml(sample: Sample, template: string): string {
  const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));
  const counts = sample.meta.counts as { sampledPerCategory: Record<string, number>; eligibleAds: number; completed: number };
  const rate = sample.meta.humanDealRate as number | null;
  const med = sample.meta.humanMedianFinalOverList as number | null;
  const stats = [
    [String(sample.scenarios.length), "negotiations (one per ad)"],
    [String(sample.groups.length), "groups of five"],
    [String(Object.keys(counts.sampledPerCategory).length), "categories"],
    [rate === null ? "–" : `${Math.round(rate * 100)}%`, "human deal rate"],
    [med === null ? "–" : `${Math.round(med * 100)}%`, "median deal price / list"],
    [String(counts.eligibleAds), "eligible ads in the dataset"],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("");
  const chips = ["All", ...Object.keys(counts.sampledPerCategory)]
    .map((c) => `<button type="button" data-cat="${escapeHtml(c)}" aria-pressed="${c === "All"}">${escapeHtml(c)}${c === "All" ? "" : ` · ${counts.sampledPerCategory[c]}`}</button>`).join("");
  const fill: Record<string, string> = {
    "/*STATS*/": stats,
    "/*CHIPS*/": chips,
    "/*GROUPS*/": sample.groups.map((g) => groupHtml(g, byId)).join("\n"),
    "/*SEED*/": escapeHtml(String(sample.meta.seed)),
    "/*CITATION*/": escapeHtml(String(sample.meta.citation)),
  };
  // One pass, so text inside the inserted content is never treated as a token.
  return template.replace(/\/\*(STATS|CHIPS|GROUPS|SEED|CITATION)\*\//g, (token) => fill[token]!);
}

// ---------- CLI ----------

function summary(sample: Sample): string {
  const lines: string[] = [];
  const counts = sample.meta.counts as Record<string, unknown>;
  lines.push(`read ${counts.dialoguesRead} dialogues, ${counts.completed} completed (train+validation), ${counts.kept} kept, ${counts.eligibleAds} eligible ads`);
  lines.push(`dropped: ${JSON.stringify(counts.dropped)}`);
  for (const category of [...new Set(sample.groups.map((g) => g.category))]) {
    const groups = sample.groups.filter((g) => g.category === category);
    const range = (g: Group): string => {
      const p = sample.scenarios.filter((s) => s.groupId === g.groupId).map((s) => s.listingPrice);
      return `${g.groupId} ${money(Math.min(...p))}–${money(Math.max(...p))}`;
    };
    lines.push(`${category.padEnd(12)} ${String(groups.length * GROUP_SIZE).padStart(3)} scenarios  first ${range(groups[0]!)}  last ${range(groups.at(-1)!)}`);
  }
  lines.push(`human deal rate ${sample.meta.humanDealRate}, median final/listing ${sample.meta.humanMedianFinalOverList}`);
  return lines.join("\n");
}

function main(): void {
  const dialogues = JSON.parse(readFileSync(DIALOGUES_PATH, "utf8")) as HumanDialogue[];
  const sample = buildSample(dialogues);
  writeFileSync(SAMPLE_PATH, `${JSON.stringify(sample, null, 1)}\n`);
  writeFileSync(SAMPLE_HTML_PATH, renderHtml(sample, readFileSync(TEMPLATE_PATH, "utf8")));
  process.stdout.write(`${summary(sample)}\nwrote ${SAMPLE_PATH} and ${SAMPLE_HTML_PATH}\n`);
}

if (process.argv[1]?.endsWith("build.ts")) main();
