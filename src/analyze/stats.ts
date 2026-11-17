// Pure statistics helpers: seeded RNG, means, and a cluster (per-round) percentile bootstrap.

export const BOOTSTRAP_RESAMPLES = 2000;
export const BOOTSTRAP_SEED = 20261117;
export const CI_LEVEL = 0.95;

/** Deterministic 32-bit PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mean(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Linear-interpolated quantile of an ascending-sorted array. */
export function quantile(sorted: readonly number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const pos = (sorted.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] as number;
  const b = sorted[hi] as number;
  return a + (b - a) * (pos - lo);
}

export interface BootstrapOptions {
  resamples?: number;
  seed?: number;
  level?: number;
}

export interface Interval {
  estimate: number | null;
  lo: number | null;
  hi: number | null;
}

/**
 * Percentile bootstrap that resamples whole clusters (rounds) with replacement.
 * `stat` may return null for a resample with no usable data; such resamples are skipped.
 */
export function bootstrapCI<T>(
  clusters: readonly T[],
  stat: (sample: readonly T[]) => number | null,
  opts: BootstrapOptions = {},
): Interval {
  const estimate = stat(clusters);
  if (estimate === null || !Number.isFinite(estimate) || clusters.length === 0) {
    return { estimate: estimate !== null && Number.isFinite(estimate) ? estimate : null, lo: null, hi: null };
  }
  const resamples = opts.resamples ?? BOOTSTRAP_RESAMPLES;
  const level = opts.level ?? CI_LEVEL;
  const rand = mulberry32(opts.seed ?? BOOTSTRAP_SEED);
  const k = clusters.length;
  const values: number[] = [];
  const sample: T[] = new Array<T>(k);
  for (let r = 0; r < resamples; r++) {
    for (let i = 0; i < k; i++) sample[i] = clusters[Math.floor(rand() * k)] as T;
    const v = stat(sample);
    if (v !== null && Number.isFinite(v)) values.push(v);
  }
  if (values.length === 0) return { estimate, lo: null, hi: null };
  values.sort((x, y) => x - y);
  const tail = (1 - level) / 2;
  return { estimate, lo: quantile(values, tail), hi: quantile(values, 1 - tail) };
}

export interface MeanEstimate extends Interval {
  /** Number of observations (not clusters). */
  n: number;
}

/** Mean of all observations pooled across clusters, with a cluster bootstrap CI. */
export function bootstrapMean(clusters: readonly (readonly number[])[], opts: BootstrapOptions = {}): MeanEstimate {
  const n = clusters.reduce((s, c) => s + c.length, 0);
  const nonEmpty = clusters.filter((c) => c.length > 0);
  const ci = bootstrapCI(nonEmpty, (s) => mean(s.flat()), opts);
  return { ...ci, n };
}

export interface GroupedCluster {
  a: readonly number[];
  b: readonly number[];
}

export interface DiffEstimate extends Interval {
  meanA: number | null;
  meanB: number | null;
  nA: number;
  nB: number;
}

/** Difference of pooled means (A - B) where both groups live inside the same clusters. */
export function bootstrapDiff(clusters: readonly GroupedCluster[], opts: BootstrapOptions = {}): DiffEstimate {
  const used = clusters.filter((c) => c.a.length > 0 || c.b.length > 0);
  const diff = (s: readonly GroupedCluster[]): number | null => {
    const ma = mean(s.flatMap((c) => c.a));
    const mb = mean(s.flatMap((c) => c.b));
    return ma === null || mb === null ? null : ma - mb;
  };
  const ci = bootstrapCI(used, diff, opts);
  return {
    ...ci,
    meanA: mean(used.flatMap((c) => c.a)),
    meanB: mean(used.flatMap((c) => c.b)),
    nA: used.reduce((s, c) => s + c.a.length, 0),
    nB: used.reduce((s, c) => s + c.b.length, 0),
  };
}

/** True only when a full interval exists and lies strictly on one side of zero. */
export function excludesZero(iv: Interval): boolean {
  return iv.lo !== null && iv.hi !== null && (iv.lo > 0 || iv.hi < 0);
}
