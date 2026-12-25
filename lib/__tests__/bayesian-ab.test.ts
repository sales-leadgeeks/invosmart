import { describe, expect, it } from 'vitest';
import { betaCdf, betaPdf, betaQuantile, compareVariants, logBeta, logGamma } from '../ai/bayesian-ab';

describe('Bayesian A/B Statistical Significance Engine', () => {
  describe('Special Math Functions', () => {
    it('computes logGamma accurately', () => {
      // Gamma(1) = 1 => logGamma(1) = 0
      expect(logGamma(1)).toBeCloseTo(0, 5);
      // Gamma(2) = 1 => logGamma(2) = 0
      expect(logGamma(2)).toBeCloseTo(0, 5);
      // Gamma(5) = 24 => logGamma(5) = ln(24) ~ 3.17805
      expect(logGamma(5)).toBeCloseTo(Math.log(24), 5);
    });

    it('computes logBeta accurately', () => {
      // B(1, 1) = 1 => logBeta(1, 1) = 0
      expect(logBeta(1, 1)).toBeCloseTo(0, 5);
      // B(2, 2) = 1/6 => logBeta(2, 2) = -ln(6) ~ -1.79176
      expect(logBeta(2, 2)).toBeCloseTo(-Math.log(6), 5);
    });

    it('computes Beta PDF and CDF', () => {
      // Beta(1, 1) is uniform distribution PDF = 1 on [0, 1]
      expect(betaPdf(0.5, 1, 1)).toBeCloseTo(1, 5);
      expect(betaCdf(0.5, 1, 1)).toBeCloseTo(0.5, 5);
      expect(betaCdf(0.25, 1, 1)).toBeCloseTo(0.25, 5);

      // Beta(2, 2) CDF at 0.5 is 0.5 (symmetric)
      expect(betaCdf(0.5, 2, 2)).toBeCloseTo(0.5, 5);
    });

    it('computes Beta Quantile (inverse CDF)', () => {
      // Beta(1, 1) quantile(0.5) = 0.5
      expect(betaQuantile(0.5, 1, 1)).toBeCloseTo(0.5, 4);
      // Beta(1, 1) quantile(0.025) = 0.025
      expect(betaQuantile(0.025, 1, 1)).toBeCloseTo(0.025, 4);
      // Beta(1, 1) quantile(0.975) = 0.975
      expect(betaQuantile(0.975, 1, 1)).toBeCloseTo(0.975, 4);
    });
  });

  describe('compareVariants', () => {
    const probabilities = (...samples: Array<[number, number]>) =>
      compareVariants(samples.map(([impressions, conversions]) => ({ impressions, conversions }))).map((stats) => stats.probabilityBest);

    it('is undecided between equal variants and sure about a clearly better one', () => {
      const [left, right] = probabilities([1000, 100], [1000, 100]);
      expect(left).toBeGreaterThan(0.45);
      expect(left).toBeLessThan(0.55);
      expect(left + right).toBeCloseTo(1, 10);

      const [worse, better] = probabilities([1000, 100], [1000, 200]);
      expect(better).toBeGreaterThan(0.99);
      expect(worse).toBeLessThan(0.01);
    });

    it('gives the rate and the range it lies in', () => {
      const [stats] = compareVariants([{ impressions: 1000, conversions: 100 }]);
      expect(stats.conversionRate).toBe(0.1);
      expect(stats.interval95[0]).toBeGreaterThan(0.07);
      expect(stats.interval95[0]).toBeLessThan(0.1);
      expect(stats.interval95[1]).toBeGreaterThan(0.1);
      expect(stats.interval95[1]).toBeLessThan(0.13);
    });

    it('claims no rate without views, and few views stay undecided', () => {
      expect(compareVariants([{ impressions: 0, conversions: 0 }])[0].conversionRate).toBeNull();
      const [few] = probabilities([10, 1], [10, 3]);
      expect(few).toBeGreaterThan(0.05);
    });

    it('answers the same question the same way every time', () => {
      expect(probabilities([400, 31], [380, 40], [410, 35])).toEqual(probabilities([400, 31], [380, 40], [410, 35]));
    });
  });
});
