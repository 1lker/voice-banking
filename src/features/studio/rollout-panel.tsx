'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger
} from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { IntentKey, RolloutMode, Signoff, StudioState } from '@/platform/studio/types';
import { useRollout, useSignoff, useStudioState } from './use-studio';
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

function SignoffPill({ signoff }: { signoff: Signoff | undefined }) {
  if (!signoff)
    return (
      <span className='text-muted-foreground inline-flex items-center gap-1 text-xs'>
        <Icons.circle className='size-3.5' /> Not reviewed
      </span>
    );
  if (signoff.status === 'approved')
    return (
      <ToneBadge t='success'>
        <Icons.userCheck /> Approved by {signoff.reviewer}
      </ToneBadge>
    );
  return (
    <ToneBadge t='warning'>
      <Icons.warning /> Changes requested
    </ToneBadge>
  );
}

/** The bank's test team reviews one intent: approve for live, or request changes. */
export function SignoffControl({
  intent,
  label,
  signoff,
  cta
}: {
  intent: IntentKey;
  label: string;
  signoff: Signoff | undefined;
  /** Trigger label when the intent has no review yet. */
  cta?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reviewer, setReviewer] = useState(signoff?.reviewer ?? 'Bank QA');
  const [comment, setComment] = useState('');
  const mutation = useSignoff();
  const submit = (status: Signoff['status']) =>
    mutation.mutate(
      { intent, reviewer: reviewer.trim() || 'Bank QA', status, comment },
      {
        onSuccess: () => {
          setOpen(false);
          setComment('');
        }
      }
    );

  return (
    <div className='flex items-center gap-2'>
      <SignoffPill signoff={signoff} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={<Button variant={cta && !signoff ? 'outline' : 'ghost'} size='xs' />}
        >
          {signoff ? 'Update' : (cta ?? 'Review')}
        </PopoverTrigger>
        <PopoverContent align='start' className='w-80'>
          <PopoverHeader>
            <PopoverTitle>Bank test team sign-off</PopoverTitle>
            <PopoverDescription>{label}: approve for live, or send it back.</PopoverDescription>
          </PopoverHeader>
          {signoff?.comment && (
            <div className='bg-muted/50 rounded-md border p-2 text-xs'>
              <span className='font-medium'>{signoff.reviewer}:</span> {signoff.comment}
            </div>
          )}
          <div className='grid gap-1.5'>
            <Label htmlFor={`reviewer-${intent}`}>Reviewer</Label>
            <Input
              id={`reviewer-${intent}`}
              value={reviewer}
              onChange={(e) => setReviewer(e.target.value)}
            />
          </div>
          <div className='grid gap-1.5'>
            <Label htmlFor={`comment-${intent}`}>Comment</Label>
            <Textarea
              id={`comment-${intent}`}
              rows={2}
              value={comment}
              placeholder='Optional'
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
          <div className='flex justify-end gap-2'>
            <Button
              size='sm'
              variant='outline'
              disabled={mutation.isPending}
              onClick={() => submit('changes_requested')}
            >
              Request changes
            </Button>
            <Button size='sm' disabled={mutation.isPending} onClick={() => submit('approved')}>
              {mutation.isPending ? (
                <Icons.spinner className='size-4 animate-spin' />
              ) : (
                <Icons.check className='size-4' />
              )}
              Approve
            </Button>
          </div>
        </PopoverContent>
      </Popover>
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

  const approved = (k: IntentKey) => k === SAFETY_NET || state.signoffs[k]?.status === 'approved';
  // Live only once the bank test team has approved; recommended-live intents wait in shadow.
  const targetOf = (k: IntentKey): RolloutMode =>
    recOf(k) === 'live' && approved(k) ? 'live' : 'shadow';
  const pending = intents.filter((i) => i.key !== SAFETY_NET && modeOf(i.key) !== targetOf(i.key));
  const awaiting = intents.filter((i) => recOf(i.key) === 'live' && !approved(i.key)).length;

  const promoteAll = async () => {
    setPromoting(true);
    try {
      for (const i of pending) {
        await rollout.mutateAsync({ intent: i.key, mode: targetOf(i.key) });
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
          n={5}
          title='Roll out, intent by intent'
          description={
            <>
              The bank decides what the agent may do. An intent goes live only after the bank’s test
              team signs it off; Promote all only takes approved intents live
              {awaiting > 0 && (
                <>
                  {' '}
                  ·{' '}
                  <span className={tone.warning.text}>
                    {awaiting} recommended intent{awaiting === 1 ? '' : 's'} awaiting sign-off
                  </span>
                </>
              )}
              .
            </>
          }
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
            const canLive = approved(it.key);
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
                  {!locked && (
                    <div className='mt-2 flex flex-wrap items-center gap-x-3 gap-y-1'>
                      <SignoffControl
                        intent={it.key}
                        label={it.label.en}
                        signoff={state.signoffs[it.key]}
                      />
                      {!canLive && (
                        <span className='text-muted-foreground inline-flex items-center gap-1 text-xs'>
                          <Icons.lock className='size-3' /> Live unlocks after sign-off
                        </span>
                      )}
                    </div>
                  )}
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
                      disabled={m === 'live' && !canLive && mode !== 'live'}
                      title={
                        m === 'live' && !canLive
                          ? 'Needs the bank test team’s sign-off first'
                          : undefined
                      }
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
        {(state.pack?.studio.platform?.length ?? 0) > 0 && (
          <div className='text-muted-foreground mt-4 rounded-lg border border-dashed p-3 text-xs leading-relaxed'>
            <span className='text-foreground font-medium'>
              Platform servicing tools, in shadow:{' '}
            </span>
            {state.pack!.studio.platform!.map((p, n) => (
              <span key={p.capability}>
                {n > 0 && ', '}
                {p.capability.replace(/_/g, ' ')} ({p.monthlyVolume.toLocaleString('en-US')}/mo)
              </span>
            ))}
            . The bank’s call reasons route to them and the pack enables them; they go live once the
            bank’s test team has scenarios and signs them off.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
