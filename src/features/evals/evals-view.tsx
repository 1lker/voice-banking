'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useBanks } from '@/features/platform/use-platform';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PersonaEvals } from './persona-evals';
import { VoiceEvals } from './voice-evals';
import { VoicePersonas } from './voice-personas';

interface R {
  bankId: string;
  scenario: string;
  area: string;
  title: string;
  passed: boolean;
  ms: number;
  error?: string;
}

interface Run {
  id: string;
  trigger: 'manual' | 'deploy' | 'scheduled' | 'pack-change' | 'gate';
  at: string;
  ms: number;
  passed: number;
  total: number;
  version?: string;
  detail?: R[];
}

const TRIGGER: Record<Run['trigger'], string> = {
  manual: 'run by hand',
  deploy: 'after deploy',
  scheduled: 'scheduled',
  'pack-change': 'after a pack change',
  gate: 'release gate'
};

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

/** The eval pyramid, cheap to expensive. Every layer reports per intent into the go-live gate. */
const LAYERS_OF_QUALITY = [
  {
    t: 'L1 · Text evals at scale',
    d: 'Deterministic bank-pack suite (policy + actions + adapter) on every bank, plus real-model text conversations in TR/EN. Cheap enough for 1000-scenario catalogs. Blocks a release.',
    s: 'Live below · persona stress test · bun run eval:conversation'
  },
  {
    t: 'L2 · TTS → STT round-trip',
    d: 'Amounts, IBANs, card digits and Turkish numbers through a real voice and a real ear, clean and on a noisy phone line. Catches pronunciation and intelligibility errors text can’t see.',
    s: 'Live: voice layers'
  },
  {
    t: 'L3 · Voice-to-voice',
    d: 'A simulated caller agent with its own voice, accent and background noise calls the agent over realtime audio. Hard checks on the core + LLM judge for task, policy, understanding, naturalness. Sampled.',
    s: 'Live: voice layers'
  },
  {
    t: 'Shadow, then every call',
    d: 'Agent replays the bank’s test scenarios without acting, then shadows live traffic inside the bank; once live, each tool call is logged with its policy rules, so production traffic is the eval set.',
    s: 'Studio + console'
  }
];

export function EvalsView() {
  const { data } = useBanks();
  const qc = useQueryClient();
  // Every real run of the suite (by hand, after each deploy, after pack changes), newest first.
  const { data: history } = useQuery({
    queryKey: ['evals', 'suite-runs'],
    queryFn: async () => ((await (await fetch('/api/evals')).json()) as { runs: Run[] }).runs ?? []
  });
  const mutation = useMutation({
    mutationFn: async () => (await fetch('/api/evals', { method: 'POST' })).json(),
    onSettled: () => qc.invalidateQueries({ queryKey: ['evals', 'suite-runs'] })
  });
  const busy = mutation.isPending;
  const run = () => mutation.mutate();
  const latest = history?.[0];
  const results: R[] | null = mutation.data?.results ?? latest?.detail ?? null;
  const ms: number = mutation.data?.ms ?? latest?.ms ?? 0;
  const ranAt: string | undefined = mutation.data?.run?.at ?? latest?.at;
  const ranBy = mutation.data?.run?.trigger ?? latest?.trigger;

  // Only banks this run covered get a column: a bank that wasn't run is not a failure.
  const banks = (data?.banks ?? []).filter(
    (b: { id: string }) => !results || results.some((r) => r.bankId === b.id)
  );
  const scenarios = results ? [...new Map(results.map((r) => [r.scenario, r])).values()] : [];
  const passed = results?.filter((r) => r.passed).length ?? 0;

  return (
    <div className='flex flex-col gap-4'>
      <div className='grid gap-4 md:grid-cols-4'>
        {LAYERS_OF_QUALITY.map((q) => (
          <Card key={q.t}>
            <CardHeader>
              <CardTitle className='text-sm'>{q.t}</CardTitle>
              <CardDescription className='text-xs'>{q.d}</CardDescription>
            </CardHeader>
            <CardContent className='text-xs font-medium text-brand'>{q.s}</CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between gap-4'>
          <div>
            <CardTitle className='text-base'>Bank-pack eval suite</CardTitle>
            <CardDescription>
              Each scenario runs in a fresh, isolated copy of the bank’s core. Live demo state is
              not touched.
              {ranAt && (
                <>
                  {' '}
                  Showing the run of {when(ranAt)}
                  {ranBy ? ` (${TRIGGER[ranBy as Run['trigger']] ?? ranBy})` : ''}.
                </>
              )}
            </CardDescription>
          </div>
          <div className='flex items-center gap-3'>
            {results && (
              <span
                className={cn(
                  'text-sm font-semibold',
                  passed === results.length ? 'text-call-accept-pressed' : 'text-destructive'
                )}
              >
                {passed}/{results.length} passed · {ms} ms
              </span>
            )}
            <Button onClick={run} disabled={busy}>
              {busy ? (
                <Icons.spinner className='size-4 animate-spin' />
              ) : (
                <Icons.shield className='size-4' />
              )}{' '}
              Run against all banks
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {history && history.length > 1 && (
            <div className='mb-4 flex flex-wrap items-center gap-1.5 text-xs'>
              <span className='text-muted-foreground mr-1'>
                Last {history.length} runs, newest first (scenarios passed / run; red = a scenario
                failed; hover for when):
              </span>
              {history.map((h) => (
                <span
                  key={h.id}
                  title={`${when(h.at)} · ${TRIGGER[h.trigger] ?? h.trigger} · ${h.passed}/${h.total} · ${h.ms} ms`}
                  className={cn(
                    'rounded border px-1.5 py-0.5 tabular-nums',
                    h.passed === h.total ? 'text-call-accept-pressed' : 'text-destructive'
                  )}
                >
                  {h.passed}/{h.total}
                </span>
              ))}
            </div>
          )}
          {!results ? (
            <p className='text-muted-foreground text-sm'>
              No run recorded yet. Press run: same scenarios, every bank. The suite also runs by
              itself after every deploy and every pack change, and each run is kept here.
            </p>
          ) : (
            <table className='w-full text-sm'>
              <thead>
                <tr className='text-muted-foreground border-b text-left text-xs'>
                  <th className='py-2'>Area</th>
                  <th>Scenario</th>
                  {banks.map((b) => (
                    <th key={b.id} className='w-40 text-center'>
                      {b.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scenarios.map((s) => (
                  <tr key={s.scenario} className='border-b last:border-0'>
                    <td className='py-2 text-xs uppercase text-muted-foreground'>{s.area}</td>
                    <td>
                      <div>{s.title}</div>
                      <code className='text-muted-foreground text-[10px]'>{s.scenario}</code>
                    </td>
                    {banks.map((b) => {
                      const r = results.find((x) => x.bankId === b.id && x.scenario === s.scenario);
                      return (
                        <td key={b.id} className='text-center' title={r?.error}>
                          {!r ? (
                            <span className='text-muted-foreground'>–</span>
                          ) : r.passed ? (
                            <span className='text-call-accept-pressed'>
                              ✓ <span className='text-muted-foreground text-[10px]'>{r.ms}ms</span>
                            </span>
                          ) : (
                            <span className='text-destructive'>✗ {r.error}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
      <PersonaEvals />
      <VoiceEvals />
      <VoicePersonas />
    </div>
  );
}
