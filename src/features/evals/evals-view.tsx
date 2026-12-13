'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useBanks } from '@/features/platform/use-platform';
import { useState } from 'react';

interface R {
  bankId: string;
  scenario: string;
  area: string;
  title: string;
  passed: boolean;
  ms: number;
  error?: string;
}

const LAYERS_OF_QUALITY = [
  {
    t: 'Deterministic bank-pack evals',
    d: 'Policy + actions + adapter, every scenario against every bank. Runs in CI and here. Blocks a release.',
    s: 'Live'
  },
  {
    t: 'Conversation evals (real model)',
    d: 'Scripted customer turns in TR/EN against the same prompt and tools, text mode; asserts the tool sequence and that nothing is claimed before confirmation.',
    s: 'Script: bun run eval:conversation'
  },
  {
    t: 'Every call is an eval',
    d: 'Each tool call is logged with its policy rules. Resolution, handoff and policy-breach rates come from production traffic.',
    s: 'Live in console'
  },
  {
    t: 'Shadow mode per bank',
    d: 'Agent runs next to human agents on real calls; we compare outcomes before taking traffic.',
    s: 'Design'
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
            <CardContent className='text-xs font-medium text-[#2EC4B6]'>{q.s}</CardContent>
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
                  passed === results.length ? 'text-emerald-600' : 'text-red-600'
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
                            <span className='text-emerald-600'>
                              ✓ <span className='text-muted-foreground text-[10px]'>{r.ms}ms</span>
                            </span>
                          ) : (
                            <span className='text-red-600'>✗ {r?.error}</span>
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
    </div>
  );
}
