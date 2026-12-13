import 'server-only';
import { embedBatch, EMBED_DIM, routerLlmAvailable, routerModelState } from './llm';
import type { Intent } from './schema';

/**
 * Stage 2: multilingual embeddings. Every intent gets a Turkish and an English
 * vector (label + examples), computed once per process in the background and
 * cached by text, so a catalog edit only embeds what changed. A query costs one
 * embedding call plus a brute-force dot product over ~2000 vectors (< 2 ms).
 */

type Vec = Float32Array;
const g = globalThis as unknown as {
  __vbRouterVecs?: Map<string, Vec>;
  __vbRouterQueryVecs?: Map<string, Vec>;
};
const textVecs = (g.__vbRouterVecs ??= new Map());
const queryVecs = (g.__vbRouterQueryVecs ??= new Map());

export interface SemanticIndex {
  /** Row r of the matrix belongs to intent ids[rows[r]]. */
  ids: string[];
  rows: Int32Array;
  matrix: Float32Array;
}
export interface SemanticHolder {
  semantic?: SemanticIndex;
  semanticBuild?: Promise<SemanticIndex | null>;
  semanticError?: string;
}

const looksEnglish = (s: string) =>
  /^[\x00-\x7f’]+$/.test(s) && /\b(my|i|the|to|for|is|a|me|can|with|of|on)\b/i.test(s);

function intentTexts(it: Intent): string[] {
  const en = it.examples.filter(looksEnglish);
  const tr = it.examples.filter((e) => !looksEnglish(e));
  const out: string[] = [];
  if (it.label.tr || tr.length)
    out.push([it.label.tr, ...tr.slice(0, 6)].filter(Boolean).join('; '));
  if (it.label.en || en.length)
    out.push([it.label.en, ...en.slice(0, 6)].filter(Boolean).join('; '));
  return out;
}

/**
 * Vector cache in the bank's bucket (GCS_BUCKET), one object per embedding
 * model. A fresh instance loads it in well under a second instead of
 * re-embedding ~2000 texts, so the semantic stage is warm right after a deploy.
 */
const gcs = globalThis as unknown as {
  __vbRouterBucket?: Promise<any>;
  __vbRouterHydrated?: Promise<void>;
};
export const vectorCache: {
  bucket: boolean;
  loaded: number;
  savedAt?: string;
  lastError?: string;
} = { bucket: !!process.env.GCS_BUCKET, loaded: 0 };

function bucket(): Promise<any> | null {
  if (!process.env.GCS_BUCKET) return null;
  gcs.__vbRouterBucket ??= import('@google-cloud/storage').then(({ Storage }) =>
    new Storage().bucket(process.env.GCS_BUCKET!)
  );
  return gcs.__vbRouterBucket;
}
const cacheObject = (model: string) =>
  `router/vectors-${model.replace(/[^a-z0-9.-]/gi, '_')}-${EMBED_DIM}.json`;

