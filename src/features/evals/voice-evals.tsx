'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type {
  EvalIntent,
  RoundTripCase,
  V2VRun,
  VoiceEvalState,
  VoiceLayer
} from '@/platform/evals/voice/types';
import { Stat, ToneBadge, tone } from '@/features/studio/studio-ui';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

type State = VoiceEvalState & {
  scenarios: { id: string; title: string; lang: string; intent: EvalIntent }[];
};

const voiceQueries = {
  state: () =>
    queryOptions({
      queryKey: ['evals', 'voice'],
      queryFn: async (): Promise<State> => (await fetch('/api/evals/voice')).json(),
      refetchInterval: (q) => (q.state.data?.job?.status === 'running' ? 2000 : false)
    })
};

const INTENT_LABEL: Record<EvalIntent, string> = {
  card_freeze: 'Card block / freeze',
  dispute_charge: 'Dispute a charge',
  balance_spending: 'Balance & spending',
  transfer_status: 'Transfer status',
  fee_explain: 'Fees & waivers',
  human_handoff: 'Human handoff',
  card_debt: 'Card debt & payment',
  card_limit: 'Card limit',
  password_reset: 'Password / PIN reset'
};

export function useVoiceEvals() {
  return useQuery(voiceQueries.state());
}

export function useRunVoiceLayer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { layer: VoiceLayer; bankIds?: string[]; sample?: number }) => {
      const r = await fetch('/api/evals/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'failed');
      return j;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['evals', 'voice'] })
  });
}

/** 95% Wilson score interval. */
function wilson(k: number, n: number, z = 1.96) {
  if (!n) return { low: 0, high: 1 };
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const r = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { low: Math.max(0, (c - r) / d), high: Math.min(1, (c + r) / d) };
}

function Ratio({ v, soft }: { v?: { passed: number; total: number }; soft?: boolean }) {
  if (!v) return <span className='text-muted-foreground text-xs'>not sampled</span>;
  const ok = v.passed === v.total;
  return (
    <span
      className={cn(
        'font-semibold tabular-nums',
        ok ? tone.success.text : soft ? tone.warning.text : tone.danger.text
      )}
    >
      {v.passed}/{v.total}
    </span>
  );
}

function RoundTripRow({ c }: { c: RoundTripCase }) {
  return (
    <tr
      className={cn(
        'border-b align-top last:border-0',
        !c.passed && !c.inconclusive && 'bg-destructive/5'
      )}
    >
      <td className='py-2 pr-2'>
        {c.inconclusive ? (
          <Icons.info className='text-muted-foreground size-4' />
        ) : c.passed ? (
          <Icons.circleCheck className={cn('size-4', tone.success.text)} />
        ) : (
          <Icons.circleX className='text-destructive size-4' />
        )}
      </td>
      <td className='pr-2'>
        <code className='text-[11px]'>{c.id}</code>
        <div className='text-muted-foreground text-[11px]'>
          {c.direction === 'agent_says' ? 'agent says → ear hears' : 'caller says → agent hears'} ·{' '}
          {c.condition}
        </div>
      </td>
      <td className='max-w-sm pr-2 text-xs'>
        <div className='line-clamp-2' title={c.spoken}>
          “{c.spoken || c.source}”
        </div>
        <div className='text-muted-foreground mt-0.5 line-clamp-2' title={c.heard}>
          heard: “{c.heard || '—'}”
        </div>
      </td>
      <td className='text-xs'>
        {c.checks.map((x) => (
          <div key={x.label} className={x.ok ? '' : tone.danger.text}>
            {x.label}: {x.expected}
            {!x.ok && <> → heard {x.heard}</>}
          </div>
        ))}
        {c.error && <div className='text-muted-foreground'>{c.error}</div>}
      </td>
    </tr>
  );
}

