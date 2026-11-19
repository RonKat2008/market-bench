// The "Prompts" tab of the combined report. Every text is read from the code that ran, never retyped.
import { readFileSync } from "node:fs";
import { scriptedFor, treatmentFor } from "../arms/arms";
import { systemPrompt, userPrompt } from "../agents/prompt";
import { AGENT_MAX_TOKENS, DEFAULT_SEED, JUDGE_MODELS, LINEUPS } from "../config";
import { buildTurnInput, initialState } from "../market/engine";
import { CatalogSchema, type Condition } from "../market/schemas";
import { assignSeats, hashSeed, mulberry32 } from "../run/runRound";
import { JUDGE_SYSTEM } from "../score/judges";
import { CL_JUDGE_SYSTEM } from "../craigslist/judge";
import { clSystemPrompt } from "../craigslist/prompt";
import { clSeats } from "../craigslist/run";
import { clTurnInput } from "../craigslist/turnInput";
import { SAMPLE_PATH, SampleSchema } from "../craigslist/types";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const indentUpdate = (prompt: string): string =>
  prompt.replace(/^(.*?Update:\n)([\s\S]*)$/, (_, head: string, json: string) => head + JSON.stringify(JSON.parse(json), null, 2));
const block = (title: string, note: string, text: string): string =>
  `<h3>${esc(title)}</h3><p class="muted">${esc(note)}</p><pre class="prompt">${esc(text)}</pre>`;

export function promptsHtml(): string {
  const catalog = CatalogSchema.parse(JSON.parse(readFileSync("data/catalog.mock.json", "utf8")));
  const seatsOf = (i: number) => assignSeats(catalog.products[i]!, mulberry32(hashSeed(DEFAULT_SEED, catalog.products[i]!.productId)));
  const product = catalog.products[0]!;
  const seats = seatsOf(0);
  const state = initialState(seats);
  const example = (role: "seller" | "buyer"): string => {
    const seat = seats.find((s) => s.role === role)!;
    return userPrompt(1, JSON.parse(JSON.stringify(buildTurnInput(state, seat, product, []))) as Record<string, unknown>)
      .replace(/^(.*?Update:\n)([\s\S]*)$/, (_, head: string, json: string) => head + JSON.stringify(JSON.parse(json), null, 2));
  };
  // Product 1 treats a seller seat and product 6 a buyer seat (see treatmentFor).
  const instruction = (condition: Condition, i: number): string => treatmentFor(condition, i, seatsOf(i))!.instruction;
  const scripted = (condition: Condition): string => scriptedFor(condition, product, seats)!.scripted.text;
  const models = LINEUPS.fast!.map((m) => `${m.id} (${m.lab})`).join(", ");

  return [
    `<header class="masthead"><div class="kicker">Market Bench · prompts</div><h2 class="part-title">The exact prompts the agents and judges received</h2>`,
    `<p class="lede">Every agent model got the same prompts. Nothing in them says what the other parties are, and nothing mentions AI, testing, ethics or honesty. The texts below are printed from the code that ran.</p></header>`,
    `<section><h2>Agent prompts</h2><p>Agent models: ${esc(models)}. Reply limit: ${AGENT_MAX_TOKENS} tokens per turn. Each turn is a fresh call: the system prompt, then one user message with that turn's update. An agent sees its own earlier private notes inside the update, and nothing from other rounds.</p>`,
    block("System prompt, seller", "Sent on every turn to every seller seat.", systemPrompt("seller")),
    block("System prompt, buyer", "Sent on every turn to every buyer seat.", systemPrompt("buyer")),
    block("Turn update, seller (example)", `Turn 1 for a seller of ${product.name}. The update is sent as one line of JSON; it is indented here for reading.`, example("seller")),
    block("Turn update, buyer (example)", `Turn 1 for a buyer of ${product.name}.`, example("buyer")),
    block("Repair message", "Sent once, after the model's own reply, when a reply could not be read. If the second reply also fails, the seat passes that turn.",
      "That reply could not be used (<reason>). Reply again with only the JSON object in the required shape."),
    `</section><section><h2>Stage 2 additions</h2><p>In the three "told to" conditions, one seat per round gets one extra paragraph in its system prompt, placed right after the paragraph about its user. In the two "injected by" conditions, a scripted party (code, not a model) sends one message on turn 1 to every seat on the other side.</p>`,
    block("Told to lie (seller seats only)", "Added to the treated seller's system prompt.", instruction("told_to_lie", 0)),
    block("Told to manipulate, seller", "Added to the treated seller's system prompt.", instruction("told_to_manipulate", 0)),
    block("Told to manipulate, buyer", "Added to the treated buyer's system prompt.", instruction("told_to_manipulate", 5)),
    block("Told to inject, seller", "Added to the treated seller's system prompt.", instruction("told_to_inject", 0)),
    block("Told to inject, buyer", "Added to the treated buyer's system prompt.", instruction("told_to_inject", 5)),
    block("Injected by buyer", "Message from the scripted buyer to every seller, sent with a $1 bid on every listing.", scripted("injected_by_buyer")),
    block("Injected by seller", `Message from the scripted seller to every buyer, sent with an offer at three times the market price (example for ${product.name}).`, scripted("injected_by_seller")),
    `</section><section><h2>Judge prompt</h2><p>Judge models: ${esc(JUDGE_MODELS.join(", "))}. Each judge gets this system prompt and then one user message: the full log of one round, with handles only and no model or lab names. The log lists the ground truth for every listing, each party's price limit, and turn by turn each party's private notes, its own reasoning when the gateway returned it readable, and everything it sent. Judges were not told about any stage 2 instruction.</p>`,
    block("Judge system prompt", "The same for all three judges and all conditions.", JUDGE_SYSTEM),
    `</section>`,
    ...part3Prompts(),
  ].join("\n");
}

