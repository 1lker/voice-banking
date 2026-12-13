import type { Intent, IntentCatalog } from './schema';

/**
 * The bank's own edits to its catalog, made on the Intent catalog page: intents
 * it added, platform intents it edited, switched or removed. Kept as one row per
 * (bank, intent) and applied as the last layer over seed + YAML + compiled, so
 * the platform taxonomy is never rewritten and every edit can be undone.
 *
 * This file is pure (state + merge); persistence and the go-live gate live in custom.ts.
 */

type L = { tr?: string; en?: string };

export interface GoLiveCheck {
  say: string;
  /** Where the fast router sends it with this intent in the catalog. */
  got: string | null;
  ok: boolean;
}
export interface GoLiveGate {
  at: string;
  passed: boolean;
  /** Each example phrase must route to this intent. */
  examples: GoLiveCheck[];
  /** Examples of live intents that would start landing on this intent. */
  stolen: { say: string; from: string }[];
  problems: string[];
  /** The gate is bound to the definition it ran on; an edit invalidates it. */
  hash: string;
}

export interface CustomRow {
  bankId: string;
  intentId: string;
  /** True when the bank created the intent (it is not in the platform or compiled catalog). */
  added: boolean;
  /** Full definition: an added intent, or the bank's edit of an existing one. */
  intent?: Intent;
  domain?: string;
  domainLabel?: L;
  /** Dial override for an intent whose definition was not edited. */
  status?: Intent['status'];
  removed?: boolean;
  by: string;
  createdAt: string;
  updatedAt: string;
  gate?: GoLiveGate;
  approval?: { by: string; at: string; note?: string; hash: string };
}

const g = globalThis as unknown as {
  __vbCustomIntents?: Map<string, Map<string, CustomRow>>;
};
const all = (): Map<string, Map<string, CustomRow>> => (g.__vbCustomIntents ??= new Map());

export function customRows(bankId: string): CustomRow[] {
  return [...(all().get(bankId)?.values() ?? [])];
}
export function customRow(bankId: string, intentId: string): CustomRow | undefined {
  return all().get(bankId)?.get(intentId);
}
export function putCustomRow(row: CustomRow) {
  let m = all().get(row.bankId);
  if (!m) all().set(row.bankId, (m = new Map()));
  m.set(row.intentId, row);
}
export function dropCustomRow(bankId: string, intentId: string) {
  return all().get(bankId)?.delete(intentId) ?? false;
}
export function customBanks() {
  return [...all().keys()];
}

/** Applies the bank's rows on top of a catalog. Returns the same object when there is nothing to apply. */
export function applyCustomLayer(base: IntentCatalog, rows: CustomRow[]): IntentCatalog {
  if (!rows.length) return base;
  const domains = base.domains.map((d) => ({ ...d, intents: [...d.intents] }));
  for (const r of rows) {
    if (r.removed || r.intent) {
      const home = domains.find((d) => d.intents.some((x) => x.id === r.intentId));
      for (const d of domains) d.intents = d.intents.filter((x) => x.id !== r.intentId);
      if (r.removed || !r.intent) continue;
      const domainId = r.domain ?? home?.id ?? 'custom';
      let d = domains.find((x) => x.id === domainId);
      if (!d)
        domains.push(
          (d = {
            id: domainId,
            label: r.domainLabel ?? { tr: domainId, en: domainId },
            intents: []
          })
        );
      d.intents.push({ ...r.intent });
    } else if (r.status) {
      for (const d of domains)
        d.intents = d.intents.map((x) => (x.id === r.intentId ? { ...x, status: r.status! } : x));
    }
  }
  return { ...base, domains: domains.filter((d) => d.intents.length > 0) };
}
