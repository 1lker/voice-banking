'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useBanks } from '@/features/platform/use-platform';
import { useState } from 'react';
import { PersonaEvals } from './persona-evals';
import { VoiceEvals } from './voice-evals';

interface R {
  bankId: string;
  scenario: string;
  area: string;
  title: string;
  passed: boolean;
  ms: number;
  error?: string;
}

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
    d: 'Agent replays historical calls next to the humans who took them; once live, each tool call is logged with its policy rules, so production traffic is the eval set.',
    s: 'Studio + console'
  }
];

export function EvalsView() {
  const { data } = useBanks();
  const [results, setResults] = useState<R[] | null>(null);
  const [ms, setMs] = useState(0);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    const r = await (await fetch('/api/evals', { method: 'POST' })).json();
    setResults(r.results);
    setMs(r.ms);
    setBusy(false);
  };

  const banks = data?.banks ?? [];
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
          {!results ? (
            <p className='text-muted-foreground text-sm'>
              Press run. Same scenarios, every bank: that is how one solution scales to many banks
              without re-testing by hand.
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
                          {r?.passed ? (
                            <span className='text-call-accept-pressed'>
                              ✓ <span className='text-muted-foreground text-[10px]'>{r.ms}ms</span>
                            </span>
                          ) : (
                            <span className='text-destructive'>✗ {r?.error}</span>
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
    </div>
  );
}
