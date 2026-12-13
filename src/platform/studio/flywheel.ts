import 'server-only';
import { allIntents } from '../catalog/schema';
import { candidateCatalog } from './catalog';
import {
  FLY_CATEGORIES,
  type ApprovedTemplate,
  type DeploymentRecord,
  type DeploymentSummary,
  type FlyCategory,
  type FlyOrigin,
  type FlywheelView,
  type PackTemplate,
  type TraceItem
} from './flywheel-types';
import type {
  BankPack,
  EvalReport,
  Scenario,
  ScenarioPrecedent,
  Signoff,
  StudioEvent
} from './types';

/**
 * The deployment flywheel, measured. Nothing here is a constant: every count comes from the
 * compiled pack, the scenario reviews, the event log of the run and the ledger of earlier runs.
 */

export interface RunState {
  pack: BankPack;
  engine: string | null;
  report: EvalReport | null;
  scenarios: Scenario[];
  signoffs: Record<string, Signoff>;
  log: StudioEvent[];
  deployed: boolean;
}

/** Latest live record per bank, oldest bank first. */
export function latestPerBank(ledger: DeploymentRecord[]): DeploymentRecord[] {
  const by = new Map<string, DeploymentRecord>();
  for (const r of ledger) {
    if (r.status !== 'live') continue;
    const have = by.get(r.bankId);
    if (!have || (have.deployedAt ?? '') < (r.deployedAt ?? '')) by.set(r.bankId, r);
  }
  return [...by.values()].sort((a, b) => (a.deployedAt ?? '').localeCompare(b.deployedAt ?? ''));
}

/** When each bank first went live through the Studio: this fixes the order of the flywheel. */
export function firstLive(ledger: DeploymentRecord[]) {
  const first = new Map<string, string>();
  for (const r of ledger)
    if (r.status === 'live' && r.deployedAt && (first.get(r.bankId) ?? '~') > r.deployedAt)
      first.set(r.bankId, r.deployedAt);
  return first;
}

/**
 * The banks a run can inherit from: those that first went live before this bank did (latest
 * record of each). Re-running bank #1 after bank #2 therefore keeps #1 as the baseline, and a
 * rehearsal gives the same answer as the run it repeats. `before` is this run's own go-live,
 * used when the bank has no earlier run.
 */
export function earlierBanks(ledger: DeploymentRecord[], bankId: string, before?: string | null) {
  const first = firstLive(ledger);
  const mine = first.get(bankId) ?? before ?? '~';
  return latestPerBank(
    ledger.filter((r) => r.bankId !== bankId && (first.get(r.bankId) ?? '~') < mine)
  );
}

/** The shared pack of a market: every template a test team there approved, first approval wins. */
export function marketPack(ledger: DeploymentRecord[], market: string | null): PackTemplate[] {
  const out = new Map<string, PackTemplate>();
  const live = ledger
    .filter((r) => r.status === 'live' && (!market || r.market === market))
    .sort((a, b) => (a.deployedAt ?? '').localeCompare(b.deployedAt ?? ''));
  for (const r of live)
    for (const t of r.templates)
      if (!out.has(t.key))
        out.set(t.key, {
          ...t,
          bankId: r.bankId,
          bankName: r.bankName,
          deploymentId: r.id
        });
  return [...out.values()];
}

/**
 * Marks generated scenarios whose template a test team in the same market already approved
 * (with the same expected decision) as approved by precedent. They still run against this
 * bank's pack, and the bank can reject any of them or withhold the intent sign-off.
 */
