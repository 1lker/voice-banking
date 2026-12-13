'use client';

import { useStudioState } from './use-studio';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { IntentKey, RolloutMode, StudioState } from '@/platform/studio/types';
import { useRollout } from './use-studio';
import { SectionTitle, ToneBadge, tone } from './studio-ui';

const MODES: RolloutMode[] = ['off', 'shadow', 'live'];

const HINT: Record<RolloutMode, string> = {
  off: 'Not offered',
  shadow: 'Humans handle the call, agent listens and is scored',
  live: 'Agent handles it end to end'
};

const PRESSED: Record<RolloutMode, string> = {
  off: 'aria-pressed:bg-muted aria-pressed:text-foreground',
  shadow:
    'aria-pressed:bg-[#f59e0b]/15 aria-pressed:text-[#b45309] dark:aria-pressed:text-[#fbbf24]',
  live: 'aria-pressed:bg-call-accept/15 aria-pressed:text-call-accept-pressed'
};

const SAFETY_NET: IntentKey = 'human_handoff';

export function DeployBanner({ callLink }: { callLink: string | null }) {
  return (
    <div className={cn('rounded-xl border-2 p-5', tone.success.box)}>
      <div className='flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between'>
        <div className='flex items-start gap-3'>
          <div className='bg-call-accept flex size-10 shrink-0 items-center justify-center rounded-full text-white'>
            <Icons.rocket className='size-5' />
          </div>
          <div>
            <div className='text-xl font-semibold'>
              {useStudioState().data?.pack?.config.name ?? 'The new bank'} is live on the platform,
              zero code changes
            </div>
            <div className='text-muted-foreground text-sm'>
              Same build, same runtime. Only the compiled bank pack and adapter mapping were loaded.
            </div>
          </div>
        </div>
        <div className='flex flex-wrap gap-2'>
          <Button
            disabled={!callLink}
            onClick={() => callLink && window.open(callLink, '_blank', 'noopener,noreferrer')}
          >
            <Icons.phoneCall className='size-4' /> Open phone call
          </Button>
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link href='/dashboard/agent' aria-label='Open voice agent' />}
          >
            <Icons.mic className='size-4' /> Open voice agent
          </Button>
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link href='/dashboard/console' aria-label='Operations console' />}
          >
            <Icons.activity className='size-4' /> Operations console
          </Button>
        </div>
      </div>
    </div>
  );
}

export function RolloutPanel({ state }: { state: StudioState }) {
  const rollout = useRollout();
  const [promoting, setPromoting] = useState(false);
  const intents = state.pack?.studio.intents ?? [];
  const reports = new Map((state.report?.intents ?? []).map((r) => [r.key, r]));

  const modeOf = (k: IntentKey): RolloutMode =>
    k === SAFETY_NET ? 'live' : (state.rollout[k] ?? 'off');
  const recOf = (k: IntentKey): RolloutMode =>
    k === SAFETY_NET ? 'live' : (reports.get(k)?.recommendation ?? 'shadow');

  const pending = intents.filter((i) => i.key !== SAFETY_NET && modeOf(i.key) !== recOf(i.key));

  const promoteAll = async () => {
    setPromoting(true);
    try {
      for (const i of pending) {
        await rollout.mutateAsync({ intent: i.key, mode: recOf(i.key) });
      }
    } catch {
      // toast already shown by the mutation
    } finally {
      setPromoting(false);
    }
  };

  const counts = MODES.map((m) => ({ m, n: intents.filter((i) => modeOf(i.key) === m).length }));

  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={4}
          title='Roll out, intent by intent'
          description='The bank decides what the agent may do. Changes apply to the next call, instantly.'
          action={
            <>
              <span className='text-muted-foreground text-xs'>
                {counts.map((c) => `${c.n} ${c.m}`).join(' · ')}
              </span>
              <Button onClick={promoteAll} disabled={promoting || pending.length === 0}>
                {promoting ? (
                  <Icons.spinner className='size-4 animate-spin' />
                ) : (
                  <Icons.bolt className='size-4' />
                )}
                Promote all recommended
              </Button>
            </>
          }
        />
      </CardHeader>
      <CardContent>
        <div className='divide-y rounded-lg border'>
          {intents.map((it) => {
            const mode = modeOf(it.key);
            const rec = recOf(it.key);
            const locked = it.key === SAFETY_NET;
            const report = reports.get(it.key);
            return (
              <div
                key={it.key}
                className='flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between'
              >
                <div className='min-w-0 flex-1'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='font-medium'>{it.label.en}</span>
                    {locked ? (
                      <ToneBadge t='brand'>
                        <Icons.lock /> Safety net, always live
                      </ToneBadge>
                    ) : (
                      <ToneBadge t={rec === 'live' ? 'success' : 'warning'}>
                        Recommended: {rec}
                      </ToneBadge>
                    )}
                    {report && report.shadow.calls > 0 && !locked && (
                      <span className='text-muted-foreground text-xs'>
                        {report.suite.passed}/{report.suite.total} evals
                      </span>
                    )}
                  </div>
                  <div className='text-muted-foreground mt-1 text-sm'>
                    {locked ? 'Any call can always reach a human agent.' : HINT[mode]}
                  </div>
                </div>
                <ToggleGroup
                  variant='outline'
                  spacing={0}
                  value={[mode]}
                  disabled={locked}
                  onValueChange={(v: string[]) => {
                    const next = v[0] as RolloutMode | undefined;
                    if (!next || next === mode) return;
                    rollout.mutate({ intent: it.key, mode: next });
                  }}
                  aria-label={`Rollout mode for ${it.label.en}`}
                >
                  {MODES.map((m) => (
                    <ToggleGroupItem
                      key={m}
                      value={m}
                      className={cn('w-20 capitalize', PRESSED[m])}
                    >
                      {m === 'live' && <Icons.bolt />}
                      {m === 'shadow' && <Icons.eye />}
                      {m === 'off' && <Icons.minus />}
                      {m}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
