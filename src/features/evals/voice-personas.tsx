'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { Stat, ToneBadge } from '@/features/studio/studio-ui';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

interface SliceStat {
  n: number;
  errors: number;
  passed: number;
  rate?: number;
  ci95: { low: number; high: number };
  firstAudioP50?: number;
}

interface VoicePersonaRun {
  id: string;
  personaId: string;
  title: string;
  category: string;
  lang: string;
  bankId: string;
  provider?: string;
  profile?: string;
  noise?: string;
  latency?: { p50: number; p95: number };
  hasRecording?: boolean;
  passed: boolean;
  error?: string;
  startedAt: string;
  issues: string[];
  checks: string[];
}

interface VoicePersonaState {
  total: number;
  byProvider: Record<string, SliceStat>;
  byProviderLang: Record<string, SliceStat>;
  byCategory: Record<string, SliceStat>;
  byProfile: Record<string, SliceStat>;
  runs: VoicePersonaRun[];
}

const queries = {
  state: () =>
    queryOptions({
      queryKey: ['evals', 'voice', 'personas'],
      queryFn: async (): Promise<VoicePersonaState> =>
        (await fetch('/api/evals/voice/personas')).json(),
      refetchInterval: 15000
    })
};

const pct = (x?: number) => (x === undefined ? '–' : `${Math.round(x * 100)}%`);

function useRunVoicePersonas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (providers: string[]) => {
      const r = await fetch('/api/evals/persona', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'voice', providers, repeats: 1 })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'failed');
      return j;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['evals', 'voice', 'personas'] })
  });
}

/** Spoken persona calls: the shared persona library, spoken with human messiness, on each voice stack. */
export function VoicePersonas() {
  const { data } = useQuery(queries.state());
  const run = useRunVoicePersonas();
  const [open, setOpen] = useState<string | null>(null);
  const providers = Object.entries(data?.byProvider ?? {});
  return (
    <Card>
      <CardHeader>
        <CardTitle className='flex items-center gap-2'>
          <Icons.mic className='size-4' /> Spoken persona calls
        </CardTitle>
        <CardDescription>
          The persona library spoken like real callers: elderly, rushed, mumbling, accented, angry,
          with street/café/car noise, bad lines, long pauses, fillers and self-corrections, through
          an 8 kHz phone line to the agent&apos;s real voice stack. Same checks and judge as the
          text personas. Pass rates show the sample size and a 95% confidence interval.
        </CardDescription>
      </CardHeader>
      <CardContent className='space-y-4'>
        <div className='flex flex-wrap gap-2'>
          <Button
            size='sm'
            variant='outline'
            disabled={run.isPending}
            onClick={() => run.mutate(['gemini-live', 'openai-realtime'])}
          >
            Run all personas on Gemini + OpenAI
          </Button>
          <Button
            size='sm'
            variant='outline'
            disabled={run.isPending}
            onClick={() => run.mutate(['elevenlabs'])}
          >
            Run on ElevenLabs
          </Button>
          {run.error && <span className='text-destructive text-sm'>{String(run.error)}</span>}
        </div>
        {!providers.length ? (
          <p className='text-muted-foreground text-sm'>No spoken persona runs yet.</p>
        ) : (
          <div className='grid gap-3 sm:grid-cols-3'>
            {providers.map(([p, s]) => (
              <Stat
                key={p}
                label={p}
                value={`${pct(s.rate)} (${s.passed}/${s.n})`}
                sub={`95% CI ${pct(s.ci95.low)}–${pct(s.ci95.high)} · first audio p50 ${
                  s.firstAudioP50 ? `${(s.firstAudioP50 / 1000).toFixed(1)} s` : '–'
                }${s.errors ? ` · ${s.errors} errored` : ''}`}
              />
            ))}
          </div>
        )}
        {!!data?.runs.length && (
          <div className='divide-y rounded-md border text-sm'>
            {data.runs.slice(0, 40).map((r) => (
              <div key={r.id} className='p-2'>
                <button
                  className='flex w-full items-center gap-2 text-left'
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                >
                  <ToneBadge t={r.error ? 'warning' : r.passed ? 'success' : 'danger'}>
                    {r.error ? 'error' : r.passed ? 'pass' : 'fail'}
                  </ToneBadge>
                  <span className='truncate font-medium'>{r.title}</span>
                  <span className='text-muted-foreground ml-auto shrink-0 text-xs'>
                    {r.provider} · {r.lang} · {r.profile} · {r.noise}
                    {r.latency ? ` · ${(r.latency.p50 / 1000).toFixed(1)} s` : ''}
                  </span>
                </button>
                {open === r.id && (
                  <div className={cn('mt-2 space-y-1 pl-2')}>
                    {r.error && <p className='text-destructive'>{r.error}</p>}
                    {[...r.checks, ...r.issues].map((x, i) => (
                      <p key={i} className='text-muted-foreground'>
                        • {x}
                      </p>
                    ))}
                    {r.hasRecording && (
                      <audio
                        controls
                        preload='none'
                        className='w-full'
                        src={`/api/evals/voice/recording/${r.id}`}
                      >
                        <track kind='captions' />
                      </audio>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
