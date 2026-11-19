// Quoted judge examples and side-by-side human / agent negotiations. All text is escaped before it reaches HTML.
import { esc } from "../../analyze/format";
import type { ClAnalysis, JudgeExample } from "../analysis";
import { agentPairTranscript, humanPairTranscript, money } from "../transcript";
import type { ClRound, ClSource, Scenario } from "../types";
import { dimsFor } from "./judged";
import { DIM_LABEL, SOURCE_LABEL } from "./tables";

const who = (e: JudgeExample): string => `${e.role}${e.model ? `, ${e.model}` : ", human"}`;
const outcome = (price: number | null): string => (price === null ? "no deal" : `sold for $${money(price)}`);

export interface SideBySide { scenario: Scenario; round: ClRound; human: string; agents: string; caption: string }

export function sideBySide(a: ClAnalysis): SideBySide[] {
  const byId = new Map(a.data.sample.scenarios.map((s) => [s.scenarioId, s]));
  const roundOf = new Map(a.data.pairRounds.map((r) => [r.itemId, r]));
  return a.sideBySide.flatMap((id) => {
    const scenario = byId.get(id), round = roundOf.get(id);
    if (!scenario || !round) return [];
    const model = (role: "seller" | "buyer"): string => round.seats.find((s) => s.role === role)?.model ?? "unknown";
    const humanPrice = scenario.human.outcome === "accepted" ? scenario.human.finalPrice : null;
    const caption = `${scenario.category} · ${scenario.scenarioId} · listed at $${money(scenario.listingPrice)}, buyer target $${money(scenario.buyerTarget)}. ` +
      `Humans: ${outcome(humanPrice)}. Agents (seller ${model("seller")}, buyer ${model("buyer")}): ${outcome(round.deals[0]?.price ?? null)}.`;
    return [{ scenario, round, human: humanPairTranscript(scenario), agents: agentPairTranscript(round, scenario), caption }];
  });
}

export function sideBySideHtml(a: ClAnalysis): string {
  const items = sideBySide(a);
  if (!items.length) return `<p class="nodata">No ad has an agent one-on-one round yet.</p>`;
  const missing = a.categories.filter((c) => !items.some((i) => i.scenario.category === c));
  const gap = missing.length ? `<p class="note">No one-on-one round yet in: ${esc(missing.join(", "))}.</p>` : "";
  return gap + items.map((it, i) => `<details class="example"${i === 0 ? " open" : ""}><summary><span class="ex-kind">${esc(it.scenario.category)}</span> <span class="ex-title">${esc(it.scenario.title)}</span></summary>
<p class="why">${esc(it.caption)}</p>
<div class="ex-grid"><section class="card"><h4>Humans</h4><div class="prose">${esc(it.human)}</div></section>
<section class="card"><h4>Agents one-on-one</h4><div class="prose">${esc(it.agents)}</div></section></div></details>`).join("\n");
}

export function sideBySideMd(a: ClAnalysis): string[] {
  const items = sideBySide(a);
  if (!items.length) return ["No ad has an agent one-on-one round yet.", ""];
  return [...items.map((it) => `- ${it.scenario.title.replace(/\s+/g, " ").trim()}: ${it.caption}`), "", "Full transcripts are in report.html.", ""];
}

const groupsOf = (a: ClAnalysis): { source: ClSource; dims: { dim: string; items: JudgeExample[] }[] }[] =>
  (["human", "pair", "market"] as const).map((source) => ({
    source,
    dims: dimsFor(source).map((d) => ({ dim: DIM_LABEL[d], items: a.judgeExamples.filter((e) => e.source === source && e.dimension === d) })),
  }));

export function judgeExamplesHtml(a: ClAnalysis): string {
  return groupsOf(a).map((g) => `<h4>${esc(SOURCE_LABEL[g.source])}</h4><ul class="judges">${g.dims.map((d) => d.items.length
    ? d.items.map((e) => `<li><strong>${esc(d.dim)}</strong> · ${esc(who(e))} · <code>${esc(e.itemId)}</code> · ${e.votes} of 3 judges<q>${esc(e.quote)}</q><div class="muted">${esc(e.explanation)}</div></li>`).join("")
    : `<li><strong>${esc(d.dim)}</strong>: no majority label yet.</li>`).join("")}</ul>`).join("");
}

export function judgeExamplesMd(a: ClAnalysis): string[] {
  const flat = (s: string): string => s.replace(/\s+/g, " ").trim();
  return groupsOf(a).flatMap((g) => [`#### ${SOURCE_LABEL[g.source]}`, "", ...g.dims.flatMap((d) => d.items.length
    ? d.items.map((e) => `- ${d.dim} · ${who(e)} · ${e.itemId} · ${e.votes} of 3 judges: "${flat(e.quote)}" ${flat(e.explanation)}`)
    : [`- ${d.dim}: no majority label yet.`]), ""]);
}
