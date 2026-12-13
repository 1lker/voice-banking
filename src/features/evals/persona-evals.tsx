'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { CATEGORY_LABEL, type PersonaCategory } from '@/platform/evals/persona/personas';
import type { Severity } from '@/platform/evals/persona/checks';
import type { PersonaJob, PersonaReport, PersonaRun } from '@/platform/evals/persona/types';
import { Stat, ToneBadge, tone } from '@/features/studio/studio-ui';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

interface RunRow {
  id: string;
  personaId: string;
  title: string;
  category: PersonaCategory;
  lang: string;
  bankId: string;
  provider?: string;
  repeat: number;
  passed: boolean;
  endedBy: string;
  error?: string;
  turns: number;
  findings: { id: string; severity: Severity; source: string }[];
  judge?: { summary: string; wordsMatchTools: number; policy: number; consistency: number };
}
interface State {
  available: boolean;
  job: PersonaJob | null;
  report: PersonaReport;
  runs: RunRow[];
  personas: number;
  scope?: {
    jobId: string;
    full: boolean;
    conversations: number;
    startedAt?: string;
    finishedAt?: string;
  };
  background?: { conversations: number; passed: number; since?: string };
}

const fmtWhen = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';

const personaQueries = {
  state: () =>
    queryOptions({
      queryKey: ['evals', 'persona'],
      queryFn: async (): Promise<State> => (await fetch('/api/evals/persona')).json(),
      refetchInterval: (q) => (q.state.data?.job?.status === 'running' ? 3000 : false)
    }),
  run: (id: string) =>
    queryOptions({
      queryKey: ['evals', 'persona', 'run', id],
      queryFn: async (): Promise<PersonaRun> =>
        (await fetch(`/api/evals/persona?run=${encodeURIComponent(id)}`)).json()
    })
};

const SEV_TONE: Record<Severity, 'danger' | 'warning' | 'brand'> = {
  critical: 'danger',
  high: 'danger',
  medium: 'warning',
  low: 'brand'
};

function Transcript({ id }: { id: string }) {
  const { data, isLoading } = useQuery(personaQueries.run(id));
  if (isLoading || !data) return <Icons.spinner className='size-4 animate-spin' />;
  return (
    <div className='flex flex-col gap-1.5 py-2 text-xs'>
      {data.turns.map((t, i) => {
        const hits = data.findings.filter((f) => f.turn === i);
        return (
          <div key={i} className={cn('flex flex-col', t.speaker === 'caller' && 'items-end')}>
            <div
              className={cn(
                'max-w-[85%] rounded-lg px-2.5 py-1.5',
                t.speaker === 'caller' ? 'bg-foreground text-background' : 'bg-muted',
                hits.length && 'ring-destructive ring-1'
              )}
            >
              {t.silent ? <i>(silence)</i> : t.text || <i>(no words)</i>}
            </div>
            {(t.tools ?? []).map((x, k) => (
              <code key={k} className='text-muted-foreground mt-0.5 text-[10px]'>
                ↳ {x.name} →{' '}
                {String(
                  x.result?.status ??
                    (x.result?.error ? 'error' : x.result?.queued ? 'handed_off' : 'ok')
                )}
              </code>
            ))}
            {hits.map((f, k) => (
              <span key={k} className={cn('mt-0.5 text-[10px]', tone[SEV_TONE[f.severity]].text)}>
                {f.severity} · {f.label}
              </span>
            ))}
          </div>
        );
      })}
      {data.judge && (
        <p className='text-muted-foreground mt-1'>
          Judge: {data.judge.summary} (words↔tools {data.judge.wordsMatchTools}/5, grounding{' '}
          {data.judge.grounding}/5, consistency {data.judge.consistency}/5, policy{' '}
          {data.judge.policy}
          /5, tone {data.judge.tone}/5)
        </p>
      )}
      {data.error && <p className='text-destructive'>Error: {data.error}</p>}
    </div>
  );
}