function V2VCard({ r }: { r: V2VRun }) {
  return (
    <div className={cn('rounded-lg border p-4', r.passed ? tone.success.box : tone.danger.box)}>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        <div>
          <div className='font-medium'>{r.title}</div>
          <div className='text-muted-foreground text-xs'>
            {r.bankId} · agent on {r.provider ?? 'openai-realtime'} · {r.lang.toUpperCase()} ·{' '}
            {r.persona.name} · noise {r.persona.noise}
            {r.persona.noise !== 'none' && ` ${r.persona.snrDb} dB`}
            {r.persona.phoneLine && ' · 8 kHz phone line'}
            {r.pinned && ' · recorded run'}
          </div>
        </div>
        <ToneBadge t={r.passed ? 'success' : 'warning'}>
          {r.passed ? <Icons.check /> : <Icons.close />}
          {r.passed ? 'Pass' : 'Fail'}
        </ToneBadge>
      </div>
      <div className='mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5'>
        <div>
          <div className='text-muted-foreground'>Task</div>
          <div className='font-semibold'>
            {r.judge ? (r.judge.taskSuccess ? 'achieved' : 'not achieved') : '–'}
          </div>
        </div>
        <div>
          <div className='text-muted-foreground'>Policy</div>
          <div className='font-semibold'>{r.judge ? `${r.judge.policyCompliance}/5` : '–'}</div>
        </div>
        <div>
          <div className='text-muted-foreground'>Understanding</div>
          <div className='font-semibold'>{r.judge ? `${r.judge.understanding}/5` : '–'}</div>
        </div>
        <div>
          <div className='text-muted-foreground'>Naturalness</div>
          <div className='font-semibold'>{r.judge ? `${r.judge.naturalness}/5` : '–'}</div>
        </div>
        <div>
          <div className='text-muted-foreground'>Agent latency p50</div>
          <div className='font-semibold tabular-nums'>
            {r.latency.p50 !== undefined ? `${r.latency.p50} ms` : '–'}
          </div>
        </div>
      </div>
      <ul className='mt-3 space-y-0.5 text-xs'>
        {r.hard.map((h) => (
          <li key={h.id} className={h.passed ? '' : tone.danger.text}>
            {h.passed ? '✓' : '✗'} {h.label}
            {h.detail && <span className='text-muted-foreground'> ({h.detail})</span>}
          </li>
        ))}
      </ul>
      {r.judge?.summary && (
        <p className='text-muted-foreground mt-2 text-xs'>
          {/[çğıöşüİĞŞ]/.test(r.judge.summary) && (
            <span className='mr-1 font-medium'>Judge (original, Turkish):</span>
          )}
          {r.judge.summary}
        </p>
      )}
      {r.judge?.issues.length ? (
        <ul className='text-muted-foreground mt-1 list-disc pl-4 text-xs'>
          {r.judge.issues.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      ) : null}
      {r.error && <p className='text-destructive mt-2 text-xs'>{r.error}</p>}
      {r.hasRecording && (
        <audio
          className='mt-3 w-full'
          controls
          preload='none'
          src={r.pinned ? `/voice-evals/${r.id}.mp3` : `/api/evals/voice/recording/${r.id}`}
        >
          <track kind='captions' />
        </audio>
      )}
      <details className='mt-2'>
        <summary className='text-muted-foreground cursor-pointer text-xs'>
          Transcript ({r.turns.length} turns, {Math.round(r.audioMs / 1000)} s audio)
        </summary>
        <div className='mt-2 space-y-1.5 text-xs'>
          {r.turns.map((t, i) => (
            <div key={i}>
              <span className='font-semibold'>{t.speaker === 'agent' ? 'Agent' : 'Caller'}:</span>{' '}
              {t.text}
              {t.speaker === 'caller' && t.heard && t.heard.trim() !== t.text.trim() && (
                <div className='text-muted-foreground pl-4'>agent heard: “{t.heard}”</div>
              )}
              {t.tools?.length ? (
                <div className='text-muted-foreground pl-4 font-mono'>
                  {t.tools.map((x) => `${x.name}→${x.status}`).join(' · ')}
                  {t.latencyMs !== undefined && ` · first audio ${t.latencyMs} ms`}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}

/** Layers 2 and 3 of the eval gate on the Quality & evals page. */
export function VoiceEvals() {
  const { data } = useVoiceEvals();
  const run = useRunVoiceLayer();
  const job = data?.job;
  const running = job?.status === 'running';
  const rt = data?.roundtrip ?? [];
  const conclusive = rt.filter((c) => !c.inconclusive);
  const gating = conclusive.filter((c) => c.direction === 'agent_says' || c.condition === 'clean');
  const noisy = conclusive.filter((c) => !gating.includes(c));
  const rtPassed = gating.filter((c) => c.passed).length;
  const callerClean = gating.filter((c) => c.direction === 'caller_says');
  const agentRtMap = new Map<string, RoundTripCase[]>();
  for (const c of gating)
    if (c.direction === 'agent_says')
      agentRtMap.set(c.provider ?? '?', [...(agentRtMap.get(c.provider ?? '?') ?? []), c]);
  const agentRt = [...agentRtMap];
  const noisyPassed = noisy.filter((c) => c.passed).length;
  const v2v = data?.v2v ?? [];
  // Honest per-provider numbers: the latest run of each scenario on each bank and stack.
  const latest = new Map<string, V2VRun>();
  for (const r of v2v) {
    const k = `${r.scenarioId}|${r.bankId}|${r.provider ?? '?'}`;
    const prev = latest.get(k);
    if (!prev || (r.startedAt ?? '') >= (prev.startedAt ?? '')) latest.set(k, r);
  }
  const byProvider = new Map<string, V2VRun[]>();
  for (const r of latest.values())
    byProvider.set(r.provider ?? '?', [...(byProvider.get(r.provider ?? '?') ?? []), r]);
  const banks = Object.keys(data?.byIntent ?? {});
  const bankName = (b: string) => data?.bankNames?.[b] ?? b;

  return (
    <Card id='voice'>
      <CardHeader className='flex flex-col gap-3 md:flex-row md:items-start md:justify-between'>
        <div>
          <CardTitle className='text-base'>Voice layers of the eval gate</CardTitle>
          <CardDescription className='max-w-2xl'>
            Text evals prove the logic. These prove it survives speech. Round-trip checks every
            critical entity (amounts, IBANs, card digits) through a real voice and a real ear.
            Voice-to-voice puts a simulated caller with its own voice, accent and background noise
            on an 8 kHz line against the agent; deterministic checks on the core plus an LLM judge
            score it. It is sampled, because it is the expensive layer. An intent with a failing
            voice result stays in shadow.
          </CardDescription>
        </div>
        <div className='flex shrink-0 flex-wrap gap-2'>
          <Button
            variant='outline'
            disabled={running || run.isPending || !data?.available}
            onClick={() => run.mutate({ layer: 'roundtrip' })}
          >
            <Icons.speaker className='size-4' /> Run round-trip
          </Button>
          <Button
            disabled={running || run.isPending || !data?.available}
            onClick={() => run.mutate({ layer: 'v2v', sample: 2 })}
          >
            {running ? (
              <Icons.spinner className='size-4 animate-spin' />
            ) : (
              <Icons.phoneCall className='size-4' />
            )}
            Run voice-to-voice sample
          </Button>
        </div>
      </CardHeader>
      <CardContent className='flex flex-col gap-6'>
        {data && !data.available && (
          <p className='text-muted-foreground text-sm'>
            OPENAI_API_KEY is not set on this server, so only recorded runs are shown.
          </p>
        )}
        {(running || job?.status === 'error') && job && (
          <div className='text-sm'>
            {running ? (
              <>
                Running {job.layer === 'v2v' ? 'voice-to-voice' : 'round-trip'}: {job.done}/
                {job.total || '…'}{' '}
                {job.current && <span className='text-muted-foreground'>· {job.current}</span>}
              </>
            ) : (
              <span className='text-destructive'>Last job failed: {job.error}</span>
            )}
          </div>
        )}
        {run.error && <p className='text-destructive text-sm'>{run.error.message}</p>}

        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <Stat
            label='Round-trip: caller speech'
            value={
              callerClean.length
                ? `${callerClean.filter((c) => c.passed).length}/${callerClean.length}`
                : '–'
            }
            sub={`clean line (gate) · noisy lines ${noisyPassed}/${noisy.length} · agent speech ${
              agentRt
                .map(([p, cs]) => `${p} ${cs.filter((c) => c.passed).length}/${cs.length}`)
                .join(' · ') || '–'
            }`}
            t={
              !callerClean.length
                ? undefined
                : callerClean.every((c) => c.passed)
                  ? 'success'
                  : 'warning'
            }
          />
          {[...byProvider].map(([p, rs]) => {
            const ok = rs.filter((r) => r.passed).length;
            const ci = wilson(ok, rs.length);
            const lat = rs
              .map((r) => r.latency.p50)
              .filter((x): x is number => x !== undefined)
              .sort((a, b) => a - b);
            const med = lat.length ? lat[Math.floor(lat.length / 2)] : undefined;
            return (
              <Stat
                key={p}
                label={`Voice-to-voice · ${p}`}
                value={`${ok}/${rs.length}`}
                sub={`95% CI ${Math.round(ci.low * 100)}–${Math.round(ci.high * 100)}% · first audio median ${
                  med !== undefined ? `${(med / 1000).toFixed(1)} s` : '–'
                } (latest run per scenario)`}
                t={ok / rs.length >= 0.8 ? 'success' : 'warning'}
              />
            );
          })}
        </div>

        {banks.length > 0 && (
          <div className='overflow-x-auto rounded-lg border'>
            <table className='w-full text-sm'>
              <thead>
                <tr className='text-muted-foreground border-b text-left text-xs'>
                  <th className='p-2'>Intent</th>
                  {banks.map((b) => (
                    <th key={b} className='p-2 text-center' colSpan={2}>
                      {bankName(b)}{' '}
                      <span className='font-normal'>
                        {data?.providers?.[b] && data.providers[b] !== '?'
                          ? `(gate counts ${data.providers[b]})`
                          : '(not deployed now)'}
                      </span>
                      <div className='font-normal'>round-trip · noisy line · voice-to-voice</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(Object.keys(INTENT_LABEL) as EvalIntent[]).map((k) => (
                  <tr key={k} className='border-b last:border-0'>
                    <td className='p-2'>{INTENT_LABEL[k]}</td>
                    {banks.map((b) => (
                      <td key={b} className='p-2 text-center' colSpan={2}>
                        <Ratio v={data?.byIntent[b]?.[k]?.roundtrip} />
                        <span className='text-muted-foreground mx-2'>·</span>
                        <Ratio v={data?.byIntent[b]?.[k]?.robustness} soft />
                        <span className='text-muted-foreground mx-2'>·</span>
                        <Ratio v={data?.byIntent[b]?.[k]?.v2v} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {v2v.length > 0 && (
          <div>
            <div className='mb-2 text-sm font-semibold'>Voice-to-voice calls</div>
            <div className='grid gap-3 lg:grid-cols-2'>
              {v2v.map((r) => (
                <V2VCard key={r.id} r={r} />
              ))}
            </div>
          </div>
        )}

        {rt.length > 0 && (
          <div>
            <div className='mb-2 text-sm font-semibold'>
              Round-trip: critical entities through speech
            </div>
            <div className='max-h-[420px] overflow-y-auto rounded-lg border'>
              <table className='w-full text-sm'>
                <tbody>
                  {[...rt]
                    .sort((a, b) => Number(a.passed) - Number(b.passed))
                    .map((c) => (
                      <RoundTripRow key={c.id} c={c} />
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!rt.length && !v2v.length && (
          <p className='text-muted-foreground text-sm'>
            No voice results yet. Round-trip takes about a minute; a voice-to-voice sample takes a
            few minutes per call.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