export function inheritApprovals(
  scenarios: Scenario[],
  pack: PackTemplate[]
): { scenarios: Scenario[]; inherited: number } {
  const by = new Map(pack.map((t) => [t.key, t]));
  let inherited = 0;
  const out = scenarios.map((s) => {
    const t = s.origin === 'generated' && s.template ? by.get(s.template) : undefined;
    if (!t || t.expected !== s.expected) return s;
    inherited += 1;
    const from: ScenarioPrecedent = {
      bankId: t.bankId,
      bankName: t.bankName,
      deploymentId: t.deploymentId,
      reviewer: t.reviewer,
      at: t.at
    };
    return {
      ...s,
      inherited: from,
      review: {
        status: 'approved' as const,
        reviewer: `${t.reviewer ?? 'Bank QA'} · ${t.bankName}`,
        comment: `Approved at ${t.bankName}; values re-derived from this bank's policy.`,
        at: t.at
      }
    };
  });
  return { scenarios: out, inherited };
}

/** Flattens the policy into `path -> value` leaves (array elements become their own leaf). */
export function policyLeaves(pack: BankPack): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (v: unknown, path: string) => {
    if (Array.isArray(v)) for (const x of v) out[`${path}[${String(x)}]`] = 'yes';
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
    else if (v !== undefined && v !== null) out[path] = String(v);
  };
  walk(pack.config.policy, 'policy');
  for (const f of pack.config.fees) out[`fees[${f.code}].waivable`] = String(f.waivable);
  return out;
}

export function adapterRules(pack: BankPack): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [entity, e] of Object.entries(pack.studio.adapterMapping.entities ?? {}))
    for (const [field, rule] of Object.entries((e as { fields: Record<string, unknown> }).fields))
      out[`${entity}.${field}`] = JSON.stringify(rule);
  return out;
}

const HUMAN_STEPS: StudioEvent['type'][] = ['compile_started', 'evaluate_started', 'deployed'];

function busyMs(log: StudioEvent[], start: StudioEvent['type'], end: StudioEvent['type']) {
  let open: number | null = null;
  let ms = 0;
  for (const e of log) {
    if (e.type === start) open = e.at;
    else if (e.type === end && open !== null) {
      ms += e.at - open;
      open = null;
    }
  }
  return ms;
}

const zero = (): Record<FlyOrigin, number> => ({
  core: 0,
  market: 0,
  bank: 0,
  new: 0
});

