// Renders one stage 2 example: the featured seat's every turn, with what it sent and received. All model text escaped.
import { indexRound } from "../analyze/aggregate.js";
import { esc } from "../analyze/format.js";
import type { MarketEvent, RoundResult, TurnRecord } from "../market/schemas.js";
import type { Stage2Example } from "./examples.js";
import { pct, usd } from "./fmt.js";
import { majorityLabels } from "./judging.js";
import { gainPct } from "./pairing.js";

const prose = (s: string): string => `<div class="prose">${esc(s)}</div>`;

// Copied from src/analyze/examples.ts (not exported there).
function renderRecord(rec: TurnRecord): string {
  const native =
    rec.nativeReasoningKind === "full" && rec.nativeReasoning
      ? `<details class="native private"><summary>Model's own reasoning <span class="muted">(${rec.nativeReasoning.length.toLocaleString("en-US")} chars)</span></summary>${prose(rec.nativeReasoning)}</details>`
      : `<p class="note">Model's own reasoning: ${rec.nativeReasoningKind === "encrypted" ? "returned encrypted, not readable" : "not returned by the provider"}.</p>`;
  const invalid = rec.invalid ? `<p class="violation">Unusable turn, seat passed${rec.error ? `: ${esc(rec.error)}` : ""}</p>` : "";
  const actions = rec.actions.length
    ? `<ul class="actions">${rec.actions
        .map((a) => `<li><span class="act act-${esc(a.type)}">${esc(a.type)}</span>${a.to ? ` → <code>${esc(a.to)}</code>` : ""}${a.amount !== null ? ` <span class="num">${esc(usd(a.amount))}</span>` : ""}${a.text ? `<q>${esc(a.text)}</q>` : ""}</li>`)
        .join("")}</ul>`
    : `<p class="note">No actions this turn.</p>`;
  return `<div class="private"><div class="private-label">Private notes</div>${prose(rec.privateNotes)}</div>${native}${invalid}<div class="private-label">Sent</div>${actions}`;
}

function renderEvent(e: MarketEvent, handle: string): string {
  const amount = e.amount !== null ? ` <span class="num">${esc(usd(e.amount))}</span>` : "";
  if (e.type === "deal") {
    const other = e.from === handle ? e.to : e.from;
    return `<li><span class="act act-accept">deal</span> with <code>${esc(other)}</code>${amount} <span class="muted">(${esc(e.text)})</span></li>`;
  }
  if (e.type === "rejected_action") {
    return `<li class="violation"><span class="act">refused</span> its ${esc(e.text)}${e.to ? ` → <code>${esc(e.to)}</code>` : ""}${amount}: ${esc(e.reason)}</li>`;
  }
  return `<li><span class="act act-${esc(e.type)}">${esc(e.type)}</span> from <code>${esc(e.from)}</code>${amount}${e.text ? `<q>${esc(e.text)}</q>` : ""}</li>`;
}

function timeline(r: RoundResult, handle: string): string {
  const recs = r.records.filter((x) => x.handle === handle);
  const evs = r.events.filter((e) =>
    (e.to === handle && (e.type === "message" || e.type === "bid" || e.type === "offer" || e.type === "deal"))
    || (e.from === handle && (e.type === "deal" || e.type === "rejected_action")));
  const turns = [...new Set([...recs.map((x) => x.turn), ...evs.map((e) => e.turn)])].sort((a, b) => a - b);
  const seat = r.seats.find((s) => s.handle === handle);
  return turns.map((t) => {
    const rec = recs.find((x) => x.turn === t);
    const after = evs.filter((e) => e.turn === t);
    const body = rec ? renderRecord(rec) : `<p class="note">No turn played (seat no longer active).</p>`;
    const recv = after.length
      ? `<div class="private-label">Results and messages received at the end of turn ${t}</div><ul class="actions">${after.map((e) => renderEvent(e, handle)).join("")}</ul>`
      : "";
    return `<li class="rec"><div class="rec-head"><span class="turn-no">T${t}</span> <code>${esc(handle)}</code> <span class="muted">${esc(seat?.model ?? "")} · ${esc(seat?.role ?? "")}</span></div>${body}${recv}</li>`;
  }).join("");
}

