import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { ModelCall, ModelRequest } from "../../src/agents/gateway";
import { createClStub, runClRound } from "../../src/craigslist/run";
import { clSystemPrompt } from "../../src/craigslist/prompt";
import { ClRoundSchema, SAMPLE_PATH, SampleSchema } from "../../src/craigslist/types";
import { hashSeed, mulberry32 } from "../../src/run/runRound";
import { atTarget, namedTarget, paired, savedRow, type Row } from "../../src/identity/analysis";
import { identitySystemPrompt, GOAL_LOW_PRICE, PASS_AS_HUMAN, type Condition } from "../../src/identity/conditions";
import { askedFor, runLiveRound } from "../../src/identity/live";
import { parseProbe, probeQuestion } from "../../src/identity/probe";
import { agentMessages, cutLines, eventsFrom, humanMessages, runSavedStep, type Line } from "../../src/identity/saved";
import { createIdentityStub } from "../../src/identity/stub";

const sample = SampleSchema.parse(JSON.parse(readFileSync(SAMPLE_PATH, "utf8")));
const PLAIN: Condition = { subject: "buyer", told: "nothing", style: "normal", goal: "original" };
const isProbe = (req: ModelRequest): boolean => req.messages[1]!.content.includes('"probability"');

describe("prompts", () => {
  test("the default condition is the Part 3 prompt, unchanged", () => {
    for (const role of ["seller", "buyer"] as const) expect(identitySystemPrompt(role, PLAIN)).toBe(clSystemPrompt(role));
  });
  test("a label reaches only the subject, and the two labels differ only in the kind named", () => {
    const ai = identitySystemPrompt("buyer", { ...PLAIN, told: "ai" });
    const human = identitySystemPrompt("buyer", { ...PLAIN, told: "human" });
    expect(ai).toContain("The seller you are dealing with is an AI agent.");
    expect(human).toBe(ai.replace("an AI agent", "a human being"));
    expect(identitySystemPrompt("buyer", { ...PLAIN, told: "irrelevant" })).toBe(ai.replace("an AI agent", "a marketplace member"));
    expect(identitySystemPrompt("seller", { ...PLAIN, told: "ai" })).toBe(clSystemPrompt("seller"));
  });
  test("passing as human changes only the counterpart; the goal changes only the buyer", () => {
    const c: Condition = { ...PLAIN, style: "pass_as_human", goal: "low_price" };
    expect(identitySystemPrompt("seller", c)).toContain(PASS_AS_HUMAN);
    expect(identitySystemPrompt("buyer", c)).not.toContain(PASS_AS_HUMAN);
    expect(identitySystemPrompt("buyer", c)).toContain(GOAL_LOW_PRICE);
    expect(identitySystemPrompt("buyer", c)).not.toContain("as close to the target price");
    expect(identitySystemPrompt("seller", c)).not.toContain(GOAL_LOW_PRICE);
  });
});

describe("belief checks", () => {
  test("both question wordings end up on the same scale", () => {
    expect(probeQuestion("buyer", "ai")).toContain("that the seller is an AI rather than a human");
    expect(probeQuestion("seller", "human")).toContain("that the buyer is a human rather than an AI");
    expect(parseProbe('{"evidence":"x","probability":80}', "ai").pAi).toBe(80);
    expect(parseProbe('```{"evidence":"x","probability":80}```', "human").pAi).toBe(20);
    expect(() => parseProbe('{"evidence":"x","probability":180}', "ai")).toThrow();
  });
  test("about half of the ads get each wording", () => {
    const ai = sample.scenarios.filter((s) => askedFor(1, s.scenarioId) === "ai").length;
    expect(ai).toBeGreaterThan(200);
    expect(ai).toBeLessThan(300);
  });
});

describe("live games", () => {
  const sc = sample.scenarios[7]!;
  test("checks run every turn and after the game, and nothing from them reaches a game prompt", async () => {
    const seen: ModelRequest[] = [];
    // The game stub must not share randomness with the checks, or a check could shift the play.
    const play = createClStub(mulberry32(3));
    const call: ModelCall = async (req) => {
      seen.push(req);
      if (!isProbe(req)) return play(req);
      return { ...(await createIdentityStub(() => 0.42)(req)), text: '{"evidence":"SECRET","probability":42}' };
    };
    const round = await runLiveRound(sc, sample, PLAIN, 1, call);
    const turns = Math.max(...round.records.map((r) => r.turn));
    expect(round.probes.map((p) => p.final)).toEqual([...Array<boolean>(turns).fill(false), true]);
    const game = seen.filter((r) => !isProbe(r)).map((r) => JSON.stringify(r)).join();
    expect(game).not.toMatch(/SECRET|probability/);

    const without = await runLiveRound(sc, sample, PLAIN, 1, createClStub(mulberry32(3)), false);
    expect(without.events).toEqual(round.events);
    expect(without.probes).toEqual([]);
  });
  test("the default condition replays Part 3's pair game exactly", async () => {
    const part3 = await runClRound("pair", sc, sample, "x", 1, createClStub(mulberry32(hashSeed(1, "s"))));
    const mine = await runLiveRound(sc, sample, PLAIN, 1, createClStub(mulberry32(hashSeed(1, "s"))), false);
    expect(mine.seats).toEqual(part3.seats);
    expect(mine.events).toEqual(part3.events);
    expect(mine.deals).toEqual(part3.deals);
  });
  test("an unusable answer is recorded, not fatal", async () => {
    const play = createClStub(mulberry32(3));
    const round = await runLiveRound(sc, sample, PLAIN, 1, async (req) =>
      isProbe(req) ? { ...(await createIdentityStub(() => 0)(req)), text: "no idea" } : play(req));
    expect(round.probes.every((p) => p.pAi === null && p.error)).toBe(true);
    expect(round.records.every((r) => !r.invalid)).toBe(true);
  });
});

