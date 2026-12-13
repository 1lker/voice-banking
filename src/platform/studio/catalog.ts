import 'server-only';
import { mergeCatalogs, routeUtterance } from '../catalog/loader';
import { routingAccuracy } from '../catalog/router';
import {
  allIntents,
  CAPABILITIES,
  IntentCatalogSchema,
  type IntentCatalog
} from '../catalog/schema';
import { seedCatalog } from '../catalog/seed';
import { compileCatalogOverlay } from './catalog-overlay';
import { INTENT_KEYS } from './types';
import type { BankPack, CatalogStats, Coverage, Disposition, EvalReport, Materials } from './types';

/** Compiled layer as a catalog in the platform schema. */
export function compileCatalog(m: Materials, pack: BankPack): IntentCatalog {
  const domains = compileCatalogOverlay(m, pack);
  return IntentCatalogSchema.parse({
    bankId: pack.config.id,
    version: 1,
    domains: domains.map((d) => ({
      id: d.id,
      label: d.label,
      intents: d.intents.map(({ evidence: _e, ...i }) => i)
    }))
  });
}

/** Seed taxonomy specialised by the compiled layer: what the bank's agent will route over. */
const candidates = new WeakMap<object, IntentCatalog>();
export function candidateCatalog(pack: BankPack): IntentCatalog {
  const key = pack.studio.catalog ?? pack.config;
  const hit = candidates.get(key);
  if (hit) return hit;
  const full = buildCandidate(pack);
  candidates.set(key, full);
  return full;
}
function buildCandidate(pack: BankPack): IntentCatalog {
  const seed = seedCatalog({ id: pack.config.id, name: pack.config.name });
  return pack.studio.catalog ? mergeCatalogs(seed, pack.studio.catalog) : seed;
}

export function catalogStats(full: IntentCatalog): CatalogStats {
  const all = allIntents(full);
  const count = (xs: typeof all) =>
    xs.reduce<Record<string, number>>(
      (a, i) => ((a[i.capability] = (a[i.capability] ?? 0) + 1), a),
      {}
    );
  return {
    total: all.length,
    compiled: all.filter((i) => i.source === 'compiled').length,
    seed: all.filter((i) => i.source !== 'compiled').length,
    domains: full.domains
      .map((d) => ({
        id: d.id,
        label: d.label,
        total: d.intents.length,
        compiled: d.intents.filter((i) => i.source === 'compiled').length,
        byCapability: count(d.intents.map((i) => ({ ...i, domain: d.id })))
      }))
      .sort((a, b) => b.compiled - a.compiled || b.total - a.total),
    byCapability: count(all),
    faqAnswers: all.filter((i) => i.source === 'compiled' && i.capability === 'faq' && i.answer)
      .length,
    evalCases: all.reduce((n, i) => n + (i.evals?.length ?? 0), 0)
  };
}

/** Routing accuracy over the whole catalog + every compiled intent's own eval cases. */
export function evaluateCatalog(pack: BankPack): NonNullable<EvalReport['catalog']> {
  const full = candidateCatalog(pack);
  const acc = routingAccuracy(full);
  const failures: { say: string; expect: string; got: string }[] = [];
  let passed = 0;
  let total = 0;
  for (const it of allIntents(full).filter((i) => i.source === 'compiled')) {
    for (const e of it.evals ?? []) {
      total++;
      const hits = routeUtterance(full, e.say, 3).hits.map((h) => h.intentId);
      if (hits.includes(e.expect.intent ?? it.id)) passed++;
      else failures.push({ say: e.say, expect: it.id, got: hits[0] ?? '' });
    }
  }
  return {
    intents: acc.n,
    top1: acc.top1,
    top3: acc.top3,
    avgQueryMs: acc.avgQueryMs,
    compiledEvals: { passed, total, failures: failures.slice(0, 20) }
  };
}

/** Platform capabilities the voice agent can serve on the call (not a handoff). */
const SERVED = new Set<string>(
  CAPABILITIES.filter((c) => c !== 'handoff' && c !== 'human_handoff')
);
/** Servicing capabilities beyond the six the Studio mines intents for. */
export const SERVICING: string[] = CAPABILITIES.filter(
  (c) => !(INTENT_KEYS as readonly string[]).includes(c) && c !== 'faq' && c !== 'handoff'
);

/**
 * Share of the bank's call volume the compiled capabilities can serve: each CRM
 * call reason is routed over the bank's catalog by its own label.
 */
export function computeCoverage(pack: BankPack, dispositions: Disposition[]): Coverage {
  const full = candidateCatalog(pack);
  const reasons = dispositions.map((d) => {
    const top =
      routeUtterance(full, d.label.tr, 1).hits[0] ?? routeUtterance(full, d.label.en, 1).hits[0];
    const capability = top?.intent.capability ?? null;
    return {
      code: d.code,
      label: d.label,
      monthlyVolume: d.monthlyVolume,
      intentId: top?.intentId ?? null,
      capability,
      automatable:
        !!capability &&
        SERVED.has(capability) &&
        (capability === 'faq' || !!pack.config.actions[capability])
    };
  });
  const totalMonthly = reasons.reduce((n, r) => n + r.monthlyVolume, 0);
  const automatableMonthly = reasons
    .filter((r) => r.automatable)
    .reduce((n, r) => n + r.monthlyVolume, 0);
  return {
    totalMonthly,
    automatableMonthly,
    pct: totalMonthly ? automatableMonthly / totalMonthly : 0,
    reasons: reasons.sort((a, b) => b.monthlyVolume - a.monthlyVolume)
  };
}
