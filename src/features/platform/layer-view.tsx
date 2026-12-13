'use client';

import { cn } from '@/lib/utils';
import type { Layer, PlatformEvent } from '@/platform/runtime/types';
import { useEffect, useState } from 'react';
import { useEvents } from './use-platform';

export const LAYERS: { id: Layer; name: string; what: string; perBank: string }[] = [
  {
    id: 'channel',
    name: 'Channel',
    what: 'Web push-to-talk, phone (SIP later), app',
    perBank: 'Which channels are on'
  },
  {
    id: 'voice',
    name: 'Voice model',
    what: 'Speech-to-speech over WebRTC, swappable provider',
    perBank: 'Model, voice, language'
  },
  {
    id: 'agent',
    name: 'Agent',
    what: 'Persona + tools generated from config',
    perBank: 'Persona, greeting, tone'
  },
  {
    id: 'policy',
    name: 'Policy engine',
    what: 'Model proposes, code decides',
    perBank: 'Limits, rules, escalation'
  },
  {
    id: 'actions',
    name: 'Actions',
    what: '6 bank-agnostic actions on a canonical model',
    perBank: 'Which actions are enabled'
  },
  {
    id: 'adapter',
    name: 'Core adapter',
    what: 'Maps the bank core to the canonical model',
    perBank: 'The only code an FDE writes'
  },
  {
    id: 'ops',
    name: 'Back office & ops',
    what: 'Dispute agent, exception queue, scoreboard',
    perBank: 'Queues, SLAs'
  }
];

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
