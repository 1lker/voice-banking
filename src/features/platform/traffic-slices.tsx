'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { Snapshot } from './use-platform';

type Slice = { calls: number; resolutionRate: number; handoffRate: number };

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
          const v: Slice | undefined = s?.[key];
          return (
            <div key={key} className='rounded-lg border p-4'>
              <div className='text-sm font-semibold'>{title}</div>
              <div className='mt-2 flex items-baseline gap-2'>
                <span className='text-2xl font-semibold tabular-nums'>
                  {v && v.calls ? pct(v.resolutionRate) : '–'}
                </span>
                <span className='text-muted-foreground text-xs'>resolved without a person</span>
              </div>
              <div className='text-muted-foreground mt-1 text-xs tabular-nums'>
                {v && v.calls
                  ? `${v.calls} completed calls · ${pct(v.handoffRate)} handed to a person`
                  : 'No completed calls yet'}
              </div>
              <p className='text-muted-foreground mt-2 text-xs leading-snug'>{what}</p>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
