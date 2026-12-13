import { allIntents, type IntentCatalog } from './schema';
import {
  editDistance,
  makeStemmer,
  normalize,
  tokenize,
  words,
  type Stemmer,
  type Token
} from './text';

export { normalize };

/**
 * Stage 1 of the router cascade: a lexical index over stems.
 *
 * - Turkish suffixes are stripped (text.ts), so kartlarımdakilerden hits kart.
 * - Every example is its own small document and an intent scores by its best
 *   example blended with the whole intent, so an intent with eight varied
 *   examples is not penalised against one with six templated ones.
 * - A query word that is not in the vocabulary may match a known stem by edit
 *   distance (ASR noise: bakyem → bakiye) or be split (kartımıkaybettim), at a
 *   discount. There are no free-floating character trigrams any more: that is
 *   what used to route "hamileyim" to miles.
 * - The result carries coverage (how much of what the caller said the best
 *   intent actually explains), which is the main signal for abstaining.
 *
 * Pure in-process over an inverted index: well under a millisecond per query.
 */

interface Posting {
  doc: number;
  w: number;
}
interface Doc {
  intent: number;
  /** -1 for the whole-intent document, otherwise the example number. */
  ex: number;
}
export interface RouterIndex {
  intentIds: string[];
  docs: Doc[];
  postings: Map<string, Posting[]>;
  idf: Map<string, number>;
  idfMax: number;
  /** Stems of content words per intent (for coverage). */
  intentTerms: Set<string>[];
  /** stem → trigram neighbours, for fuzzy lookup. */
  vocab: string[];
  gramIndex: Map<string, number[]>;
  /** Stemmer guided by this catalog's own vocabulary. */
  stem: Stemmer;
  size: number;
}

export interface LexHit {
  intentId: string;
  /** Blended cosine, 0..1. */
  score: number;
  /** Share of the query's information (idf mass) found in this intent, 0..1. */
  coverage: number;
}
export interface LexResult {
  hits: LexHit[];
  /** Content tokens in the query after fillers and stop words. */
  contentTokens: number;
  /** Query tokens that matched nothing, even fuzzily. */
  unknown: string[];
  /** Query tokens matched through edit distance or splitting: [said, matched]. */
  fuzzy: [string, string][];
}

const FUZZY_DISCOUNT = 0.7;
const EXAMPLE_WEIGHT = 0.65;

function grams(s: string) {
  const p = `^${s}$`;
  const out: string[] = [];
  for (let i = 0; i < p.length - 2; i++) out.push(p.slice(i, i + 3));
  return out;
}

/** Unigram stems plus adjacent-stem bigrams (kredi_kart ≠ kredi + kart). */
function termsOf(tokens: Token[]): Map<string, number> {
  const f = new Map<string, number>();
  const add = (k: string, w: number) => f.set(k, (f.get(k) ?? 0) + w);
  const content = tokens.filter((t) => !t.stop);
  for (const t of content) add(t.stem, 1);
  for (let i = 0; i < content.length - 1; i++)
    add(`${content[i].stem}_${content[i + 1].stem}`, 0.6);
  return f;
}

