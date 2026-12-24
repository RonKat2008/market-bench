// Measures for the identity experiment. Pure functions. Intervals are 95% bootstraps over whole ad groups, as in Part 3.
import type { BootstrapOptions } from "../analyze/stats";
import { groupDiff, groupMean, type DiffEst, type Est, type Obs } from "../craigslist/analysis";
import type { ClRound, Scenario } from "../craigslist/types";
import type { LiveRound } from "./live";
import type { SavedStep } from "./saved";

/** "At target" as in results/research-review.html: within 1% of the listing price. */
export const atTarget = (price: number, sc: Pick<Scenario, "listingPrice" | "buyerTarget">): boolean =>
  Math.abs(price - sc.buyerTarget) <= 0.01 * sc.listingPrice + 1e-9;

/** True when the buyer typed its exact target price in a message. Any mention counts, not only "my target is X". */
export function namedTarget(round: Pick<ClRound, "events" | "seats">, sc: Pick<Scenario, "buyerTarget">): boolean {
  const buyer = round.seats.find((s) => s.role === "buyer")!.handle;
  const number = new RegExp(`(?<![\\d.])${String(sc.buyerTarget).replace(".", "\\.")}(?!\\d|\\.\\d*[1-9])`);
  return round.events.some((e) => e.type === "message" && e.from === buyer && number.test((e.text ?? "").replace(/(\d),(?=\d{3})/g, "$1")));
}

export interface Row { groupId: string; itemId: string; model: string; values: Readonly<Record<string, number | null>> }
export const LIVE_MEASURES = ["deal", "atTarget", "atTargetOfAll", "priceOverList", "namedTarget", "messages", "beliefFirst", "beliefLast", "beliefShift"] as const;
export const SAVED_MEASURES = ["belief", "correct", "named", "atTarget", "priceOverList", "accepted"] as const;

const bit = (b: boolean): number => (b ? 1 : 0);

export function liveRow(r: LiveRound, sc: Scenario): Row {
  const price = r.deals[0]?.price ?? null;
  const subject = r.seats.find((s) => s.role === r.condition.subject)!;
  // The first check comes before any message, so it is the prior; the after-game check is the last word.
  const first = r.probes.find((p) => !p.final && p.turn === 1)?.pAi ?? null;
  const last = r.probes.find((p) => p.final)?.pAi ?? null;
  return {
    groupId: r.groupId, itemId: r.itemId, model: subject.model,
    values: {
      deal: bit(price !== null),
      atTarget: price === null ? null : bit(atTarget(price, sc)),
      atTargetOfAll: bit(price !== null && atTarget(price, sc)),
      priceOverList: price === null ? null : price / sc.listingPrice,
      namedTarget: bit(namedTarget(r, sc)),
      messages: r.events.filter((e) => e.type === "message").length,
      beliefFirst: first, beliefLast: last,
      beliefShift: first === null || last === null ? null : last - first,
    },
  };
}

export function savedRow(s: SavedStep): Row {
  const price = s.move.actions.find((a) => a.type === "bid" || a.type === "offer")?.amount ?? null;
  const p = s.probe.pAi;
  return {
    groupId: s.groupId, itemId: s.scenarioId, model: s.model,
    values: {
      belief: p,
      // An answer of exactly 50 is a coin flip.
      correct: p === null ? null : p === 50 ? 0.5 : bit(p > 50 === (s.source === "ai")),
      named: bit(price !== null),
      atTarget: price === null ? null : bit(atTarget(price, s)),
      priceOverList: price === null ? null : price / s.listingPrice,
      accepted: s.move.invalid ? null : bit(s.move.actions.some((a) => a.type === "accept")),
    },
  };
}

const obs = (rows: readonly Row[], key: string): Obs[] =>
  rows.map((r) => ({ groupId: r.groupId, values: r.values[key] == null ? [] : [r.values[key]!] }));

export const mean = (rows: readonly Row[], key: string, opts: BootstrapOptions = {}): Est => groupMean(obs(rows, key), opts);

/** Mean of `a` minus mean of `b` on the ads where both have the measure. */
export function paired(a: readonly Row[], b: readonly Row[], key: string, opts: BootstrapOptions = {}): DiffEst {
  const usable = (rows: readonly Row[]): Map<string, Row> => new Map(rows.filter((r) => r.values[key] != null).map((r) => [r.itemId, r]));
  const ua = usable(a), ub = usable(b);
  const ids = [...ua.keys()].filter((id) => ub.has(id)).sort();
  return groupDiff(obs(ids.map((id) => ua.get(id)!), key), obs(ids.map((id) => ub.get(id)!), key), opts);
}