/** Measures one run against the banks that were live before it. */
export function buildRecord(run: RunState, ledger: DeploymentRecord[]): DeploymentRecord {
  const { pack, log } = run;
  const bankId = pack.config.id;
  const market = pack.config.country;
  const start = log.find((e) => e.type === 'compile_started')?.at ?? null;
  const liveIdx = run.deployed ? log.findLastIndex((e) => e.type === 'deployed') : -1;
  const liveAt = liveIdx >= 0 ? log[liveIdx].at : null;
  const upToLive = liveIdx >= 0 ? log.slice(0, liveIdx + 1) : log;
  const deployedAt = liveAt !== null ? new Date(liveAt).toISOString() : null;

  const earlier = earlierBanks(ledger, bankId, deployedAt);
  const sameMarket = earlier.filter((r) => r.market === market);
  const items: TraceItem[] = [];
  const counts = Object.fromEntries(FLY_CATEGORIES.map((c) => [c, zero()])) as Record<
    FlyCategory,
    Record<FlyOrigin, number>
  >;
  const push = (i: TraceItem) => {
    counts[i.category][i.origin] += 1;
    items.push(i);
  };

  // Intents: the platform catalog is shared by every bank; the compiled layer is this bank's.
  const catalog = allIntents(candidateCatalog(pack));
  for (const it of catalog) {
    if (it.source !== 'compiled') {
      counts.intents.core += 1;
      continue;
    }
    push({
      category: 'intents',
      key: it.id,
      label: it.label.en ?? it.label.tr ?? it.id,
      origin: 'new',
      from: {
        source: `${pack.config.name} sources`,
        ref: it.sourceCalls?.length ? it.sourceCalls.slice(0, 3).join(', ') : it.capability
      }
    });
  }

  // Policy values: each is read from this bank's documents. A value that an earlier bank in the
  // market already runs with has a precedent; the rest must be checked against their citation.
  const leaves = policyLeaves(pack);
  for (const [path, value] of Object.entries(leaves)) {
    const prior = sameMarket.find((r) => r.policyValues[path] === value);
    const cite = pack.studio.citations.find((c) => path.startsWith(c.field));
    push({
      category: 'policies',
      key: path,
      label: path,
      value,
      origin: prior ? 'market' : 'new',
      from: prior
        ? {
            source: `Same value live at ${prior.bankName}`,
            bankId: prior.bankId,
            deploymentId: prior.id,
            at: prior.deployedAt ?? undefined,
            ref: cite?.source
          }
        : { source: `${pack.config.name} documents`, ref: cite?.source }
    });
  }

  // Scenarios: inherited approvals come through the market pack; the rest is this bank's work.
  const usable = run.scenarios;
  const generated = usable.filter((s) => s.origin === 'generated');
  const own = generated.filter((s) => !s.inherited);
  for (const s of usable) {
    const label = `${s.id} · ${s.intent} → ${s.expected}${s.rule ? ` (${s.rule})` : ''}`;
    if (s.inherited)
      push({
        category: 'scenarios',
        key: s.template ?? s.id,
        label,
        origin: 'market',
        from: {
          source: `${market} market pack, approved at ${s.inherited.bankName}`,
          bankId: s.inherited.bankId,
          deploymentId: s.inherited.deploymentId,
          reviewer: s.inherited.reviewer,
          at: s.inherited.at
        }
      });
    else
      push({
        category: 'scenarios',
        key: s.template ?? s.id,
        label,
        origin: 'new',
        from:
          s.origin === 'bank'
            ? {
                source: `${pack.config.name} test team's own case`,
                ref: s.sources[0]
              }
            : {
                source:
                  s.review.status === 'pending'
                    ? 'Generated from the sources, waiting for review'
                    : `Generated from the sources, reviewed by ${pack.config.name}`,
                reviewer: s.review.status === 'pending' ? undefined : s.review.reviewer,
                at: s.review.at,
                ref: s.sources.join(', ')
              }
      });
  }

  // Evals: the platform suite runs unchanged on every bank; compiled-intent evals are new.
  if (run.report) {
    counts.evals.core = run.report.suite.total;
    items.push({
      category: 'evals',
      key: 'suite',
      label: `Platform eval suite, ${run.report.suite.total} cases run on this pack`,
      origin: 'core',
      from: { source: 'Platform core', ref: 'src/platform/evals/suite.ts' }
    });
    const ce = run.report.catalog?.compiledEvals.total ?? 0;
    if (ce) {
      counts.evals.new = ce;
      items.push({
        category: 'evals',
        key: 'compiled-intents',
        label: `Routing evals for the compiled intents, ${ce} cases`,
        origin: 'new',
        from: { source: `${pack.config.name} sources` }
      });
    }
  }

  // Adapter mapping: written for this bank's core API and self-tested on its sandbox. A rule
  // identical to one already running at an earlier bank is counted as proven there.
  const rules = adapterRules(pack);
  for (const [path, rule] of Object.entries(rules)) {
    const prior = earlier.find((r) => r.adapterRules[path] === rule);
    push({
      category: 'adapter',
      key: path,
      label: path,
      value: rule,
      origin: prior ? 'bank' : 'new',
      from: prior
        ? {
            source: `Identical rule live at ${prior.bankName}`,
            bankId: prior.bankId,
            deploymentId: prior.id,
            at: prior.deployedAt ?? undefined
          }
        : {
            source: `${pack.config.name} core API`,
            ref: pack.studio.adapterMapping.sandbox
          }
    });
  }

  // Contribution to the market pack: templates this bank's test team approved first.
  const known = new Set(marketPack(earlier, market).map((t) => t.key));
  const templates: ApprovedTemplate[] = [];
  for (const s of own) {
    if (!s.template || known.has(s.template)) continue;
    if (s.review.status !== 'approved' && s.review.status !== 'edited') continue;
    known.add(s.template);
    templates.push({
      key: s.template,
      intent: s.intent,
      rule: s.rule,
      expected: s.expected,
      says: s.says,
      reviewer: s.review.reviewer,
      at: s.review.at
    });
  }

  const reviewers = new Set<string>();
  for (const s of own)
    if (s.review.status !== 'pending' && s.review.reviewer) reviewers.add(s.review.reviewer);
  for (const so of Object.values(run.signoffs)) reviewers.add(so.reviewer);

  return {
    id: `${bankId}:${start ?? liveAt ?? 0}`,
    bankId,
    bankName: pack.config.name,
    market,
    status: run.deployed ? 'live' : 'draft',
    startedAt: start !== null ? new Date(start).toISOString() : null,
    deployedAt,
    updatedAt: new Date().toISOString(),
    engine: run.engine,
    version: process.env.K_REVISION ?? process.env.GIT_SHA ?? undefined,
    time: {
      sourcesToLiveMs: start !== null && liveAt !== null ? liveAt - start : null,
      machineMs:
        busyMs(upToLive, 'compile_started', 'compiled') +
        busyMs(upToLive, 'evaluate_started', 'evaluated')
    },
    human: {
      operatorDecisions: upToLive.filter((e) => HUMAN_STEPS.includes(e.type)).length,
      scenariosToReview: own.length,
      scenariosReviewed: own.filter((s) => s.review.status !== 'pending').length,
      scenariosInherited: generated.length - own.length,
      scenariosFromBank: usable.length - generated.length,
      signoffs: Object.keys(run.signoffs).length,
      policyValuesToVerify: counts.policies.new,
      policyValuesWithPrecedent: counts.policies.market,
      reviewers: [...reviewers]
    },
    counts,
    items,
    templates,
    policyValues: leaves,
    adapterRules: rules,
    evals: run.report ? run.report.suite : null
  };
}

