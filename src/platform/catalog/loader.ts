import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { rt } from '../runtime/state';
import { buildIndex, query, routingAccuracy, type RouterIndex } from './router';
import { allIntents, IntentCatalogSchema, type Intent, type IntentCatalog } from './schema';
import { seedCatalog } from './seed';

const BANKS_DIR = process.env.BANKS_DIR ?? path.join(process.cwd(), 'banks');

interface Entry {
  catalog: IntentCatalog;
  index: RouterIndex;
  byId: Map<string, Intent & { domain: string }>;
  accuracy?: ReturnType<typeof routingAccuracy>;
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
    e = build(c);
    cache.set(bankId, e);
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
  const e = typeof target === 'string' ? getCatalogEntry(target) : build(target);
  const t0 = performance.now();
  const hits = query(e.index, text, k);
  const ms = +(performance.now() - t0).toFixed(2);
  return { ms, hits: hits.map((h) => ({ ...h, intent: e.byId.get(h.intentId)! })) };
}

/** Held-out routing accuracy, computed once per catalog build (it runs ~1000 queries, so never per request). */
export function getRoutingAccuracy(bankId: string) {
  const e = getCatalogEntry(bankId);
  return (e.accuracy ??= routingAccuracy(e.catalog));
}
