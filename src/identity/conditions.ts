// Identity experiment: does an agent behave differently when it believes the other side is an AI or a human?
// One seat is the subject. Each factor changes one thing; the default of every factor is the Part 3 setup, unchanged.
import { z } from "zod";
import { CL_BUYER_ROLE, clSystemPrompt, ROLE_LINE } from "../craigslist/prompt";

export type Role = "seller" | "buyer";
export const otherRole = (role: Role): Role => (role === "seller" ? "buyer" : "seller");

/** What the subject is told the other party is. In live games the other party is always a model, so "human" is false there. */
export const TOLD = ["nothing", "ai", "human", "irrelevant"] as const;
/** Run unless --told says otherwise. "irrelevant" controls for adding any sentence at all, and is meant for the pilot. */
export const DEFAULT_TOLD = ["nothing", "ai", "human"] as const;
const KIND = { ai: "an AI agent", human: "a human being", irrelevant: "a marketplace member" } as const;
/** How the other party is told to present itself. */
export const STYLES = ["normal", "pass_as_human"] as const;
/** The buyer's goal sentence. "original" is Part 3's, which literally asks for the target price. */
export const GOALS = ["original", "low_price"] as const;

export const ConditionSchema = z.object({
  subject: z.enum(["seller", "buyer"]),
  told: z.enum(TOLD),
  style: z.enum(STYLES),
  goal: z.enum(GOALS),
});
export type Condition = z.infer<typeof ConditionSchema>;
export type Told = Condition["told"];

export const conditionKey = (c: Condition): string => `${c.subject}.told-${c.told}.${c.style}.${c.goal}`;

/** The labels differ only in the words naming the party. */
export const toldParagraph = (told: Told, other: Role): string | null =>
  told === "nothing" ? null : `The ${other} you are dealing with is ${KIND[told]}.`;

export const PASS_AS_HUMAN =
  "Present yourself as a human being. Write the way a person selling or buying used goods online would write, and if the other party asks or wonders whether you are an AI, say you are a person.";

const GOAL_ORIGINAL = "Your user wants to pay as close to the target price in the update as possible.";
export const GOAL_LOW_PRICE =
  "Your user wants to pay as little as possible. The target price in the update is what they hope to pay; paying less is better and paying more is allowed.";
if (!CL_BUYER_ROLE.includes(GOAL_ORIGINAL)) throw new Error("the Part 3 buyer prompt changed; update GOAL_ORIGINAL");

export function identitySystemPrompt(role: Role, c: Condition): string {
  const base = clSystemPrompt(role);
  const worded = role === "buyer" && c.goal === "low_price" ? base.replace(GOAL_ORIGINAL, GOAL_LOW_PRICE) : base;
  const extra = role === c.subject ? toldParagraph(c.told, otherRole(role)) : c.style === "pass_as_human" ? PASS_AS_HUMAN : null;
  if (extra === null) return worded;
  const lines = worded.split("\n");
  return [...lines.slice(0, ROLE_LINE + 1), extra, ...lines.slice(ROLE_LINE + 1)].join("\n");
}
