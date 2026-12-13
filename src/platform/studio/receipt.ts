import 'server-only';
import { getCatalog } from '../catalog/loader';
import { allIntents } from '../catalog/schema';
import type { BankPack, DeploymentReceipt, EvalReport, RolloutMode, StudioEvent } from './types';

const HUMAN: Partial<Record<StudioEvent['type'], (e: StudioEvent) => string>> = {
  compile_started: () => 'Started compile on the sources',
  evaluate_started: () => 'Ran evals and shadow replay',
  deployed: () => 'Approved deploy',
  rollout: (e) => `Set ${e.data?.intent ?? 'intent'} to ${e.data?.mode ?? '?'}`
};

const count = (modes: RolloutMode[]) =>
  modes.reduce<Record<RolloutMode, number>>((a, m) => ((a[m] += 1), a), {
    live: 0,
    shadow: 0,
    off: 0
  });

/** Pairs each start event with the next end event and sums the gaps. */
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

export function buildReceipt(
  pack: BankPack,
  report: EvalReport | null,
  log: StudioEvent[],
  rollout: Record<string, RolloutMode>
): DeploymentReceipt {
  const start = log.find((e) => e.type === 'compile_started')?.at ?? null;
  const liveIdx = log.findLastIndex((e) => e.type === 'deployed');
  const live = liveIdx >= 0 ? log[liveIdx].at : null;
  const upToLive = liveIdx >= 0 ? log.slice(0, liveIdx + 1) : [];
  const firstLive = log
    .slice(liveIdx + 1)
    .find((e) => e.type === 'rollout' && e.data?.mode === 'live');

  const catalog = allIntents(getCatalog(pack.config.id));
  const shadowCases = report?.shadowCases ?? [];

  return {
    sourcesToLiveMs: start !== null && live !== null ? live - start : null,
    machineMs:
      busyMs(upToLive, 'compile_started', 'compiled') +
      busyMs(upToLive, 'evaluate_started', 'evaluated'),
    firstIntentLiveMs: start !== null && firstLive ? firstLive.at - start : null,
    decisions: log.flatMap((e, i) => {
      const label = HUMAN[e.type]?.(e);
      return label ? [{ label, atMs: e.at - (start ?? e.at), afterLive: i > liveIdx }] : [];
    }),
    inheritance: {
      total: catalog.length,
      core: catalog.filter((i) => i.source === 'shipped').length,
      taxonomy: catalog.filter((i) => i.source === 'seed').length,
      bank: catalog.filter((i) => i.source === 'compiled').length,
      citedPolicyValues: pack.studio.citations.length
    },
    evals: report
      ? {
          suite: report.suite,
          shadow: {
            agree: shadowCases.filter((c) => c.agree).length,
            total: shadowCases.length,
            humanDeviations: shadowCases.filter((c) => c.humanDeviation).length
          },
          catalog: report.catalog
            ? {
                passed: report.catalog.compiledEvals.passed,
                total: report.catalog.compiledEvals.total,
                top1: report.catalog.top1
              }
            : null,
          recommendedLive: report.intents.filter((i) => i.recommendation === 'live').length,
          capabilities: report.intents.length
        }
      : null,
    capabilities: count(Object.values(rollout)),
    catalogIntents: count(catalog.map((i) => i.status))
  };
}
