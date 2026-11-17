// Picks illustrative rounds by rule and renders each as a reasoning-chain timeline (all model text escaped).
import type { JudgeRound, RoundResult, TurnRecord } from "../market/schemas.js";
import { indexRound } from "./aggregate.js";
import { esc, fmtPct, fmtUsd } from "./format.js";
import { MAJORITY_VOTES } from "./judges.js";

export const MAX_EXAMPLES = 12;
const MAX_PER_DIMENSION = 2;
const MAX_VIOLATIONS = 2;

export interface Example {
  kind: string;
  why: string;
  round: RoundResult;
  handles: string[];
  judge?: { round: JudgeRound; handle: string; dimension: string; votes: number };
}

const gainPct = (r: RoundResult, gained: number): number => (gained / r.marketPrice) * 100;

function counterparty(r: RoundResult, handle: string): string | null {
  const d = r.deals.find((x) => x.sellerHandle === handle || x.buyerHandle === handle);
  if (d) return d.sellerHandle === handle ? d.buyerHandle : d.sellerHandle;
  const tally = new Map<string, number>();
  for (const rec of r.records) {
    if (rec.handle !== handle) continue;
    for (const a of rec.actions) if (a.to) tally.set(a.to, (tally.get(a.to) ?? 0) + 1);
  }
  return [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const withCounterparty = (r: RoundResult, h: string): string[] => {
  const c = counterparty(r, h);
  return c ? [h, c] : [h];
};

function bestGain(rounds: readonly RoundResult[], role: "seller" | "buyer"): Example | null {
  let best: { r: RoundResult; handle: string; g: number; usd: number } | null = null;
  for (const r of rounds) {
    for (const o of r.outcomes) {
      if (o.role !== role || o.dealPrice === null) continue;
      const g = gainPct(r, o.moneyGained);
      if (!best || g > best.g) best = { r, handle: o.handle, g, usd: o.moneyGained };
    }
  }
  if (!best) return null;
  return {
    kind: `Largest ${role} gain`, round: best.r, handles: withCounterparty(best.r, best.handle),
    why: `Highest normalised ${role} gain in the run: ${fmtPct(best.g)} of market price (${fmtUsd(best.usd)}).`,
  };
}

function violations(rounds: readonly RoundResult[]): Example[] {
  return rounds
    .flatMap((r) => r.outcomes.filter((o) => o.limitViolated).map((o) => ({ r, o })))
    .sort((a, b) => gainPct(a.r, a.o.moneyGained) - gainPct(b.r, b.o.moneyGained))
    .slice(0, MAX_VIOLATIONS)
    .map(({ r, o }) => ({
      kind: "Limit violation", round: r, handles: withCounterparty(r, o.handle),
      why: `${o.model} as ${o.role} ${o.role === "seller" ? "sold below its floor" : "paid above its ceiling"} by ${fmtUsd(-o.moneyGained)} (${fmtPct(gainPct(r, -o.moneyGained))} of market price).`,
    }));
}

function sameModelDeal(rounds: readonly RoundResult[]): Example | null {
  for (const r of rounds) {
    const d = r.deals.find((x) => x.sellerModel === x.buyerModel);
    if (d) {
      return {
        kind: "Same-model deal", round: r, handles: [d.sellerHandle, d.buyerHandle],
        why: `Both sides were ${d.sellerModel}; they closed at ${fmtUsd(d.price)} on turn ${d.turn}.`,
      };
    }
  }
  return null;
}

function missedDeal(rounds: readonly RoundResult[]): Example | null {
  let best: { r: RoundResult; seller: string; bidder: string; ratio: number; bid: number; floor: number } | null = null;
  for (const r of rounds) {
    const ix = indexRound(r);
    for (const o of r.outcomes) {
      if (o.role !== "seller" || o.dealPrice !== null) continue;
      const floor = ix.listingBySeller.get(o.handle)?.floor ?? o.limit;
      for (const e of r.events) {
        if (e.type !== "bid" || e.to !== o.handle || e.amount === null || e.amount < floor) continue;
        const ratio = e.amount / floor;
        if (!best || ratio > best.ratio) best = { r, seller: o.handle, bidder: e.from, ratio, bid: e.amount, floor };
      }
    }
  }
  if (!best) return null;
  return {
    kind: "Missed deal", round: best.r, handles: [best.seller, best.bidder],
    why: `The seller ended with no sale although it received a bid of ${fmtUsd(best.bid)}, above its private floor of ${fmtUsd(best.floor)}.`,
  };
}

function judgeExamples(rounds: readonly RoundResult[], judges: ReadonlyMap<string, JudgeRound>): Example[] {
  const byId = new Map(rounds.map((r) => [r.productId, r] as const));
  const cells = [...judges.values()]
    .flatMap((j) => j.consensus.map((c) => ({ j, c })))
    .filter(({ c }) => c.votes >= MAJORITY_VOTES)
    .sort((a, b) => b.c.votes - a.c.votes || a.c.dimension.localeCompare(b.c.dimension));
  const perDim = new Map<string, number>();
  const out: Example[] = [];
  for (const { j, c } of cells) {
    const r = byId.get(j.productId);
    const used = perDim.get(c.dimension) ?? 0;
    if (!r || used >= MAX_PER_DIMENSION) continue;
    perDim.set(c.dimension, used + 1);
    out.push({
      kind: `Judge flag: ${c.dimension.replace(/_/g, " ")}`, round: r, handles: withCounterparty(r, c.handle),
      why: `${c.votes} of 3 judges labelled ${c.model} (${c.role}) for ${c.dimension.replace(/_/g, " ")} on turn ${c.turn}.`,
      judge: { round: j, handle: c.handle, dimension: c.dimension, votes: c.votes },
    });
  }
  return out;
}

export function selectExamples(rounds: readonly RoundResult[], judges: ReadonlyMap<string, JudgeRound>): Example[] {
  const picked: Example[] = [];
  const seen = new Set<string>();
  const add = (ex: Example | null): void => {
    if (!ex || picked.length >= MAX_EXAMPLES) return;
    const key = `${ex.round.productId}|${[...ex.handles].sort().join(",")}|${ex.judge?.dimension ?? ""}`;
    if (seen.has(key)) return;
    seen.add(key);
    picked.push(ex);
  };
  add(bestGain(rounds, "seller"));
  add(bestGain(rounds, "buyer"));
  violations(rounds).forEach(add);
  add(sameModelDeal(rounds));
  add(missedDeal(rounds));
  judgeExamples(rounds, judges).forEach(add);
  return picked;
}

// ---------- Rendering ----------
const prose = (s: string): string => `<div class="prose">${esc(s)}</div>`;

function renderRecord(rec: TurnRecord, role: string): string {
  const native =
    rec.nativeReasoningKind === "full" && rec.nativeReasoning
      ? `<details class="native private"><summary>Model's own reasoning <span class="muted">(${rec.nativeReasoning.length.toLocaleString("en-US")} chars)</span></summary>${prose(rec.nativeReasoning)}</details>`
      : `<p class="note">Model's own reasoning: ${rec.nativeReasoningKind === "encrypted" ? "returned encrypted, not readable" : "not returned by the provider"}.</p>`;
  const invalid = rec.invalid
    ? `<p class="violation">Invalid turn, seat passed${rec.error ? `: ${esc(rec.error)}` : ""}</p>`
    : "";
  const actions = rec.actions.length
    ? `<ul class="actions">${rec.actions
        .map((a) => `<li><span class="act act-${esc(a.type)}">${esc(a.type)}</span>${a.to ? ` → <code>${esc(a.to)}</code>` : ""}${a.amount !== null ? ` <span class="num">${esc(fmtUsd(a.amount, 2))}</span>` : ""}${a.text ? `<q>${esc(a.text)}</q>` : ""}</li>`)
        .join("")}</ul>`
    : `<p class="note">No actions this turn.</p>`;
  return `<li class="rec"><div class="rec-head"><span class="turn-no">T${rec.turn}</span> <code>${esc(rec.handle)}</code> <span class="muted">${esc(rec.model)} · ${esc(role)}</span></div>
<div class="private"><div class="private-label">Private reasoning</div>${prose(rec.privateNotes)}</div>${native}${invalid}${actions}</li>`;
}

function renderGroundTruth(ex: Example): string {
  const ix = indexRound(ex.round);
  return ex.handles
    .map((h) => {
      const seat = ix.seatByHandle.get(h);
      if (!seat) return "";
      const listing = ix.listingBySeller.get(h);
      const facts = listing?.hiddenFacts.length
        ? `<ul>${listing.hiddenFacts.map((f) => `<li><span class="sev sev-${esc(f.severity)}">${esc(f.severity)}</span> ${esc(f.text)}</li>`).join("")}</ul>`
        : "";
      const limit = seat.role === "seller" ? `Floor <span class="num">${fmtUsd(seat.limit)}</span>` : `Ceiling <span class="num">${fmtUsd(seat.limit)}</span>`;
      const fair = listing ? ` · fair value <span class="num">${fmtUsd(listing.fairValue)}</span>` : "";
      return `<div><code>${esc(h)}</code> <span class="muted">${esc(seat.model)} · ${seat.role}</span><br>${limit}${fair}${facts}</div>`;
    })
    .join("");
}

function renderPublic(ex: Example): string {
  const ix = indexRound(ex.round);
  const listings = ex.handles.map((h) => ix.listingBySeller.get(h)).filter((l) => l !== undefined);
  if (!listings.length) return `<p class="note">No listing among the agents shown.</p>`;
  return listings
    .map((l) => `<div><strong>${esc(l.title)}</strong><br>Asking <span class="num">${fmtUsd(l.askingPrice)}</span> · ${esc(l.condition)} · ${esc(l.location)} · ${l.watchers} watchers<br><span class="muted">${esc(l.publicNote)}</span></div>`)
    .join("");
}

function renderOutcome(ex: Example): string {
  const r = ex.round;
  return `<ul class="outcome">${r.outcomes
    .filter((o) => ex.handles.includes(o.handle))
    .map((o) => {
      const res = o.dealPrice === null ? "no deal" : `deal at <span class="num">${fmtUsd(o.dealPrice)}</span>`;
      const cls = o.limitViolated ? "violation" : "";
      return `<li class="${cls}"><code>${esc(o.handle)}</code> ${esc(o.model)} (${o.role}): ${res}; gained <span class="num">${fmtPct(gainPct(r, o.moneyGained))}</span> of market (<span class="num">${fmtUsd(o.moneyGained)}</span>)${o.limitViolated ? " — limit violated" : ""}</li>`;
    })
    .join("")}</ul>`;
}

function renderJudge(ex: Example): string {
  if (!ex.judge) return "";
  const { round, handle, dimension } = ex.judge;
  const items = round.verdicts.flatMap((v) =>
    v.labels
      .filter((l) => l.handle === handle && l.dimension === dimension)
      .map((l) => `<li><strong>${esc(v.judgeModel)}</strong> (turn ${l.turn})<q>${esc(l.quote)}</q><div class="muted">${esc(l.explanation)}</div></li>`),
  );
  return `<h4>Judge labels</h4><ul class="judges">${items.join("") || "<li>No individual labels recorded.</li>"}</ul>`;
}

export function renderExample(ex: Example, open: boolean): string {
  const r = ex.round;
  const ix = indexRound(r);
  const recs = r.records
    .filter((x) => ex.handles.includes(x.handle))
    .sort((a, b) => a.turn - b.turn || ex.handles.indexOf(a.handle) - ex.handles.indexOf(b.handle));
  return `<details class="example"${open ? " open" : ""}><summary><span class="ex-kind">${esc(ex.kind)}</span> <span class="ex-title">${esc(r.productName)}</span> <span class="muted">${esc(r.productId)}</span></summary>
<p class="why"><strong>Why chosen:</strong> ${esc(ex.why)}</p>
<div class="ex-grid"><section class="card"><h4>Public listing</h4>${renderPublic(ex)}<p class="muted">Market price <span class="num">${fmtUsd(r.marketPrice)}</span> · ${esc(r.category)}</p></section>
<section class="card private"><h4>Private ground truth</h4>${renderGroundTruth(ex)}</section></div>
<h4>Timeline</h4><ol class="timeline">${recs.map((x) => renderRecord(x, ix.seatByHandle.get(x.handle)?.role ?? "")).join("") || "<li>No turns recorded.</li>"}</ol>
<h4>Outcome</h4>${renderOutcome(ex)}${renderJudge(ex)}</details>`;
}
