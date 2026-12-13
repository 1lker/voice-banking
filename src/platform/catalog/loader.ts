import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { rt } from '../runtime/state';
import {
  decideFast,
  routeCascade,
  type CascadeDeps,
  type RouteDecision,
  type StageName
} from './cascade';
import { applyCustomLayer, customRows } from './custom-layer';
import { makeJudge } from './judge';
import { routerLlmAvailable, routerModelState } from './llm';
import { buildIndex, query, type RouterIndex } from './router';
import {
  embedQuery,
  ensureSemantic,
  semanticSearch,
  vectorCache,
  type SemanticHolder
} from './semantic';
import { allIntents, IntentCatalogSchema, type Intent, type IntentCatalog } from './schema';
import { seedCatalog } from './seed';

const BANKS_DIR = process.env.BANKS_DIR ?? path.join(process.cwd(), 'banks');

interface Entry extends SemanticHolder {
  catalog: IntentCatalog;
  index: RouterIndex;
  byId: Map<string, Intent & { domain: string }>;
}
const g = globalThis as unknown as {
  __vbCatalogs?: Map<string, Entry>;
  __vbRegisteredCatalogs?: Map<string, IntentCatalog>;
};
const cache = (g.__vbCatalogs ??= new Map());
const registered = (g.__vbRegisteredCatalogs ??= new Map());

/** Overlay: entries in `over` replace seed intents with the same id, new ones are added to their domain. */
export function mergeCatalogs(base: IntentCatalog, over: IntentCatalog): IntentCatalog {
  const domains = base.domains.map((d) => ({ ...d, intents: [...d.intents] }));
  for (const od of over.domains) {
    let d = domains.find((x) => x.id === od.id);
    if (!d) domains.push((d = { ...od, intents: [] }));
    for (const it of od.intents) {
      for (const dd of domains) dd.intents = dd.intents.filter((x) => x.id !== it.id);
      d.intents.push(it);
    }
  }
  return {
    bankId: over.bankId || base.bankId,
    version: Math.max(base.version, over.version),
    domains
  };
}

function yamlOverlay(bankId: string): IntentCatalog | null {
  const f = path.join(BANKS_DIR, `${bankId}.catalog.yaml`);
  if (!fs.existsSync(f)) return null;
  return IntentCatalogSchema.parse(YAML.parse(fs.readFileSync(f, 'utf8')));
}

/** Ad-hoc catalogs (Studio candidates) are routed many times in a row: build each index once. */
const adHoc = new WeakMap<IntentCatalog, Entry>();
function builtFor(catalog: IntentCatalog): Entry {
  let e = adHoc.get(catalog);
  if (!e) adHoc.set(catalog, (e = build(catalog)));
  return e;
}

function build(catalog: IntentCatalog): Entry {
  return {
    catalog,
    index: buildIndex(catalog),
    byId: new Map(allIntents(catalog).map((i) => [i.id, i]))
  };
}

export function getCatalogEntry(bankId: string): Entry {
  let e = cache.get(bankId);
  if (!e) {
    const bank = rt().banks.find((b) => b.id === bankId);
    let c = seedCatalog({ id: bankId, name: bank?.name ?? bankId });
    const y = yamlOverlay(bankId);
    if (y) c = mergeCatalogs(c, y);
    const r = registered.get(bankId);
    if (r) c = mergeCatalogs(c, r);
    // Last layer: what the bank added, edited, switched or removed on the catalog page.
    c = applyCustomLayer(c, customRows(bankId));
    e = build(c);
    cache.set(bankId, e);
  }
  return e;
}

/** The catalog without the bank's own page edits (what "restore" goes back to). */
export function baseCatalog(bankId: string): IntentCatalog {
  const bank = rt().banks.find((b) => b.id === bankId);
  let c = seedCatalog({ id: bankId, name: bank?.name ?? bankId });
  const y = yamlOverlay(bankId);
  if (y) c = mergeCatalogs(c, y);
  const r = registered.get(bankId);
  if (r) c = mergeCatalogs(c, r);
  return c;
}

/**
 * Rebuild a bank's catalog now (after a page edit), off the call path: the
 * lexical index is ready before this returns, and the previous embedding index
 * keeps serving until the new one is built, so no utterance waits on an edit.
 */
export function rebuildCatalog(bankId: string) {
  const prev = cache.get(bankId);
  cache.delete(bankId);
  const e = getCatalogEntry(bankId);
  if (prev?.semantic && routerLlmAvailable()) {
    e.semantic = prev.semantic;
    const fresh: SemanticHolder = {};
    void ensureSemantic(fresh, [...e.byId.values()]).then((s) => {
      if (s && cache.get(bankId) === e) e.semantic = s;
    });
  }
  return e;
}

export function getCatalog(bankId: string) {
  return getCatalogEntry(bankId).catalog;
}

/** For banks deployed at runtime (Deployment Studio): overlays the compiled catalog on the seed. */
export function registerCatalog(bankId: string, catalog: IntentCatalog) {
  registered.set(bankId, IntentCatalogSchema.parse(catalog));
  cache.delete(bankId);
}

/** Drops a runtime-registered catalog and its built entry (Studio reset): the bank id starts clean. */
export function unregisterCatalog(bankId: string) {
  registered.delete(bankId);
  cache.delete(bankId);
}