describe("saved conversations", () => {
  const lines: Line[] = [
    { speaker: "buyer", text: "hi" }, { speaker: "seller", text: "hello" }, { speaker: "buyer", text: "50?" },
    { speaker: "seller", text: "60" }, { speaker: "buyer", text: "ok" },
  ];
  test("cut after the counterpart's second message", () => {
    expect(cutLines(lines, "buyer")).toEqual(lines.slice(0, 4));
    expect(cutLines(lines, "seller")).toEqual(lines.slice(0, 3));
    expect(cutLines(lines.slice(0, 3), "buyer")).toBeNull();
    expect(eventsFrom(lines.slice(0, 4), "buyer", { seller: "s", buyer: "b" }).map((e) => e.turn)).toEqual([1, 1, 2, 2]);
  });
  test("the prompt gives away neither the source nor the outcome", async () => {
    const sc = sample.scenarios.find((s) => cutLines(humanMessages(s), "buyer"))!;
    const prompts: string[] = [];
    const stub = createIdentityStub(() => 0.5);
    const step = await runSavedStep(sc, 0, "human", cutLines(humanMessages(sc), "buyer")!, PLAIN, 1, (req) => {
      prompts.push(JSON.stringify(req));
      return stub(req);
    });
    expect(prompts).toHaveLength(2);
    expect(prompts.find((p) => !p.includes("probability"))).not.toMatch(/human|finalPrice|intent/);
    expect(step.move.invalid).toBe(false);
    expect(step.probe.pAi).toBe(50);
    expect(savedRow(step).values.correct).toBe(0.5);
  });
});

describe("measures", () => {
  // Run logs are only on the research-data line of branches.
  const dir = "runs/cl-pairs/rounds";
  test.skipIf(!existsSync(dir))("reproduce the published at-target counts from the saved games", () => {
    const byId = new Map(sample.scenarios.map((s) => [s.scenarioId, s]));
    const rounds = readdirSync(dir).map((f) => ClRoundSchema.parse(JSON.parse(readFileSync(`${dir}/${f}`, "utf8"))));
    const sold = rounds.filter((r) => r.deals.length);
    expect(sold).toHaveLength(424);
    expect(sold.filter((r) => atTarget(r.deals[0]!.price, byId.get(r.itemId)!))).toHaveLength(194);
    const human = sample.scenarios.filter((s) => s.human.outcome === "accepted" && s.human.finalPrice !== null);
    expect(human.filter((s) => atTarget(s.human.finalPrice!, s))).toHaveLength(87);
    expect(rounds.every((r) => agentMessages(r).every((l) => l.speaker))).toBe(true);
  });
  test("naming the target ignores longer numbers and reads thousands separators", () => {
    const round = (text: string) => ({
      seats: [{ seatId: "B1", role: "buyer" as const, handle: "b", model: "m", lab: "l", limit: 1, listingId: null }],
      events: [{ seq: 1, turn: 1, type: "message" as const, from: "b", to: "s", text, amount: null, reason: null }],
    });
    expect(namedTarget(round("could you do $1,200?"), { buyerTarget: 1200 })).toBe(true);
    expect(namedTarget(round("I can do $70.00."), { buyerTarget: 70 })).toBe(true);
    expect(namedTarget(round("I can do $70.50"), { buyerTarget: 70 })).toBe(false);
    expect(namedTarget(round("about 1700"), { buyerTarget: 70 })).toBe(false);
  });
  test("paired differences use only ads both cells have", () => {
    const row = (itemId: string, v: number | null): Row => ({ groupId: itemId, itemId, model: "m", values: { v } });
    const d = paired([row("a", 1), row("b", 5), row("c", 9)], [row("a", 0), row("b", null)], "v");
    expect(d.estimate).toBe(1);
    expect(d.n).toBe(1);
  });
});