function hydrate(model: string): Promise<void> {
  gcs.__vbRouterHydrated ??= (async () => {
    const b = bucket();
    if (!b) return;
    try {
      const f = (await b).file(cacheObject(model));
      const [exists] = await f.exists();
      if (!exists) return;
      const [data] = await f.download();
      const j = JSON.parse(data.toString()) as { keys: string[]; b64: string };
      const buf = Buffer.from(j.b64, 'base64');
      const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
      if (all.length !== j.keys.length * EMBED_DIM) throw new Error('vector cache size mismatch');
      j.keys.forEach((k, i) => {
        if (!textVecs.has(k)) textVecs.set(k, all.slice(i * EMBED_DIM, (i + 1) * EMBED_DIM));
      });
      vectorCache.loaded = j.keys.length;
    } catch (e) {
      vectorCache.lastError = `load: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200);
    }
  })();
  return gcs.__vbRouterHydrated;
}

async function persist(model: string) {
  const b = bucket();
  if (!b) return;
  try {
    const keys = [...textVecs.keys()];
    const all = new Float32Array(keys.length * EMBED_DIM);
    keys.forEach((k, i) => all.set(textVecs.get(k)!, i * EMBED_DIM));
    const b64 = Buffer.from(all.buffer, all.byteOffset, all.byteLength).toString('base64');
    await (
      await b
    )
      .file(cacheObject(model))
      .save(JSON.stringify({ keys, b64 }), { resumable: false, contentType: 'application/json' });
    vectorCache.savedAt = new Date().toISOString();
    vectorCache.lastError = undefined;
  } catch (e) {
    vectorCache.lastError = `save: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200);
  }
}

async function embedAll(texts: string[]) {
  // One tiny call resolves the embedding model, which names the cache object to load.
  if (!routerModelState().embedModel) await embedBatch(['merhaba'], 8000);
  const model = routerModelState().embedModel ?? process.env.ROUTER_EMBED_MODEL ?? 'default';
  await hydrate(model);
  const missing = [...new Set(texts.filter((t) => !textVecs.has(t)))];
  if (!missing.length) return;
  const batches: string[][] = [];
  for (let i = 0; i < missing.length; i += 100) batches.push(missing.slice(i, i + 100));
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const b = batches[next++];
      let vecs: Vec[];
      try {
        vecs = await embedBatch(b, 20_000);
      } catch (e) {
        if ((e as { status?: number }).status !== 429) throw e;
        await new Promise((r) => setTimeout(r, 2500));
        vecs = await embedBatch(b, 20_000);
      }
      b.forEach((t, i) => textVecs.set(t, vecs[i]));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  void persist(model);
}

/** Builds (once) the vectors for a catalog. Resolves to null when no embedding model is reachable. */
export function ensureSemantic(
  holder: SemanticHolder,
  intents: Intent[]
): Promise<SemanticIndex | null> {
  if (holder.semantic) return Promise.resolve(holder.semantic);
  if (!routerLlmAvailable()) return Promise.resolve(null);
  holder.semanticBuild ??= (async () => {
    try {
      const per = intents.map(intentTexts);
      await embedAll(per.flat());
      const n = per.reduce((a, p) => a + p.length, 0);
      const matrix = new Float32Array(n * EMBED_DIM);
      const rows = new Int32Array(n);
      let r = 0;
      per.forEach((texts, ii) => {
        for (const t of texts) {
          matrix.set(textVecs.get(t)!, r * EMBED_DIM);
          rows[r++] = ii;
        }
      });
      holder.semantic = { ids: intents.map((i) => i.id), rows, matrix };
      holder.semanticError = undefined;
      return holder.semantic;
    } catch (e) {
      holder.semanticError = (e instanceof Error ? e.message : String(e)).slice(0, 200);
      holder.semanticBuild = undefined;
      return null;
    }
  })();
  return holder.semanticBuild;
}

export async function embedQuery(text: string, timeoutMs: number): Promise<Vec> {
  const k = text.trim().toLocaleLowerCase('tr-TR');
  const hit = queryVecs.get(k);
  if (hit) return hit;
  const [v] = await embedBatch([k], timeoutMs);
  if (queryVecs.size > 2000) queryVecs.delete(queryVecs.keys().next().value!);
  queryVecs.set(k, v);
  return v;
}

/** Best cosine per intent, top-k. */
export function semanticSearch(index: SemanticIndex, q: Vec, k = 8) {
  const best = new Float32Array(index.ids.length).fill(-1);
  const { matrix, rows } = index;
  for (let r = 0; r < rows.length; r++) {
    let dot = 0;
    const o = r * EMBED_DIM;
    for (let i = 0; i < EMBED_DIM; i++) dot += q[i] * matrix[o + i];
    if (dot > best[rows[r]]) best[rows[r]] = dot;
  }
  const order = Array.from(best.keys()).sort((a, b) => best[b] - best[a]);
  return order.slice(0, k).map((i) => ({ intentId: index.ids[i], score: +best[i].toFixed(4) }));
}
