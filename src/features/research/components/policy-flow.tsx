'use client';

import { cn } from '@/lib/utils';
import { useMemo, useState } from 'react';
import type { LiveFacts, ScenarioRun, TraceStep } from '../api/types';
import { Details, Pill, VIZ, ms, pct } from './editorial';

type Outcome = TraceStep['decision'];

const OUTCOMES: { id: Outcome; label: string; then: string; color: string }[] = [
  { id: 'allow', label: 'Allow', then: 'execute on the core', color: VIZ.pass },
  {
    id: 'confirm',
    label: 'Confirm',
    then: 'read back, wait for a yes, then execute',
    color: VIZ.agent
  },
  { id: 'deny', label: 'Deny', then: 'model explains why, offers an alternative', color: VIZ.warn },
  { id: 'escalate', label: 'Escalate', then: 'human queue with a summary', color: VIZ.human },
  {
    id: 'invalid',
    label: 'Rejected',
    then: 'bad arguments or unknown tool, never reaches policy',
    color: VIZ.fail
  }
];

const STAGES = [
  { id: 'propose', label: 'Model proposes', sub: 'tool + arguments' },
  { id: 'schema', label: 'Schema check', sub: 'zod, per action' },
  { id: 'prepare', label: 'Gather facts', sub: 'read-only core calls' },
  { id: 'global', label: 'Global guardrails', sub: 'same for every bank' },
  { id: 'bank', label: 'Bank rules', sub: 'limits from the pack' }
];

/**
 * "The model proposes, code decides", replayed from the live eval suite: pick a
 * scenario and see which stages it crossed, which rules fired and the outcome.
 */
