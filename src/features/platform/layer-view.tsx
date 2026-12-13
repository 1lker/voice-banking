'use client';

import { cn } from '@/lib/utils';
import type { PlatformEvent } from '@/platform/runtime/types';
import { useEffect, useState } from 'react';
import { LAYERS } from './layers';
import { useEvents } from './use-platform';

/** Live stack: each layer lights up when an event passes through it. */
export function LayerView({ callId, compact }: { callId?: string; compact?: boolean }) {
  const [hot, setHot] = useState<Record<string, { at: number; label: string }>>({});
  const [, tick] = useState(0);
  useEvents((e: PlatformEvent) => {
    if (!e.layer || (callId && e.callId && e.callId !== callId)) return;
    const label = String(
      (e.data as any)?.name ??
        (e.data as any)?.decision ??
        (e.data as any)?.op ??
        (e.data as any)?.provider ??
        e.type
    );
    setHot((h) => ({ ...h, [e.layer!]: { at: Date.now(), label } }));
  });
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 300);
    return () => clearInterval(t);
  }, []);
  return (
    <div className='flex flex-col gap-1.5'>
      {LAYERS.map((l) => {
        const h = hot[l.id];
        const active = h && Date.now() - h.at < 2500;
        return (
          <div
            key={l.id}
            className={cn(
              'flex items-center gap-3 rounded-lg border px-3 py-2 transition-all duration-300',
              active ? 'border-[#2EC4B6] bg-[#2EC4B6]/10 shadow-[0_0_0_1px_#2EC4B6]' : 'bg-card'
            )}
          >
            <div
              className={cn(
                'size-2 shrink-0 rounded-full',
                active ? 'animate-pulse bg-[#2EC4B6]' : 'bg-muted-foreground/30'
              )}
            />
            <div className='min-w-0 flex-1'>
              <div className='text-sm font-medium'>{l.name}</div>
              {!compact && <div className='text-muted-foreground truncate text-xs'>{l.what}</div>}
            </div>
            {h && (
              <code
                className={cn(
                  'text-muted-foreground max-w-40 truncate text-[11px]',
                  active && 'text-foreground'
                )}
              >
                {h.label}
              </code>
            )}
          </div>
        );
      })}
    </div>
  );
}