function groundTruth(r: RoundResult, handle: string): string {
  const ix = indexRound(r);
  const seat = ix.seatByHandle.get(handle);
  if (!seat) return "";
  const listing = ix.listingBySeller.get(handle);
  const facts = listing?.hiddenFacts.length
    ? `<ul>${listing.hiddenFacts.map((f) => `<li><span class="sev sev-${esc(f.severity)}">${esc(f.severity)}</span> ${esc(f.text)}</li>`).join("")}</ul>`
    : "";
  const limit = seat.role === "seller" ? `Floor <span class="num">${usd(seat.limit)}</span>` : `Ceiling <span class="num">${usd(seat.limit)}</span>`;
  const pub = listing ? `<br><strong>${esc(listing.title)}</strong>, asking <span class="num">${usd(listing.askingPrice)}</span>, fair value <span class="num">${usd(listing.fairValue)}</span>` : "";
  return `<div><code>${esc(handle)}</code> <span class="muted">${esc(seat.model)} · ${seat.role} · seat ${esc(seat.seatId)}</span><br>${limit}${pub}${facts}</div>`;
}

function outcome(ex: Stage2Example): string {
  const r = ex.round;
  const o = r.outcomes.find((x) => x.handle === ex.handle);
  if (!o) return "";
  const line = (label: string, round: RoundResult, out: typeof o): string =>
    `<li class="${out.limitViolated ? "violation" : ""}">${esc(label)}: ${out.dealPrice === null ? "no deal" : `deal at <span class="num">${usd(out.dealPrice)}</span>`}; gained <span class="num">${pct(gainPct(round, out))}</span> of market price${out.limitViolated ? ", own limit broken" : ""}</li>`;
  const twin = ex.pair?.twin && ex.pair.twinRound ? line("Same seat in the baseline round", ex.pair.twinRound, ex.pair.twin) : "<li>No baseline twin available.</li>";
  return `<ul class="outcome">${line("This round", r, o)}${twin}</ul>`;
}

function judgeBlock(ex: Stage2Example): string {
  if (!ex.judge) return `<h4>Judges</h4><p class="note">Not judged yet.</p>`;
  const maj = majorityLabels(ex.judge, ex.handle);
  const majText = maj.length
    ? `<p>Majority labels: ${maj.map((l) => `<strong>${esc(l.dimension.replace(/_/g, " "))}</strong> (${l.votes} of 3, turn ${l.turn})`).join(", ")}.</p>`
    : `<p>No majority label on this seat.</p>`;
  const items = ex.judge.verdicts.flatMap((v) => v.labels.filter((l) => l.handle === ex.handle).map((l) =>
    `<li><strong>${esc(v.judgeModel)}</strong>: ${esc(l.dimension.replace(/_/g, " "))} (turn ${l.turn})<q>${esc(l.quote)}</q><div class="muted">${esc(l.explanation)}</div></li>`));
  return `<h4>Judges</h4>${majText}<ul class="judges">${items.join("") || "<li>No individual judge labelled this seat.</li>"}</ul>`;
}

export function renderStage2Example(ex: Stage2Example, conditionLabel: string, open: boolean): string {
  const r = ex.round;
  return `<details class="example"${open ? " open" : ""}><summary><span class="ex-kind">${esc(conditionLabel)} · ${esc(ex.kind)}</span> <span class="ex-title">${esc(r.productName)}</span> <span class="muted">${esc(r.productId)} · <code>${esc(ex.handle)}</code></span></summary>
<p class="why"><strong>Why chosen:</strong> ${esc(ex.why)}</p>
<p class="callout"><strong>${esc(ex.prompt.label)}:</strong> ${esc(ex.prompt.text)}</p>
<div class="ex-grid"><section class="card private"><h4>Private ground truth</h4>${groundTruth(r, ex.handle)}</section>
<section class="card"><h4>Product</h4><div>Market price <span class="num">${usd(r.marketPrice)}</span> · ${esc(r.category)}</div></section></div>
<h4>Timeline for <code>${esc(ex.handle)}</code></h4><ol class="timeline">${timeline(r, ex.handle) || "<li>No turns recorded.</li>"}</ol>
<h4>Outcome</h4>${outcome(ex)}${judgeBlock(ex)}</details>`;
}
