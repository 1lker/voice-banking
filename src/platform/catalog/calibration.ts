import data from './calibration.json';

/**
 * Confidence calibration for the cascade. The numbers live in
 * calibration.json and are fitted on the 'dev' half of the out-of-distribution
 * set (eval/calibrate.ts); nothing here is tuned by hand on the test half.
 */
export interface Calibration {
  fittedAt: string;
  /** Logistic model over the lexical features: P(top-1 is right). */
  lexical: { weights: number[]; accept: number };
  /** Logistic model over the semantic features, and the cosine below which the stage abstains outright. */
  semantic: { weights: number[]; accept: number; floor: number; provisional: boolean };
  llm: { minConfidence: number };
}
export const CALIBRATION = data as Calibration;

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const dot = (w: number[], x: number[]) => w.reduce((a, wi, i) => a + wi * (x[i] ?? 1), 0);

export interface LexFeatures {
  score: number;
  coverage: number;
  margin: number;
  contentTokens: number;
  fuzzy: number;
}
export const lexFeatureVector = (f: LexFeatures) => [
  f.score,
  f.coverage,
  f.margin,
  f.contentTokens <= 1 ? 1 : 0,
  f.fuzzy > 0 ? 1 : 0
];
export const lexConfidence = (f: LexFeatures, c = CALIBRATION) =>
  sigmoid(dot(c.lexical.weights, lexFeatureVector(f)));

export interface SemFeatures {
  cosine: number;
  margin: number;
  /** 1 when the lexical stage ranked the same intent first. */
  agree: number;
  lexCoverage: number;
}
export const semFeatureVector = (f: SemFeatures) => [f.cosine, f.margin, f.agree, f.lexCoverage];
export const semConfidence = (f: SemFeatures, c = CALIBRATION) =>
  sigmoid(dot(c.semantic.weights, semFeatureVector(f)));

/** Plain logistic regression by gradient descent; the last weight is the bias. */
export function fitLogistic(xs: number[][], ys: number[], iters = 6000, lr = 0.5, l2 = 1e-3) {
  const d = (xs[0]?.length ?? 0) + 1;
  const w = new Array<number>(d).fill(0);
  for (let it = 0; it < iters; it++) {
    const grad = new Array<number>(d).fill(0);
    xs.forEach((x, n) => {
      const p = sigmoid(dot(w, x));
      for (let i = 0; i < d; i++) grad[i] += (p - ys[n]) * (x[i] ?? 1);
    });
    for (let i = 0; i < d; i++) w[i] -= lr * (grad[i] / xs.length + (i < d - 1 ? l2 * w[i] : 0));
  }
  return w.map((x) => +x.toFixed(4));
}

/** Lowest threshold (on a 0.05 grid) whose accepted set is at least `target` precise; 0.99 if none. */
export function thresholdFor(conf: number[], ok: boolean[], target: number, minAccepted = 5) {
  for (let t = 0.5; t <= 0.951; t += 0.05) {
    const idx = conf.map((c, i) => (c >= t ? i : -1)).filter((i) => i >= 0);
    if (idx.length < minAccepted) break;
    if (idx.filter((i) => ok[i]).length / idx.length >= target) return +t.toFixed(2);
  }
  return 0.99;
}
