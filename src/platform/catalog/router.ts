import { allIntents, type IntentCatalog } from './schema';

/**
 * Fast intent router: character-trigram + word TF-IDF over each intent's
 * examples and label, cosine similarity. Pure in-process, ~1 ms for 1000
 * intents, no model call. In production this slot takes a small fine-tuned
 * classifier or embedding model; the interface stays the same.
 */

export function normalize(s: string) {
  return s
    .toLocaleLowerCase('tr-TR')
    .replace(/[çc]/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/[ıi]/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function features(text: string): Map<string, number> {
  const n = normalize(text);
  const f = new Map<string, number>();
  const add = (k: string, w: number) => f.set(k, (f.get(k) ?? 0) + w);
  for (const w of n.split(' ')) if (w.length > 1) add(`w:${w}`, 1.5);
  const p = ` ${n} `;
  for (let i = 0; i < p.length - 2; i++) add(`c:${p.slice(i, i + 3)}`, 1);
  return f;
}

interface Doc {
  intentId: string;
  vec: Map<string, number>;
  norm: number;
}
export interface RouterIndex {
  docs: Doc[];
  idf: Map<string, number>;
  size: number;
}

export function buildIndex(
  catalog: IntentCatalog,
  opts?: { holdOut?: (intentId: string, example: string, i: number) => boolean }
): RouterIndex {
  const raw: { intentId: string; f: Map<string, number> }[] = [];
  for (const it of allIntents(catalog)) {
    const texts = [
      it.label.tr ?? '',
      it.label.en ?? '',
      ...it.examples.filter((e, i) => !opts?.holdOut?.(it.id, e, i))
    ];
    const f = new Map<string, number>();
    for (const t of texts) for (const [k, v] of features(t)) f.set(k, (f.get(k) ?? 0) + v);
    raw.push({ intentId: it.id, f });
  }
  const df = new Map<string, number>();
  for (const r of raw) for (const k of r.f.keys()) df.set(k, (df.get(k) ?? 0) + 1);
  const N = raw.length;
  const idf = new Map<string, number>();
  for (const [k, d] of df) idf.set(k, Math.log(1 + N / d));
  const docs = raw.map((r) => {
    const vec = new Map<string, number>();
    let norm = 0;
    for (const [k, v] of r.f) {
      const w = (1 + Math.log(v)) * (idf.get(k) ?? 0);
      vec.set(k, w);
      norm += w * w;
    }
    return { intentId: r.intentId, vec, norm: Math.sqrt(norm) || 1 };
  });
  return { docs, idf, size: N };
}

export function query(
  index: RouterIndex,
  text: string,
  k = 3
): { intentId: string; score: number }[] {
  const q = features(text);
  const qv = new Map<string, number>();
  let qn = 0;
  for (const [key, v] of q) {
    const idf = index.idf.get(key);
    if (!idf) continue;
    const w = (1 + Math.log(v)) * idf;
    qv.set(key, w);
    qn += w * w;
  }
  qn = Math.sqrt(qn) || 1;
  const scored = index.docs.map((d) => {
    let dot = 0;
    for (const [key, w] of qv) {
      const dw = d.vec.get(key);
      if (dw) dot += w * dw;
    }
    return { intentId: d.intentId, score: dot / (qn * d.norm) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k).map((s) => ({ ...s, score: +s.score.toFixed(3) }));
}

/** Hold out the last example of every intent and measure top-1 / top-3 routing accuracy. */
// ~3 ms per intent over ~1k intents blocks the event loop for seconds, and the result only
// changes when the catalog object is replaced (registerCatalog), not on status flips.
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
