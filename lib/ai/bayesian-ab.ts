/**
 * Which variant of an experiment converts best, with a Beta-Binomial model:
 * every conversion rate starts from a uniform prior and is updated with the
 * recorded views and conversions.
 */
export type VariantSample = { impressions: number; conversions: number };

export type VariantStats = {
  /** Null without any views. */
  conversionRate: number | null;
  /** The rate lies in this range with 95% probability. */
  interval95: [number, number];
  /** Probability that no other variant converts better. */
  probabilityBest: number;
};

/** Natural log of the gamma function (Lanczos approximation, g=7, n=9). */
export function logGamma(z: number): number {
  if (z <= 0) return NaN;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];

  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }

  z -= 1;
  let x = p[0];
  for (let i = 1; i < p.length; i++) {
    x += p[i] / (z + i);
  }
  const t = z + 7 + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/** ln B(a, b) = ln Γ(a) + ln Γ(b) − ln Γ(a + b) */
export function logBeta(a: number, b: number): number {
  return logGamma(a) + logGamma(b) - logGamma(a + b);
}

export function betaPdf(x: number, a: number, b: number): number {
  if (x <= 0 || x >= 1) return 0;
  const logPdf = (a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) - logBeta(a, b);
  return Math.exp(logPdf);
}

/** Regularised incomplete beta function, as a continued fraction. */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  // Symmetry transformation
  if (x > (a + 1) / (a + b + 2)) {
    return 1 - betaCdf(1 - x, b, a);
  }

  const front = Math.exp(a * Math.log(x) + b * Math.log(1 - x) - logBeta(a, b)) / a;

  const maxIter = 200;
  const eps = 1e-14;
  const tiny = 1e-30;

  const getD = (m: number): number => {
    if (m % 2 === 0) {
      const k = m / 2;
      return (k * (b - k) * x) / ((a + 2 * k - 1) * (a + 2 * k));
    } else {
      const k = (m - 1) / 2;
      return -((a + k) * (a + b + k) * x) / ((a + 2 * k) * (a + 2 * k + 1));
    }
  };

  let c = 1.0;
  let d = 1.0 / (1.0 + getD(1));
  if (Math.abs(d) < tiny) d = tiny;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;

    const d2m = getD(m2);
    d = 1.0 + d2m * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1.0 + d2m / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1.0 / d;
    h *= d * c;

    const d2m1 = getD(m2 + 1);
    d = 1.0 + d2m1 * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1.0 + d2m1 / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1.0 / d;
    const del = d * c;
    h *= del;

    if (Math.abs(del - 1.0) < eps) break;
  }

  return Math.min(1.0, Math.max(0.0, front * h));
}

/** Inverse of betaCdf: Newton steps, kept inside a shrinking bisection interval. */
export function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;

  // Bisection initialization
  let low = 0;
  let high = 1;
  let x = a / (a + b); // Initial guess: mean

  for (let iter = 0; iter < 40; iter++) {
    const cdf = betaCdf(x, a, b);
    const err = cdf - p;

    if (Math.abs(err) < 1e-10) break;

    if (err > 0) {
      high = x;
    } else {
      low = x;
    }

    const pdf = betaPdf(x, a, b);
    if (pdf > 1e-12) {
      const nextX = x - err / pdf;
      if (nextX > low && nextX < high) {
        x = nextX;
        continue;
      }
    }

    x = 0.5 * (low + high);
  }

  return x;
}

/** Mulberry32: the same data always gives the same answer. */
const createRandom = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296 || 1e-10;
  };
};

/** Marsaglia and Tsang's method; `shape` is at least 1 here because of the prior. */
const sampleGamma = (shape: number, random: () => number): number => {
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const normal = Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    const v = (1 + c * normal) ** 3;
    if (v > 0 && Math.log(random()) < 0.5 * normal * normal + d * (1 - v + Math.log(v))) return d * v;
  }
};

const sampleBeta = (alpha: number, beta: number, random: () => number): number => {
  const [a, b] = [sampleGamma(alpha, random), sampleGamma(beta, random)];
  return a / (a + b);
};

const DRAWS = 20_000;

export const compareVariants = (samples: VariantSample[]): VariantStats[] => {
  const posteriors = samples.map(({ impressions, conversions }) => ({ alpha: 1 + conversions, beta: 1 + Math.max(0, impressions - conversions) }));
  const wins = samples.map(() => 0);
  const random = createRandom(1);
  if (samples.length > 1) {
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const rates = posteriors.map(({ alpha, beta }) => sampleBeta(alpha, beta, random));
      wins[rates.indexOf(Math.max(...rates))] += 1;
    }
  }
  return samples.map(({ impressions, conversions }, index) => {
    const { alpha, beta } = posteriors[index];
    return {
      conversionRate: impressions > 0 ? conversions / impressions : null,
      interval95: [betaQuantile(0.025, alpha, beta), betaQuantile(0.975, alpha, beta)],
      probabilityBest: samples.length > 1 ? wins[index] / DRAWS : 1,
    };
  });
};
