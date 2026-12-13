'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { apiClient } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { useEvents } from '@/features/platform/use-platform';
import type { PlatformEvent } from '@/platform/runtime/types';
import type { LiveFacts } from '../api/types';
import { Legend, VIZ } from './editorial';

interface Guard {
  id: string;
  stage: 'stt.after' | 'agent.before' | 'agent.output' | 'action.before';
  layer: string;
  label: string;
  description: string;
  enabled: boolean;
  params: Record<string, unknown>;
  timing: { n: number; p50Ms: number; p95Ms: number };
}

const STAGES: { id: Guard['stage']; title: string; where: string }[] = [
  { id: 'stt.after', title: 'Caller speech', where: 'voice · after transcription' },
  { id: 'agent.before', title: 'Agent input', where: 'agent · before the model acts' },
  { id: 'action.before', title: 'Before an action', where: 'policy · after the engine decides' },
  { id: 'agent.output', title: 'Agent speech', where: 'voice · on what the agent says' }
];

/** Sub-millisecond durations read better in microseconds. */
export function dur(msVal: number) {
  if (msVal < 1) return `${Math.max(1, Math.round(msVal * 1000))} µs`;
  return `${msVal.toFixed(msVal < 10 ? 1 : 0)} ms`;
}

/**
 * The optional guard chain, live: every guard per stage with its on/off state
 * for the selected bank, its cost (live timing, or the in-process benchmark
 * when it has not run yet) and a flash when it fires on a real call.
 */
export function GuardChain({ live }: { live: LiveFacts }) {
  const [bankId, setBankId] = useState(live.activeBankId);
  const qc = useQueryClient();
  const key = ['guards', bankId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => apiClient<{ guards: Guard[] }>(`/guards?bankId=${encodeURIComponent(bankId)}`),
    refetchInterval: 10_000
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; enabled: boolean }) =>
      apiClient('/guards', { method: 'POST', body: JSON.stringify({ bankId, ...v }) }),
    onSettled: () => qc.invalidateQueries({ queryKey: key })
  });
  const [hits, setHits] = useState<Record<string, { at: number; detail: string; n: number }>>({});
  useEvents((e: PlatformEvent) => {
    if (e.type !== 'guard.hit' || e.bankId !== bankId) return;
    const d = e.data as { guard: string; detail: string };
    setHits((h) => ({
      ...h,
      [d.guard]: { at: Date.now(), detail: d.detail, n: (h[d.guard]?.n ?? 0) + 1 }
    }));
  });

  const guards = data?.guards ?? [];
  const bench = live.guardBench;
  const on = guards.filter((g) => g.enabled).length;
  const overhead = bench ? bench.toolPathAllOn.p50 - bench.toolPathOff.p50 : null;

  return (
    <div className='space-y-5'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='text-muted-foreground text-xs'>
          {on} of {guards.length} guards on for this bank · guards can only tighten a decision,
          never loosen it
        </div>
        <select
          value={bankId}
          onChange={(e) => setBankId(e.target.value)}
          className='bg-background rounded-md border px-2 py-1 text-xs'
        >
          {live.banks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div className='grid gap-3 md:grid-cols-4'>
        {STAGES.map((st, i) => (
          <div key={st.id} className='relative space-y-2 rounded-lg border p-3'>
            <div>
              <div className='text-muted-foreground text-[10px] tracking-widest tabular-nums'>
                {i + 1}
              </div>
              <div className='text-[13px] font-semibold'>{st.title}</div>
              <div className='text-muted-foreground text-[10.5px]'>{st.where}</div>
            </div>
            {guards
              .filter((g) => g.stage === st.id)
              .map((g) => {
                const h = hits[g.id];
                const flash = h && Date.now() - h.at < 3000;
                // Live p50 once there are enough runs to be stable; before that, the warm benchmark.
                const cost =
                  g.timing.n >= 20
                    ? { v: g.timing.p50Ms, src: `p50 of ${g.timing.n} runs on this server` }
                    : bench?.text[g.id]
                      ? {
                          v: bench.text[g.id].p50,
                          src: `benchmark p50 of ${bench.text[g.id].n} runs`
                        }
                      : null;
                return (
                  <div
                    key={g.id}
                    title={g.description}
                    className={cn(
                      'space-y-1 rounded-md border p-2 transition-all',
                      !g.enabled && 'opacity-60'
                    )}
                    style={
                      flash
                        ? { borderColor: VIZ.live, boxShadow: `0 0 0 1px ${VIZ.live}` }
                        : undefined
                    }
                  >
                    <div className='flex items-center justify-between gap-2'>
                      <span className='text-[11.5px] leading-tight font-medium'>{g.label}</span>
                      <Switch
                        checked={g.enabled}
                        disabled={toggle.isPending}
                        onCheckedChange={(v) => toggle.mutate({ id: g.id, enabled: v })}
                        aria-label={`${g.label} ${g.enabled ? 'on' : 'off'}`}
                      />
                    </div>
                    <div className='text-muted-foreground flex items-center justify-between text-[10.5px] tabular-nums'>
                      <code>{g.id}</code>
                      <span title={cost?.src}>
                        {cost ? dur(cost.v) : g.stage === 'action.before' ? 'in tool path' : ''}
                      </span>
                    </div>
                    {h && (
                      <div className='text-[10.5px]' style={{ color: VIZ.live }}>
                        fired {h.n}× · {h.detail}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </div>
      {bench && (
        <div className='grid gap-4 border-t pt-4 text-xs sm:grid-cols-3'>
          <div>
            <div className='text-2xl font-semibold tabular-nums'>
              {dur(Math.max(...Object.values(bench.text).map((d) => d.p95)))}
            </div>
            <div className='text-muted-foreground'>
              slowest text guard, p95 on a TR/EN utterance with a card number, IBAN and an injection
              attempt
            </div>
          </div>
          <div>
            <div className='text-2xl font-semibold tabular-nums'>
              {dur(bench.toolPathOff.p50)} → {dur(bench.toolPathAllOn.p50)}
            </div>
            <div className='text-muted-foreground'>
              tool path p50, every guard off → every guard on (in-process, {bench.toolPathAllOn.n}{' '}
              runs each)
            </div>
          </div>
          <div>
            <div className='text-2xl font-semibold tabular-nums'>
              {overhead !== null && overhead > 0 ? `+${dur(overhead)}` : '< noise'}
            </div>
            <div className='text-muted-foreground'>
              added per tool call by the whole chain; plain code, no model call, so it never shows
              up in the latency budget
            </div>
          </div>
        </div>
      )}
      <Legend
        items={[{ color: VIZ.live, label: 'Fired on a live call in the last few seconds' }]}
      />
    </div>
  );
}
