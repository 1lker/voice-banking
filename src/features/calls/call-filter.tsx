'use client';

import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { CallRecord } from '@/platform/runtime/types';
import { useEffect, useState } from 'react';

export type Who = 'people' | 'all';

/** People by default, so a presenter's own call is never buried under background simulated callers. */
export function useWho(): [Who, (w: Who) => void] {
  const [who, setWho] = useState<Who>('people');
  useEffect(() => {
    const saved = window.localStorage.getItem('calls.who');
    if (saved === 'all') setWho('all');
  }, []);
  return [
    who,
    (w) => {
      window.localStorage.setItem('calls.who', w);
      setWho(w);
    }
  ];
}

export function WhoToggle({ who, onChange }: { who: Who; onChange: (w: Who) => void }) {
  return (
    <div className='bg-muted inline-flex rounded-md p-0.5 text-xs'>
      {(
        [
          ['people', 'People'],
          ['all', 'People + simulated']
        ] as const
      ).map(([k, label]) => (
        <button
          key={k}
          type='button'
          onClick={() => onChange(k)}
          className={cn(
            'rounded px-2 py-1 font-medium',
            who === k ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Live calls from people first, then the most recent call from a person, then everything else
 * newest first. The pinned ids are returned so the row can say why it is on top.
 */
export function orderCalls(calls: CallRecord[]): { calls: CallRecord[]; pinned: Set<string> } {
  const byNewest = [...calls].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const people = byNewest.filter((c) => !c.simulated);
  const live = people.filter((c) => !c.endedAt);
  const top = live.length ? live : people.slice(0, 1);
  const pinned = new Set(top.map((c) => c.id));
  return { calls: [...top, ...byNewest.filter((c) => !pinned.has(c.id))], pinned };
}

/** The row's name: the account holder for a person, the reason or persona for a simulated caller. */
export function callerName(c: CallRecord) {
  return c.simulated ? (c.simPersona ?? 'Simulated caller') : c.customerName;
}

export function SimBadge({ c }: { c: CallRecord }) {
  if (!c.simulated) return null;
  return (
    <Badge variant='outline' className='shrink-0 text-[10px]'>
      {c.simSlice === 'mix' ? 'simulated · routine mix' : 'simulated · stress test'}
    </Badge>
  );
}