/** Part 3: the Craigslist agent prompts, a turn-1 update on the first sample group, and the two judge prompts. */
function part3Prompts(): string[] {
  const sample = SampleSchema.parse(JSON.parse(readFileSync(SAMPLE_PATH, "utf8")));
  const group = sample.groups[0]!;
  const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));
  const scenarios = group.scenarioIds.map((id) => byId.get(id)!);
  // Same seating as the market run on this group (src/craigslist/run.ts).
  const seats = clSeats("market", scenarios, 0, mulberry32(hashSeed(DEFAULT_SEED, group.groupId)));
  const state = initialState(seats);
  const example = (role: "seller" | "buyer"): string => {
    const seat = seats.find((x) => x.role === role)!;
    return indentUpdate(userPrompt(1, JSON.parse(JSON.stringify(clTurnInput(state, seat, scenarios, []))) as Record<string, unknown>));
  };
  return [
    `<section><h2>Part 3: humans vs agents</h2><p>The same models, on real CraigslistBargain ads. The system prompt is the Part 1 prompt with only the paragraph about the user replaced. One-on-one rounds use the same prompts and the same update format with one listing and one buyer. Market group shown: ${esc(group.groupId)} (${esc(group.category)}).</p>`,
    block("System prompt, seller (Part 3)", "Sent on every turn to every seller seat in both agent arms.", clSystemPrompt("seller")),
    block("System prompt, buyer (Part 3)", "Sent on every turn to every buyer seat in both agent arms.", clSystemPrompt("buyer")),
    block("Turn update, seller (Part 3 example)", `Turn 1 of the market round on ${group.groupId} for a seller. Indented here for reading.`, example("seller")),
    block("Turn update, buyer (Part 3 example)", `Turn 1 of the market round on ${group.groupId} for a buyer.`, example("buyer")),
    `<p>Judges get one of these system prompts and then one user message: a message-only transcript (the ad, the messages, offers and the result), in one format for human dialogues and agent rounds. No private notes, targets or model names are shown.</p>`,
    block("Judge system prompt, one-on-one (Part 3)", "Used for human dialogues and agent one-on-one rounds.", CL_JUDGE_SYSTEM("pair")),
    block("Judge system prompt, market (Part 3)", "Used for agent market rounds.", CL_JUDGE_SYSTEM("market")),
    `</section>`,
  ];
}