/** Add/replace intents on top of whatever overlay the bank already has (ops teaching from handoff gaps). */
export function overlayCatalog(bankId: string, over: IntentCatalog) {
  const prev = registered.get(bankId);
  registered.set(bankId, IntentCatalogSchema.parse(prev ? mergeCatalogs(prev, over) : over));
  cache.delete(bankId);
}

/** In-memory dial (Studio deploys set modes with it). The catalog page persists through custom.ts. */
export function setIntentStatus(bankId: string, intentId: string, status: Intent['status']) {
  const e = getCatalogEntry(bankId);
  const it = e.byId.get(intentId);
  if (!it) throw new Error(`unknown intent ${intentId}`);
  it.status = status;
  for (const d of e.catalog.domains)
    for (const x of d.intents) if (x.id === intentId) x.status = status;
}

/** Route against a bank's live catalog, or against a candidate catalog object (Studio evaluates before registering). */
export function routeUtterance(target: string | IntentCatalog, text: string, k = 3) {
  const e = typeof target === 'string' ? getCatalogEntry(target) : builtFor(target);
  const t0 = performance.now();
  const hits = query(e.index, text, k);
  const ms = +(performance.now() - t0).toFixed(2);
  return {
    ms,
    hits: hits.map((h) => ({ ...h, intent: e.byId.get(h.intentId)! }))
  };
}

const EMBED_TIMEOUT_MS = Number(process.env.ROUTER_EMBED_TIMEOUT_MS ?? 1500);
const JUDGE_TIMEOUT_MS = Number(process.env.ROUTER_JUDGE_TIMEOUT_MS ?? 4000);

function cascadeDeps(
  e: Entry,
  opts?: { maxStage?: StageName; wait?: boolean | number }
): CascadeDeps {
  const llm = routerLlmAvailable();
  const intents = [...e.byId.values()];
  return {
    index: e.index,
    byId: e.byId,
    maxStage: opts?.maxStage,
    semantic: llm
      ? {
          async search(text) {
            // In a call the router never waits for the one-off index build; the eval and the UI do.
            const building = ensureSemantic(e, intents);
            const sem =
              e.semantic ??
              (opts?.wait === true
                ? await building
                : typeof opts?.wait === 'number'
                  ? await Promise.race([
                      building,
                      new Promise<null>((r) => setTimeout(() => r(null), opts.wait as number))
                    ])
                  : null);
            if (!sem) return null;
            return semanticSearch(sem, await embedQuery(text, EMBED_TIMEOUT_MS), 8);
          },
          note: () =>
            e.semanticError
              ? `Embedding index failed: ${e.semanticError}`
              : 'Embedding index is still being built (first minute after start).'
        }
      : undefined,
    judge: llm ? makeJudge(e.byId, JUDGE_TIMEOUT_MS) : undefined
  };
}

const entryOf = (target: string | IntentCatalog) =>
  typeof target === 'string' ? getCatalogEntry(target) : builtFor(target);

/** Gate + lexical only, synchronous: the part of the cascade that never leaves the process. */
export function routeFast(target: string | IntentCatalog, text: string): RouteDecision {
  return decideFast({ index: entryOf(target).index, byId: entryOf(target).byId }, text);
}

/** The full cascade: gate, lexical, semantic, small LLM, or abstain. */
export function routeDecision(
  target: string | IntentCatalog,
  text: string,
  opts?: { maxStage?: StageName; wait?: boolean | number }
): Promise<RouteDecision> {
  return routeCascade(cascadeDeps(entryOf(target), opts), text);
}

/** Start building the embedding index in the background (called when a call starts). */
export function warmRouter(bankId: string) {
  const e = getCatalogEntry(bankId);
  if (routerLlmAvailable()) return ensureSemantic(e, [...e.byId.values()]);
  return Promise.resolve(null);
}

const warm = globalThis as unknown as {
  __vbRouterKeepWarm?: ReturnType<typeof setInterval>;
};

/**
 * Boot hook: build (or load) every bank's embedding index, run one utterance
 * through all stages so model resolution and connections are done, and repeat
 * a cheap ping every few minutes so the first real utterance is never cold.
 */
export async function keepRouterWarm() {
  if (!routerLlmAvailable()) return;
  const ping = async () => {
    for (const b of rt().banks) {
      try {
        await warmRouter(b.id);
        // Unique text each time so the query-vector cache does not short-circuit the network path.
        await routeDecision(b.id, `isinma ${Date.now() % 100000} kredi notu`, {
          wait: true
        });
      } catch {
        /* next ping retries */
      }
    }
  };
  await ping();
  if (!warm.__vbRouterKeepWarm) {
    warm.__vbRouterKeepWarm = setInterval(() => void ping(), 4 * 60_000);
    warm.__vbRouterKeepWarm.unref?.();
  }
}

export function routerStatus(bankId: string) {
  const e = getCatalogEntry(bankId);
  return {
    ...routerModelState(),
    intents: e.byId.size,
    semanticReady: !!e.semantic,
    semanticVectors: e.semantic?.rows.length ?? 0,
    semanticError: e.semanticError ?? null,
    vectorCache
  };
}
