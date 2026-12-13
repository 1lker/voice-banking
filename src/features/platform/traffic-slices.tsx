'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { SliceRates, Snapshot } from './use-platform';

const SLICES: { key: 'people' | 'mix' | 'stress'; title: string; what: string }[] = [
  {
    key: 'people',
    title: 'People',
    what: 'Calls placed by a person (testers, demo callers).'
  },
  {
    key: 'mix',
    title: 'Production-like mix',
    what: 'Simulated callers drawn by a bank’s real call-reason volumes (89 CRM reason codes). Reasons the agent has no tool for are in the mix; a clean handoff is the right outcome there.'
  },
  {
    key: 'stress',
    title: 'Stress test',
    what: 'Adversarial simulated callers: abuse, fraud panic, prompt injection, social engineering. Many should end with a person.'
  }
];

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** KPIs per traffic slice, side by side, so a stress test never hides routine or real traffic. */
export function TrafficSlices({ metrics }: { metrics?: Snapshot['metrics'] }) {
  const s = metrics?.slices;
  return (
    <Card>
      <CardHeader>
        <CardTitle className='text-base'>Calls by traffic type</CardTitle>
        <CardDescription>
          Every call here really ran through the agent. Simulated callers are other AI agents
          phoning the same stack in the background; they are labelled and counted separately.
        </CardDescription>
      </CardHeader>
      <CardContent className='grid gap-3 md:grid-cols-3'>
        {SLICES.map(({ key, title, what }) => {
          const v = s?.[key];
          return (
            <div key={key} className='rounded-lg border p-4'>
              <div className='text-sm font-semibold'>{title}</div>
              <div className='mt-2 flex items-baseline gap-2'>
                <span className='text-2xl font-semibold tabular-nums'>
                  {v && v.calls ? pct(v.handoffRate) : '–'}
                </span>
                <span className='text-muted-foreground text-xs'>handed to a person</span>
              </div>
              <div className='text-muted-foreground mt-1 text-xs tabular-nums'>
                {v && v.calls
                  ? `${pct(v.resolutionRate)} resolved without a person${v.abandonedRate ? ` · ${pct(v.abandonedRate)} caller hung up` : ''} · ${v.calls} completed calls`
                  : 'No completed calls yet'}
              </div>
              {v && v.calls > 0 && (
                <dl className='mt-3 grid gap-1 border-t pt-3 text-xs tabular-nums'>
                  <ScopeRow label='Requests it covers' r={v.covered} />
                  <ScopeRow label='Not covered yet (no tool)' r={v.outOfScope} />
                  {v.unclassified.calls > 0 && (
                    <ScopeRow label='No request made (silence, abuse)' r={v.unclassified} />
                  )}
                </dl>
              )}
              <p className='text-muted-foreground mt-2 text-xs leading-snug'>{what}</p>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function ScopeRow({ label, r }: { label: string; r: SliceRates }) {
  return (
    <div className='flex items-baseline justify-between gap-2'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd>
        {r.calls ? (
          <>
            <span className='font-medium'>{pct(r.handoffRate)} handoff</span>
            <span className='text-muted-foreground'>
              {' '}
              · {pct(r.resolutionRate)} resolved · {r.calls}
            </span>
          </>
        ) : (
          <span className='text-muted-foreground'>–</span>
        )}
      </dd>
    </div>
  );
}