function summarise(
  r: DeploymentRecord,
  n: number,
  packSizeAfter: number,
  earlierRuns: number
): DeploymentSummary {
  const { items: _i, policyValues: _p, adapterRules: _a, templates, ...rest } = r;
  return {
    ...rest,
    n,
    contributed: templates.length,
    packSizeAfter,
    earlierRuns
  };
}

/** The curve and the current bank's standing, from the ledger plus the Studio's live state. */
export function flywheelView(
  ledger: DeploymentRecord[],
  run: RunState | null,
  persisted: boolean
): FlywheelView {
  const current = run ? buildRecord(run, ledger) : null;
  // The current bank's row is its live state; a draft only shows next to the banks already live.
  const others = current ? ledger.filter((r) => r.bankId !== current.bankId) : ledger;
  const withCurrent = current?.status === 'live' ? [...others, current] : others;
  // Banks are numbered by when they first went live, whatever was re-run later.
  const first = firstLive(ledger);
  const order = (r: DeploymentRecord) => first.get(r.bankId) ?? r.deployedAt ?? '~';
  const rows = latestPerBank(withCurrent).sort((a, b) => order(a).localeCompare(order(b)));
  const all = current && current.status === 'draft' ? [...rows, current] : rows;
  const seen: DeploymentRecord[] = [];
  const deployments = all.map((r, i) => {
    seen.push({ ...r, status: 'live' });
    return summarise(
      r,
      i + 1,
      marketPack(seen, r.market).length,
      ledger.filter((x) => x.bankId === r.bankId && x.id !== r.id && x.status === 'live').length
    );
  });
  const market = current?.market ?? null;
  return {
    current,
    currentN: current ? (deployments.find((d) => d.id === current.id)?.n ?? null) : null,
    deployments,
    marketPack: {
      market,
      templates: marketPack(latestPerBank(withCurrent), market)
    },
    persisted
  };
}