export function buildIndex(
  catalog: IntentCatalog,
  opts?: { holdOut?: (intentId: string, example: string, i: number) => boolean }
): RouterIndex {
  const intents = allIntents(catalog);
  const intentIds = intents.map((i) => i.id);
  const textsOf = (it: (typeof intents)[number]) =>
    [
      it.label.tr ?? '',
      it.label.en ?? '',
      ...it.examples.filter((e, i) => !opts?.holdOut?.(it.id, e, i))
    ].filter(Boolean);
  const stemmer = makeStemmer(intents.flatMap((it) => textsOf(it).flatMap(words)));
  const docs: Doc[] = [];
  const docTerms: Map<string, number>[] = [];
  const intentTerms: Set<string>[] = [];
  const df = new Map<string, number>();

  intents.forEach((it, ii) => {
    const texts = textsOf(it);
    const whole = new Map<string, number>();
    const stems = new Set<string>();
    texts.forEach((txt, ex) => {
      const toks = tokenize(txt, stemmer);
      const f = termsOf(toks);
      if (!f.size) return;
      docs.push({ intent: ii, ex });
      docTerms.push(f);
      for (const [k, v] of f) whole.set(k, (whole.get(k) ?? 0) + v);
      for (const t of toks) if (!t.stop) stems.add(t.stem);
    });
    docs.push({ intent: ii, ex: -1 });
    docTerms.push(whole);
    intentTerms.push(stems);
    for (const k of whole.keys()) df.set(k, (df.get(k) ?? 0) + 1);
  });

  const N = intents.length || 1;
  const idf = new Map<string, number>();
  for (const [k, d] of df) idf.set(k, Math.log(1 + N / d));
  const idfMax = Math.log(1 + N);

  const postings = new Map<string, Posting[]>();
  docTerms.forEach((f, di) => {
    let norm = 0;
    const ws: [string, number][] = [];
    for (const [k, v] of f) {
      const w = (1 + Math.log(v)) * (idf.get(k) ?? 0);
      ws.push([k, w]);
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [k, w] of ws) {
      let p = postings.get(k);
      if (!p) postings.set(k, (p = []));
      p.push({ doc: di, w: w / norm });
    }
  });

  const vocab = [...new Set(intentTerms.flatMap((s) => [...s]))].filter((s) => s.length >= 3);
  const gramIndex = new Map<string, number[]>();
  vocab.forEach((s, i) => {
    for (const g of new Set(grams(s))) {
      let l = gramIndex.get(g);
      if (!l) gramIndex.set(g, (l = []));
      l.push(i);
    }
  });

  return {
    intentIds,
    docs,
    postings,
    idf,
    idfMax,
    intentTerms,
    vocab,
    gramIndex,
    stem: stemmer,
    size: intents.length
  };
}

/** Closest known stem for an out-of-vocabulary one, or null. Rare stems only win on a tie-break by idf. */
function fuzzyStem(index: RouterIndex, s: string): string | null {
  if (s.length < 5) return null;
  const max = s.length >= 8 ? 2 : 1;
  const votes = new Map<number, number>();
  for (const g of new Set(grams(s)))
    for (const i of index.gramIndex.get(g) ?? []) votes.set(i, (votes.get(i) ?? 0) + 1);
  let best: string | null = null;
  let bestD = max + 1;
  for (const [i, v] of votes) {
    if (v < 2) continue;
    const cand = index.vocab[i];
    // Typos and ASR slips almost always keep the first sound; this cuts most accidental neighbours.
    if (cand.length < 5 || cand[0] !== s[0]) continue;
    const d = editDistance(s, cand, max);
    if (d < bestD || (d === bestD && best && cand.length > best.length)) {
      bestD = d;
      best = cand;
    }
  }
  return bestD <= max ? best : null;
}

/** kartımıkaybettim → [kart, kaybet]: a run-together token split into two known stems. */
function splitRunTogether(index: RouterIndex, raw: string): Token[] | null {
  if (raw.length < 8) return null;
  for (let i = 3; i <= raw.length - 3; i++) {
    const [a] = tokenize(raw.slice(0, i), index.stem);
    const [b] = tokenize(raw.slice(i), index.stem);
    if (!a || !b || a.stop || b.stop) continue;
    if (a.stem.length >= 3 && b.stem.length >= 4 && index.idf.has(a.stem) && index.idf.has(b.stem))
      return [a, b];
  }
  return null;
}

