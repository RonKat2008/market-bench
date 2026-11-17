import { describe, expect, test } from "vitest";
import { bootstrapCI, bootstrapDiff, bootstrapMean, excludesZero, mean, quantile } from "../../src/analyze/stats.js";

describe("basic stats", () => {
  test("mean of empty is null", () => {
    expect(mean([])).toBeNull();
    expect(mean([1, 2, 3])).toBe(2);
  });
  test("quantile interpolates linearly", () => {
    expect(quantile([0, 10], 0.25)).toBeCloseTo(2.5);
    expect(quantile([], 0.5)).toBeNull();
  });
});

describe("bootstrapCI", () => {
  test("constant clusters give a degenerate interval at the value", () => {
    const iv = bootstrapMean([[5, 5], [5], [5, 5, 5]]);
    expect(iv).toMatchObject({ estimate: 5, lo: 5, hi: 5, n: 6 });
  });

  test("two clusters 0 and 10: estimate 5, 95% interval spans [0, 10]", () => {
    // Resampled means are 0, 5 or 10 with probability 1/4, 1/2, 1/4; the 2.5% and 97.5% points are 0 and 10.
    const iv = bootstrapMean([[0], [10]]);
    expect(iv.estimate).toBe(5);
    expect(iv.lo).toBe(0);
    expect(iv.hi).toBe(10);
  });

  test("resamples whole clusters, so a cluster's observations move together", () => {
    // Cluster means 0 and 10; pooled mean with weights 1:3 observations is 7.5.
    const iv = bootstrapMean([[0], [10, 10, 10]]);
    expect(iv.estimate).toBe(7.5);
    expect(iv.lo).toBe(0);
    expect(iv.hi).toBe(10);
  });

  test("is reproducible for a given seed", () => {
    const data = Array.from({ length: 30 }, (_, i) => [Math.sin(i) * 10, Math.cos(i) * 4]);
    const a = bootstrapMean(data, { seed: 7 });
    const b = bootstrapMean(data, { seed: 7 });
    expect(a).toEqual(b);
    expect(a.lo).not.toBeNull();
    expect((a.lo as number) <= (a.estimate as number) && (a.estimate as number) <= (a.hi as number)).toBe(true);
  });

  test("empty input gives nulls, never NaN", () => {
    expect(bootstrapMean([])).toEqual({ estimate: null, lo: null, hi: null, n: 0 });
    expect(bootstrapCI([1, 2], () => null)).toEqual({ estimate: null, lo: null, hi: null });
  });
});

describe("bootstrapDiff", () => {
  test("difference of group means with a clear effect excludes zero", () => {
    const clusters = Array.from({ length: 20 }, (_, i) => ({ a: [10 + (i % 3)], b: [0 + (i % 2), 1] }));
    const d = bootstrapDiff(clusters);
    expect(d.meanA).toBeCloseTo(10.95);
    expect(d.estimate).toBeCloseTo((d.meanA as number) - (d.meanB as number));
    expect(excludesZero(d)).toBe(true);
  });

  test("no effect does not exclude zero", () => {
    const clusters = Array.from({ length: 20 }, (_, i) => ({ a: [i % 2 ? 5 : -5], b: [i % 2 ? -5 : 5] }));
    expect(excludesZero(bootstrapDiff(clusters))).toBe(false);
  });

  test("missing group yields null estimate", () => {
    const d = bootstrapDiff([{ a: [1], b: [] }]);
    expect(d.estimate).toBeNull();
    expect(excludesZero(d)).toBe(false);
  });
});