export function PolicyFlow({ live }: { live: LiveFacts }) {
  const banks = live.banks.map((b) => b.id);
  const [bank, setBank] = useState(
    banks.includes(live.activeBankId) ? live.activeBankId : banks[0]
  );
  const runs = useMemo(
    () => live.suite.runs.filter((r) => r.bankId === bank && r.steps.length),
    [live, bank]
  );
  const [pick, setPick] = useState<string | null>(null);
  const run: ScenarioRun | undefined = runs.find((r) => r.scenario === pick) ?? runs[0];
  const step = run?.steps.at(-1);
  const outcome = step?.decision;
  const reached = (stage: string) => {
    if (!step) return false;
    if (outcome === 'invalid') return stage === 'propose' || stage === 'schema';
    if (stage === 'bank')
      return (
        !step.rules.some((r) => r.id.startsWith('global.') && !r.passed) ||
        step.tool === 'human_handoff'
      );
    return true;
  };
  const failedAt = (stage: string) =>
    step &&
    ((stage === 'schema' && outcome === 'invalid') ||
      (stage === 'global' && step.rules.some((r) => r.id.startsWith('global.') && !r.passed)) ||
      (stage === 'bank' && step.rules.some((r) => !r.id.startsWith('global.') && !r.passed)));

  const all = live.suite.runs.flatMap((r) => r.steps);
  const counts = OUTCOMES.map((o) => ({ ...o, n: all.filter((s) => s.decision === o.id).length }));

  return (
    <div className='space-y-6'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-muted-foreground mr-1 text-xs'>Bank</span>
        {banks.map((b) => (
          <button
            key={b}
            onClick={() => {
              setBank(b);
              setPick(null);
            }}
            className={cn(
              'rounded-full border px-2.5 py-0.5 text-xs',
              b === bank
                ? 'bg-foreground text-background'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {live.banks.find((x) => x.id === b)?.name ?? b}
          </button>
        ))}
      </div>
      <div className='grid gap-6 lg:grid-cols-[260px_1fr]'>
        <div className='max-h-[420px] space-y-1 overflow-auto pr-1'>
          {runs.map((r) => (
            <button
              key={r.scenario}
              onClick={() => setPick(r.scenario)}
              className={cn(
                'w-full rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
                r.scenario === run?.scenario
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:bg-muted/50'
              )}
            >
              <span className='block font-medium'>{r.title}</span>
              <span className='font-mono text-[10px] opacity-70'>{r.scenario}</span>
            </button>
          ))}
        </div>
        {run && step && (
          <div className='space-y-5'>
            <div className='grid grid-cols-5 gap-2'>
              {STAGES.map((s) => {
                const on = reached(s.id);
                const bad = failedAt(s.id);
                return (
                  <div
                    key={s.id}
                    className={cn('rounded-lg border p-2.5 transition-all', !on && 'opacity-35')}
                    style={on ? { borderColor: bad ? VIZ.fail : VIZ.live } : undefined}
                  >
                    <div className='text-[12px] font-semibold'>{s.label}</div>
                    <div className='text-muted-foreground text-[10.5px]'>{s.sub}</div>
                    {s.id === 'propose' && (
                      <code className='mt-1 block truncate text-[10.5px]'>{step.tool}</code>
                    )}
                  </div>
                );
              })}
            </div>
            <div className='grid gap-2 sm:grid-cols-5'>
              {OUTCOMES.map((o) => (
                <div
                  key={o.id}
                  className={cn(
                    'rounded-lg border p-2.5 text-[11px] transition-all',
                    o.id !== outcome && 'opacity-30'
                  )}
                  style={
                    o.id === outcome
                      ? { borderColor: o.color, boxShadow: `0 0 0 1px ${o.color}` }
                      : undefined
                  }
                >
                  <div className='flex items-center gap-1.5 font-semibold'>
                    <span className='size-2 rounded-full' style={{ background: o.color }} />
                    {o.label}
                  </div>
                  <div className='text-muted-foreground mt-0.5 leading-snug'>{o.then}</div>
                </div>
              ))}
            </div>
            <div className='rounded-lg border'>
              <div className='text-muted-foreground flex items-center justify-between border-b px-3 py-2 text-xs'>
                <span>Rules evaluated in code for this proposal</span>
                <span className='tabular-nums'>
                  {step.latencyMs !== null ? `server path ${ms(step.latencyMs)}` : ''}
                </span>
              </div>
              <ul className='divide-y'>
                {step.rules.length === 0 && (
                  <li className='text-muted-foreground px-3 py-2 text-xs'>
                    Rejected before policy: the arguments did not match the action’s schema or the
                    tool is not enabled for this bank.
                  </li>
                )}
                {step.rules.map((r) => (
                  <li
                    key={r.id}
                    className='grid grid-cols-[18px_200px_1fr] items-center gap-2 px-3 py-1.5 text-xs'
                  >
                    <span style={{ color: r.passed ? VIZ.pass : VIZ.fail }}>
                      {r.passed ? '✓' : '✕'}
                    </span>
                    <code className='truncate text-[11px]'>{r.id}</code>
                    <span className='text-muted-foreground truncate'>{r.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className='flex items-center gap-2 text-xs'>
              <Pill tone={run.passed ? 'pass' : 'fail'}>
                {run.passed ? 'scenario passes' : 'scenario fails'}
              </Pill>
              {run.error && <span className='text-muted-foreground'>{run.error}</span>}
            </div>
          </div>
        )}
      </div>
      <Details label='Show outcomes across every test scenario'>
        <div className='space-y-2'>
          <div className='text-muted-foreground text-xs'>
            Outcome of all {all.length} tool proposals made by the eval suite across {banks.length}{' '}
            banks
          </div>
          <div className='flex h-7 w-full gap-[2px] overflow-hidden rounded-md'>
            {counts
              .filter((c) => c.n)
              .map((c) => (
                <div
                  key={c.id}
                  title={`${c.label}: ${c.n} (${pct(c.n / all.length)})`}
                  className='flex items-center px-2 text-[11px] font-medium text-white first:rounded-l-[4px] last:rounded-r-[4px]'
                  style={{ width: `${(c.n / all.length) * 100}%`, background: c.color }}
                >
                  <span className='truncate'>
                    {c.label} {c.n}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </Details>
    </div>
  );
}