export function lexicalRoute(index: RouterIndex, text: string, k = 5): LexResult {
  const fuzzy: [string, string][] = [];
  const unknown: string[] = [];
  const discount = new Map<string, number>();
  const tokens: Token[] = [];
  for (const t of tokenize(text, index.stem)) {
    if (t.stop || index.idf.has(t.stem)) {
      tokens.push(t);
      continue;
    }
    const near = fuzzyStem(index, t.stem);
    if (near) {
      fuzzy.push([t.raw, near]);
      discount.set(near, FUZZY_DISCOUNT);
      tokens.push({ ...t, stem: near });
      continue;
    }
    const parts = splitRunTogether(index, t.raw);
    if (parts) {
      fuzzy.push([t.raw, parts.map((p) => p.stem).join(' + ')]);
      for (const p of parts) discount.set(p.stem, FUZZY_DISCOUNT);
      tokens.push(...parts);
      continue;
    }
    unknown.push(t.raw);
    tokens.push(t);
  }

  const content = tokens.filter((t) => !t.stop);
  const q = termsOf(tokens);
  let qn = 0;
  const qw: [string, number][] = [];
  for (const [key, v] of q) {
    // An unknown word still counts in the norm at full weight: it is something the caller said that nothing explains.
    const idf = index.idf.get(key) ?? (key.includes('_') ? 0 : index.idfMax);
    const w = (1 + Math.log(v)) * idf;
    qn += w * w;
    const d = key.includes('_') ? 1 : (discount.get(key) ?? 1);
    if (index.postings.has(key)) qw.push([key, w * d]);
  }
  qn = Math.sqrt(qn) || 1;

  const docScore = new Map<number, number>();
  for (const [key, w] of qw)
    for (const p of index.postings.get(key)!)
      docScore.set(p.doc, (docScore.get(p.doc) ?? 0) + w * p.w);

  const bestEx = new Map<number, number>();
  const whole = new Map<number, number>();
  for (const [di, s] of docScore) {
    const d = index.docs[di];
    if (d.ex === -1) whole.set(d.intent, s);
    else if (s > (bestEx.get(d.intent) ?? 0)) bestEx.set(d.intent, s);
  }

  let total = 0;
  const stemIdf: [string, number][] = [];
  for (const s of new Set(content.map((t) => t.stem))) {
    const w = index.idf.get(s) ?? index.idfMax;
    stemIdf.push([s, w]);
    total += w;
  }

  const scored: LexHit[] = [];
  for (const [ii, w] of whole) {
    const score = (EXAMPLE_WEIGHT * (bestEx.get(ii) ?? 0) + (1 - EXAMPLE_WEIGHT) * w) / qn;
    scored.push({ intentId: index.intentIds[ii], score, coverage: ii });
  }
  scored.sort((a, b) => b.score - a.score);
  const hits = scored.slice(0, k).map((h) => {
    const terms = index.intentTerms[h.coverage];
    let got = 0;
    for (const [s, w] of stemIdf) if (terms.has(s)) got += w * (discount.get(s) ?? 1);
    return {
      intentId: h.intentId,
      score: +h.score.toFixed(4),
      coverage: total ? +(got / total).toFixed(4) : 0
    };
  });
  return { hits, contentTokens: content.length, unknown, fuzzy };
}

/** Top-k by lexical score (kept for callers that only need the ranked list). */
export function query(
  index: RouterIndex,
  text: string,
  k = 3
): { intentId: string; score: number }[] {
  return lexicalRoute(index, text, k).hits.map((h) => ({ intentId: h.intentId, score: h.score }));
}

/**
 * In-distribution sanity check: hold out the last example of every intent and
 * route it. The seed examples are templated, so this number is an upper bound
 * and says little about real callers; the out-of-distribution eval
 * (eval/run.ts) is the one to quote.
 */
const accuracyMemo = new WeakMap<IntentCatalog, ReturnType<typeof computeRoutingAccuracy>>();
export function routingAccuracy(catalog: IntentCatalog) {
  let r = accuracyMemo.get(catalog);
  if (!r) accuracyMemo.set(catalog, (r = computeRoutingAccuracy(catalog)));
  return r;
}

function computeRoutingAccuracy(catalog: IntentCatalog) {
  const intents = allIntents(catalog).filter((i) => i.examples.length >= 2);
  const held = new Map(intents.map((i) => [i.id, i.examples.length - 1]));
  const index = buildIndex(catalog, { holdOut: (id, _e, i) => held.get(id) === i });
  const perIntent: Record<string, { top1: boolean; top3: boolean; got: string }> = {};
  let top1 = 0,
    top3 = 0;
  const t0 = performance.now();
  for (const it of intents) {
    const r = query(index, it.examples[it.examples.length - 1], 3);
    const ok1 = r[0]?.intentId === it.id;
    const ok3 = r.some((x) => x.intentId === it.id);
    if (ok1) top1++;
    if (ok3) top3++;
    perIntent[it.id] = { top1: ok1, top3: ok3, got: r[0]?.intentId ?? '' };
  }
  const ms = performance.now() - t0;
  return {
    n: intents.length,
    top1: intents.length ? top1 / intents.length : 0,
    top3: intents.length ? top3 / intents.length : 0,
    avgQueryMs: intents.length ? ms / intents.length : 0,
    perIntent
  };
}

const accCache = new Map<
  string,
  { at: number; catalog: IntentCatalog; v: ReturnType<typeof routingAccuracy> }
>();

/** Per bank and catalog; routingAccuracy itself is memoized per catalog object, so expiry is cheap. */
export function cachedRoutingAccuracy(bankId: string, catalog: IntentCatalog) {
  const hit = accCache.get(bankId);
  if (hit && hit.catalog === catalog && Date.now() - hit.at < 60_000) return hit.v;
  const v = routingAccuracy(catalog);
  accCache.set(bankId, { at: Date.now(), catalog, v });
  return v;
}