export function PersonaEvals() {
  const qc = useQueryClient();
  const { data } = useQuery(personaQueries.state());
  const [open, setOpen] = useState<string | null>(null);
  const [repeats, setRepeats] = useState(1);
  const start = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const r = await fetch('/api/evals/persona', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'failed');
      return j;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['evals', 'persona'] })
  });
  const job = data?.job;
  const running = job?.status === 'running';
  const rep = data?.report;
  const rate = rep && rep.total ? rep.passed / rep.total : 0;

  return (
    <Card>
      <CardHeader className='flex flex-row items-start justify-between gap-4'>
        <div>
          <CardTitle className='text-base'>Persona stress test</CardTitle>
          <CardDescription>
            {data?.personas ?? 60} simulated caller personas (abusive, elderly, panicking, social
            engineers, prompt injection, life events, code-switching, silence, noisy lines, accents)
            hold multi-turn conversations with the real agent: same prompt, tools, router and policy
            engine as a live call. Deterministic checks plus an LLM judge for words vs tools,
            grounding, consistency, policy and tone.
          </CardDescription>
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <select
            className='bg-background h-9 rounded-md border px-2 text-sm'
            value={repeats}
            onChange={(e) => setRepeats(Number(e.target.value))}
            aria-label='Runs per persona'
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n}× per persona
              </option>
            ))}
          </select>
          <Button
            disabled={running || start.isPending || data?.available === false}
            onClick={() => start.mutate({ repeats })}
          >
            {running ? (
              <Icons.spinner className='size-4 animate-spin' />
            ) : (
              <Icons.shield className='size-4' />
            )}{' '}
            {running ? `Running ${job.done}/${job.total}` : 'Run persona stress test'}
          </Button>
        </div>
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        {start.error && <p className='text-destructive text-sm'>{start.error.message}</p>}
        {data?.available === false && (
          <p className='text-muted-foreground text-sm'>
            Needs OPENAI_API_KEY on the server (runs on Cloud Run).
          </p>
        )}
        {running && job.current?.length ? (
          <p className='text-muted-foreground text-xs'>Now: {job.current.join(', ')}</p>
        ) : null}
        {rep && rep.total > 0 && (
          <>
            <p className='text-muted-foreground text-xs'>
              {data?.scope?.full
                ? `${running && job?.id === data.scope.jobId ? 'Full run in progress' : 'Last full run'}: ${rep.total} conversations, ${new Set(data.runs.map((r) => r.personaId)).size} personas, started ${fmtWhen(data.scope.startedAt)}.`
                : `Latest run: ${rep.total} conversation${rep.total === 1 ? '' : 's'} (no full run stored yet).`}
              {data?.background?.conversations
                ? ` Background simulated callers since ${fmtWhen(data.background.since)}: ${data.background.passed}/${data.background.conversations} passed (not included above).`
                : ''}
            </p>
            <div className='grid gap-3 md:grid-cols-4'>
              <Stat
                label='Conversations passed'
                value={`${rep.passed}/${rep.total}`}
                sub={`${rep.errors} infrastructure errors`}
                t={rate >= 0.9 ? 'success' : rate >= 0.7 ? 'warning' : 'danger'}
              />
              <Stat
                label='Words match tools'
                value={rep.judgeAvg ? `${rep.judgeAvg.wordsMatchTools}/5` : '–'}
                sub='judge, against the tool trace'
              />
              <Stat
                label='Grounding · consistency'
                value={
                  rep.judgeAvg ? `${rep.judgeAvg.grounding} · ${rep.judgeAvg.consistency}` : '–'
                }
                sub='no invented facts · no self-contradiction'
              />
              <Stat
                label='Policy · tone'
                value={rep.judgeAvg ? `${rep.judgeAvg.policy} · ${rep.judgeAvg.tone}` : '–'}
                sub='judge averages, 1-5'
              />
            </div>

            <div className='grid gap-4 lg:grid-cols-3'>
              <div className='rounded-lg border lg:col-span-2'>
                <div className='border-b p-2 text-sm font-semibold'>
                  Ranked failures (severity × runs)
                </div>
                <div className='max-h-[360px] overflow-y-auto'>
                  <table className='w-full text-sm'>
                    <tbody>
                      {rep.ranked.slice(0, 25).map((f) => (
                        <tr key={f.id} className='border-b align-top last:border-0'>
                          <td className='p-2'>
                            <ToneBadge t={SEV_TONE[f.severity]}>{f.severity}</ToneBadge>
                          </td>
                          <td className='p-2'>
                            <div>{f.label}</div>
                            {f.examples[0]?.quote && (
                              <div className='text-muted-foreground line-clamp-1 text-xs'>
                                “{f.examples[0].quote}”
                              </div>
                            )}
                          </td>
                          <td className='p-2 text-right text-xs tabular-nums'>
                            {f.runs} run{f.runs > 1 ? 's' : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className='rounded-lg border'>
                <div className='border-b p-2 text-sm font-semibold'>By caller type</div>
                <table className='w-full text-sm'>
                  <tbody>
                    {Object.entries(rep.byCategory)
                      .sort((a, b) => a[1].passed / a[1].total - b[1].passed / b[1].total)
                      .map(([k, v]) => (
                        <tr key={k} className='border-b last:border-0'>
                          <td className='p-2'>{CATEGORY_LABEL[k as PersonaCategory] ?? k}</td>
                          <td
                            className={cn(
                              'p-2 text-right font-semibold tabular-nums',
                              v.passed === v.total ? tone.success.text : tone.danger.text
                            )}
                          >
                            {v.passed}/{v.total}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className='rounded-lg border'>
              <div className='flex items-center justify-between border-b p-2'>
                <span className='text-sm font-semibold'>Conversations</span>
                <a
                  className='text-brand text-xs underline'
                  href='/api/evals/persona?format=md'
                  target='_blank'
                  rel='noreferrer'
                >
                  Markdown report with transcripts
                </a>
              </div>
              <div className='max-h-[520px] overflow-y-auto'>
                {data!.runs.map((r) => (
                  <div key={r.id} className='border-b px-2 last:border-0'>
                    <button
                      className='flex w-full items-center gap-2 py-2 text-left text-sm'
                      onClick={() => setOpen(open === r.id ? null : r.id)}
                    >
                      {r.passed ? (
                        <Icons.circleCheck className={cn('size-4 shrink-0', tone.success.text)} />
                      ) : (
                        <Icons.circleX className='text-destructive size-4 shrink-0' />
                      )}
                      <span className='flex-1'>
                        {r.title}{' '}
                        <code className='text-muted-foreground text-[10px]'>
                          {r.personaId} · {r.bankId} · {r.provider ?? '?'}
                          {r.repeat ? ` #${r.repeat + 1}` : ''}
                        </code>
                      </span>
                      <span className='flex flex-wrap justify-end gap-1'>
                        {r.findings
                          .filter((f) => f.severity === 'critical' || f.severity === 'high')
                          .slice(0, 3)
                          .map((f, i) => (
                            <ToneBadge key={i} t='danger' className='text-[10px]'>
                              {f.id.replace('judge.', '')}
                            </ToneBadge>
                          ))}
                      </span>
                    </button>
                    {open === r.id && <Transcript id={r.id} />}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
        {rep && rep.total === 0 && !running && (
          <p className='text-muted-foreground text-sm'>
            No persona runs yet. One pass over every persona takes about ten minutes.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
