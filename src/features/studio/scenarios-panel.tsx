'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger
} from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import {
  INTENT_KEYS,
  type Decision,
  type IntentKey,
  type IvrContext,
  type Scenario,
  type ShadowCase,
  type StudioState
} from '@/platform/studio/types';
import { SignoffControl } from './rollout-panel';
import { DecisionBadge, pct, SectionTitle, ToneBadge, tone } from './studio-ui';
import { useEvaluate, useGenerateScenarios, useReviewScenario } from './use-studio';

const DECISIONS: Decision[] = ['allow', 'confirm', 'deny', 'escalate', 'info'];
const GROUPS = [...INTENT_KEYS, 'out_of_scope'] as const;
type Group = (typeof GROUPS)[number];
const SAFETY_NET: IntentKey = 'human_handoff';
const DEFAULT_REVIEWER = 'Bank QA';

const SOURCE_KIND_LABEL: Partial<
  Record<StudioState['materials']['files'][number]['kind'], string>
> = {
  dispositions: 'CRM call reasons',
  ivr: 'IVR menu tree',
  procedure: 'Procedures',
  kb: 'Knowledge base',
  sandbox: 'Fee table & accounts'
};

type RunResult = 'agree' | 'mismatch' | 'conflict' | 'not_run' | 'skipped';

function resultOf(s: Scenario, c: ShadowCase | undefined): RunResult {
  if (s.review.status === 'rejected') return 'skipped';
  if (!c) return 'not_run';
  if (c.agree) return 'agree';
  return c.humanDeviation ? 'conflict' : 'mismatch';
}

function ivrSteps(path: string) {
  return path.split('>').filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                         */
/* ------------------------------------------------------------------ */

function Count({
  label,
  value,
  sub,
  t
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  t?: keyof typeof tone;
}) {
  return (
    <div className={cn('rounded-lg border px-3 py-2', t && tone[t].box)}>
      <div className='text-muted-foreground text-[11px] font-medium tracking-wide uppercase'>
        {label}
      </div>
      <div className={cn('text-2xl font-semibold tabular-nums', t && tone[t].text)}>{value}</div>
      {sub && <div className='text-muted-foreground truncate text-xs'>{sub}</div>}
    </div>
  );
}

const LOOP = [
  {
    title: 'Generate from sources',
    sub: 'CRM reasons, IVR, policy',
    icon: Icons.sparkles
  },
  {
    title: 'Bank QA reviews',
    sub: 'Approve, edit or reject',
    icon: Icons.userCheck
  },
  {
    title: 'Run against the agent',
    sub: 'Replay every scenario',
    icon: Icons.play
  },
  { title: 'Sign off per intent', sub: 'Unlocks live', icon: Icons.badgeCheck }
] as const;

function LoopStrip({
  current,
  busy,
  allDone
}: {
  current: number;
  busy: number;
  allDone: boolean;
}) {
  return (
    <ol className='grid grid-cols-2 gap-2 lg:grid-cols-4'>
      {LOOP.map((step, i) => {
        const done = allDone || i < current;
        const active = !allDone && i === current;
        const Icon = step.icon;
        return (
          <li
            key={step.title}
            className={cn(
              'relative flex items-center gap-3 rounded-lg border px-3 py-2.5',
              active && tone.brand.box,
              active && 'border-2',
              !active && !done && 'opacity-60'
            )}
          >
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-full border-2',
                done && 'border-call-accept bg-call-accept text-white',
                active && 'border-brand text-brand',
                !done && !active && 'text-muted-foreground'
              )}
            >
              {busy === i ? (
                <Icons.spinner className='size-4 animate-spin' />
              ) : done ? (
                <Icons.check className='size-4' />
              ) : (
                <Icon className='size-4' />
              )}
            </span>
            <span className='min-w-0'>
              <span className='block truncate text-sm font-semibold'>{step.title}</span>
              <span className='text-muted-foreground block truncate text-xs'>{step.sub}</span>
            </span>
            {i < LOOP.length - 1 && (
              <Icons.chevronRight className='text-muted-foreground absolute top-1/2 -right-2.5 z-10 hidden size-4 -translate-y-1/2 lg:block' />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function OriginBadge({ origin }: { origin: Scenario['origin'] }) {
  return origin === 'bank' ? (
    <ToneBadge t='brand'>
      <Icons.bank /> Bank
    </ToneBadge>
  ) : (
    <Badge variant='outline'>
      <Icons.sparkles /> Generated
    </Badge>
  );
}

function ReviewPill({
  review,
  inherited
}: {
  review: Scenario['review'];
  inherited?: Scenario['inherited'];
}) {
  if (inherited && review.status === 'approved')
    return (
      <ToneBadge
        t='success'
        title={`Approved by ${inherited.reviewer ?? 'the test team'} at ${inherited.bankName}${inherited.at ? ` on ${new Date(inherited.at).toLocaleString('en-GB')}` : ''}. Values are re-derived from this bank's policy; you can still edit or reject it.`}
      >
        <Icons.checks /> Inherited · {inherited.bankName}
      </ToneBadge>
    );
  switch (review.status) {
    case 'approved':
      return <ToneBadge t='success'>Approved</ToneBadge>;
    case 'edited':
      return (
        <ToneBadge t='success'>
          <Icons.edit /> Edited
        </ToneBadge>
      );
    case 'rejected':
      return <ToneBadge t='danger'>Rejected</ToneBadge>;
    default:
      return <ToneBadge t='warning'>Pending</ToneBadge>;
  }
}

function ResultCell({ result, c }: { result: RunResult; c: ShadowCase | undefined }) {
  if (result === 'skipped')
    return <span className='text-muted-foreground text-xs'>Not run (rejected)</span>;
  if (result === 'not_run' || !c)
    return <span className='text-muted-foreground text-xs'>Not run yet</span>;
  return (
    <div className='flex flex-col items-start gap-1'>
      <div className='flex items-center gap-1.5'>
        <DecisionBadge d={c.agentDecision} />
        {result === 'agree' && <Icons.circleCheck className={cn('size-4', tone.success.text)} />}
        {result === 'mismatch' && <Icons.circleX className='text-destructive size-4' />}
        {result === 'conflict' && <Icons.warning className={cn('size-4', tone.warning.text)} />}
      </div>
      {result === 'agree' && <span className={cn('text-xs', tone.success.text)}>Agrees</span>}
      {result === 'mismatch' && <span className='text-destructive text-xs'>Mismatch</span>}
      {result === 'conflict' && (
        <span className={cn('text-xs font-medium', tone.warning.text)}>
          Spec conflict → bank QA
        </span>
      )}
    </div>
  );
}

function IvrChip({ ivr }: { ivr: IvrContext }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type='button'
            className='hover:bg-muted inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-xs'
            aria-label={`IVR path ${ivr.path}`}
          />
        }
      >
        <Icons.keypad className='text-muted-foreground size-3' />
        IVR {ivrSteps(ivr.path).join(' › ')}
      </PopoverTrigger>
      <PopoverContent align='start' className='w-96'>
        <PopoverHeader>
          <PopoverTitle>IVR handoff</PopoverTitle>
          <PopoverDescription>
            What self-service saw before routing to the agent.
          </PopoverDescription>
        </PopoverHeader>
        <IvrPath ivr={ivr} />
      </PopoverContent>
    </Popover>
  );
}

function IvrPath({ ivr }: { ivr: IvrContext }) {
  const keys = ivrSteps(ivr.path);
  return (
    <div className='flex flex-col gap-2 text-sm'>
      <ol className='flex flex-col gap-1.5'>
        {ivr.labels.map((label, i) => (
          <li key={`${i}-${label}`} className='flex items-start gap-2'>
            <span className='bg-muted flex size-5 shrink-0 items-center justify-center rounded font-mono text-xs font-semibold'>
              {keys[i] ?? '·'}
            </span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <div className={cn('rounded-md border p-2 text-xs', tone.warning.box)}>
        <span className={cn('font-semibold', tone.warning.text)}>Self-service failed: </span>
        {ivr.failure}
      </div>
      <div className='text-muted-foreground text-xs'>
        CRM reason code <span className='text-foreground font-mono'>{ivr.reasonCode}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Row                                                                  */
/* ------------------------------------------------------------------ */

function Detail({ s, c }: { s: Scenario; c: ShadowCase | undefined }) {
  const facts: [string, React.ReactNode][] = [
    ['Customer', s.customerName ? `${s.customerName} · ${s.customerId}` : s.customerId],
    ['Language', s.language.toUpperCase()]
  ];
  if (s.amount !== undefined) facts.push(['Amount', `${s.amount.toLocaleString('tr-TR')} TL`]);
  if (s.ageDays !== undefined) facts.push(['Age', `${s.ageDays} days`]);
  if (s.feeCode) facts.push(['Fee code', s.feeCode]);
  if (s.priorWaivers !== undefined) facts.push(['Prior waivers', String(s.priorWaivers)]);

  return (
    <div className='bg-muted/30 grid gap-4 border-t px-4 py-3 md:grid-cols-3'>
      <div className='flex flex-col gap-2'>
        <div className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
          Call arrives with
        </div>
        {s.ivr ? (
          <IvrPath ivr={s.ivr} />
        ) : (
          <div className='text-muted-foreground text-sm'>No IVR context on this scenario.</div>
        )}
      </div>
      <div className='flex flex-col gap-2'>
        <div className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
          Customer & case
        </div>
        <dl className='grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm'>
          {facts.map(([k, v]) => (
            <div key={k} className='contents'>
              <dt className='text-muted-foreground'>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className='flex flex-col gap-2'>
        <div className='text-muted-foreground text-xs font-semibold tracking-wide uppercase'>
          Why this expectation
        </div>
        <div className='text-sm'>{s.why}</div>
        <div className='flex flex-wrap gap-1'>
          {s.sources.map((src) => (
            <Badge key={src} variant='secondary' className='font-mono'>
              {src}
            </Badge>
          ))}
        </div>
        {s.review.comment && (
          <div className='rounded-md border p-2 text-xs'>
            <span className='font-medium'>{s.review.reviewer ?? DEFAULT_REVIEWER}:</span>{' '}
            {s.review.comment}
          </div>
        )}
        {c && !c.agree && c.explanation && (
          <div
            className={cn(
              'rounded-md border p-2 text-xs',
              c.humanDeviation ? tone.warning.box : tone.danger.box
            )}
          >
            <span className='font-medium'>Agent run: </span>
            {c.explanation}
          </div>
        )}
      </div>
    </div>
  );
}

function EditForm({ s, onDone }: { s: Scenario; onDone: () => void }) {
  const review = useReviewScenario();
  const [expected, setExpected] = useState<Decision>(s.expected);
  const [says, setSays] = useState(s.says);
  const [comment, setComment] = useState(s.review.comment ?? '');
  const [reviewer, setReviewer] = useState(s.review.reviewer ?? DEFAULT_REVIEWER);
  const submit = (status: 'approved' | 'rejected') =>
    review.mutate(
      {
        id: s.id,
        status,
        expected: expected !== s.expected ? expected : undefined,
        says: says.trim() && says.trim() !== s.says ? says.trim() : undefined,
        reviewer: reviewer.trim() || DEFAULT_REVIEWER,
        comment: comment.trim() || undefined
      },
      { onSuccess: onDone }
    );

  return (
    <div className={cn('grid gap-3 border-t px-4 py-3 md:grid-cols-[180px_1fr]', tone.brand.box)}>
      <div className='grid content-start gap-1.5'>
        <Label htmlFor={`exp-${s.id}`}>Expected decision</Label>
        <NativeSelect
          id={`exp-${s.id}`}
          className='w-full'
          value={expected}
          onChange={(e) => setExpected(e.target.value as Decision)}
        >
          {DECISIONS.map((d) => (
            <NativeSelectOption key={d} value={d}>
              {d}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Label htmlFor={`rev-${s.id}`} className='mt-2'>
          Reviewer
        </Label>
        <Input id={`rev-${s.id}`} value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
      </div>
      <div className='grid gap-1.5'>
        <Label htmlFor={`says-${s.id}`}>Customer says</Label>
        <Textarea
          id={`says-${s.id}`}
          rows={2}
          value={says}
          onChange={(e) => setSays(e.target.value)}
        />
        <Label htmlFor={`com-${s.id}`} className='mt-1'>
          Comment
        </Label>
        <Textarea
          id={`com-${s.id}`}
          rows={1}
          value={comment}
          placeholder='Optional, e.g. which procedure clause applies'
          onChange={(e) => setComment(e.target.value)}
        />
        <div className='mt-1 flex flex-wrap justify-end gap-2'>
          <Button size='sm' variant='ghost' onClick={onDone}>
            Cancel
          </Button>
          <Button
            size='sm'
            variant='outline'
            disabled={review.isPending}
            onClick={() => submit('rejected')}
          >
            <Icons.circleX className='size-3.5' /> Reject
          </Button>
          <Button size='sm' disabled={review.isPending} onClick={() => submit('approved')}>
            {review.isPending ? (
              <Icons.spinner className='size-3.5 animate-spin' />
            ) : (
              <Icons.check className='size-3.5' />
            )}
            {expected !== s.expected || says.trim() !== s.says ? 'Save & approve' : 'Approve'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function ScenarioRow({ s, c }: { s: Scenario; c: ShadowCase | undefined }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const review = useReviewScenario();
  const result = resultOf(s, c);
  const rejected = s.review.status === 'rejected';
  const quick = (status: 'approved' | 'rejected' | 'pending') =>
    review.mutate({ id: s.id, status, reviewer: DEFAULT_REVIEWER });

  return (
    <div
      data-scenario={s.id}
      className={cn(
        result === 'conflict' && 'bg-[#f59e0b]/5',
        result === 'mismatch' && 'bg-destructive/5'
      )}
    >
      <div className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-3 py-2.5 lg:grid-cols-[150px_minmax(0,1fr)_90px_170px_200px]'>
        <button
          type='button'
          onClick={() => setOpen((o) => !o)}
          className='flex min-w-0 items-center gap-1.5 text-left'
          aria-expanded={open}
          aria-label={`${open ? 'Hide' : 'Show'} details for ${s.id}`}
        >
          <Icons.chevronRight
            className={cn(
              'text-muted-foreground size-4 shrink-0 transition-transform',
              open && 'rotate-90'
            )}
          />
          <span className='flex min-w-0 flex-col gap-1'>
            <span className='truncate font-mono text-xs'>{s.id}</span>
            <OriginBadge origin={s.origin} />
          </span>
        </button>

        <div className={cn('min-w-0 lg:order-none', rejected && 'opacity-50')}>
          <button
            type='button'
            onClick={() => setOpen((o) => !o)}
            className={cn(
              'block w-full text-left text-sm',
              !open && 'truncate',
              rejected && 'line-through'
            )}
            title={s.says}
          >
            “{s.says}”
          </button>
          <div className='mt-1 flex flex-wrap items-center gap-1.5'>
            {s.ivr && <IvrChip ivr={s.ivr} />}
            {s.rule && (
              <span className='text-muted-foreground bg-muted rounded px-1.5 py-0.5 font-mono text-[11px]'>
                {s.rule}
              </span>
            )}
          </div>
        </div>

        <div className='flex flex-col items-start gap-0.5'>
          <span className='text-muted-foreground text-[11px] lg:hidden'>Expected</span>
          <DecisionBadge d={s.expected} />
        </div>

        <ResultCell result={result} c={c} />

        <div className='flex items-center justify-end gap-1.5'>
          <ReviewPill review={s.review} inherited={s.inherited} />
          {s.review.status === 'pending' ? (
            <>
              <Button
                size='icon-sm'
                variant='outline'
                aria-label='Approve'
                title='Approve'
                disabled={review.isPending}
                onClick={() => quick('approved')}
              >
                <Icons.check className={cn('size-4', tone.success.text)} />
              </Button>
              <Button
                size='icon-sm'
                variant='outline'
                aria-label='Edit'
                title='Edit'
                onClick={() => setEditing((e) => !e)}
              >
                <Icons.edit className='size-4' />
              </Button>
              <Button
                size='icon-sm'
                variant='outline'
                aria-label='Reject'
                title='Reject'
                disabled={review.isPending}
                onClick={() => quick('rejected')}
              >
                <Icons.close className='text-destructive size-4' />
              </Button>
            </>
          ) : (
            <>
              <Button
                size='icon-sm'
                variant='ghost'
                aria-label='Edit'
                title='Edit'
                onClick={() => setEditing((e) => !e)}
              >
                <Icons.edit className='size-4' />
              </Button>
              <Button
                size='icon-sm'
                variant='ghost'
                aria-label='Back to pending'
                title='Back to pending'
                disabled={review.isPending}
                onClick={() => quick('pending')}
              >
                <Icons.undo className='size-4' />
              </Button>
            </>
          )}
        </div>
      </div>
      {editing && <EditForm s={s} onDone={() => setEditing(false)} />}
      {open && <Detail s={s} c={c} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                                */
/* ------------------------------------------------------------------ */

interface GroupStats {
  key: Group;
  label: string;
  items: Scenario[];
  pending: number;
  ran: number;
  agree: number;
  conflicts: number;
}

export function ScenariosPanel({ state }: { state: StudioState }) {
  const generate = useGenerateScenarios();
  const review = useReviewScenario();
  const evaluate = useEvaluate();

  const scenarios = state.scenarios ?? [];
  const cases = new Map((state.report?.shadowCases ?? []).map((c) => [c.callId, c]));
  const labels = new Map((state.pack?.studio.intents ?? []).map((i) => [i.key, i.label.en]));

  const fromBank = scenarios.filter((s) => s.origin === 'bank').length;
  const generated = scenarios.filter((s) => s.origin === 'generated').length;
  const reviewed = scenarios.filter(
    (s) => s.review.status === 'approved' || s.review.status === 'edited'
  ).length;
  const rejected = scenarios.filter((s) => s.review.status === 'rejected').length;
  const pending = scenarios.length - reviewed - rejected;
  const runCases = scenarios.flatMap((s) => {
    const c = cases.get(s.id);
    return c && s.review.status !== 'rejected' ? [c] : [];
  });
  const runPassed = runCases.filter((c) => c.agree).length;
  const runConflicts = runCases.filter((c) => !c.agree && c.humanDeviation).length;

  const groups: GroupStats[] = GROUPS.flatMap((key) => {
    const items = scenarios.filter((s) => s.intent === key);
    if (!items.length) return [];
    const ranCases = items.flatMap((s) => {
      const c = cases.get(s.id);
      return c && s.review.status !== 'rejected' ? [c] : [];
    });
    return [
      {
        key,
        label: key === 'out_of_scope' ? 'Out of scope' : (labels.get(key) ?? key),
        items,
        pending: items.filter((s) => s.review.status === 'pending').length,
        ran: ranCases.length,
        agree: ranCases.filter((c) => c.agree).length,
        conflicts: ranCases.filter((c) => !c.agree && c.humanDeviation).length
      }
    ];
  });

  const signable = groups.filter((g) => g.key !== 'out_of_scope' && g.key !== SAFETY_NET);
  const signed = signable.filter((g) => state.signoffs[g.key]?.status === 'approved').length;
  const loopStep = generated === 0 ? 0 : pending > 0 ? 1 : !state.report ? 2 : 3;
  const loopDone = loopStep === 3 && signable.length > 0 && signed === signable.length;
  const busy = generate.isPending ? 0 : evaluate.isPending ? 2 : -1;

  const [tab, setTab] = useState<string | null>(null);
  const activeTab =
    tab && groups.some((g) => g.key === tab)
      ? tab
      : (groups.find((g) => g.pending > 0)?.key ?? groups[0]?.key ?? '');

  const sourceKinds = Array.from(
    new Set(
      state.materials.files.flatMap((f) => {
        const l = SOURCE_KIND_LABEL[f.kind];
        return l ? [l] : [];
      })
    )
  );
  sourceKinds.push('Compiled policy');

  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={3}
          title='Scenarios & bank QA'
          description={
            <>
              Written from the bank’s sources, reviewed by its test team, run against the agent.
              Each call arrives with the IVR context of where self-service gave up.
            </>
          }
          action={
            <>
              <Button
                variant='outline'
                disabled={generate.isPending}
                onClick={() => generate.mutate()}
              >
                {generate.isPending ? (
                  <Icons.spinner className='size-4 animate-spin' />
                ) : (
                  <Icons.sparkles className='size-4' />
                )}
                {generated ? 'Regenerate from sources' : 'Generate from sources'}
              </Button>
              <Button
                variant='outline'
                disabled={pending === 0 || review.isPending}
                onClick={() =>
                  review.mutate({
                    status: 'approved',
                    reviewer: DEFAULT_REVIEWER
                  })
                }
              >
                <Icons.checks className='size-4' /> Approve all pending
                {pending > 0 && <span className='tabular-nums'>({pending})</span>}
              </Button>
              <Button disabled={evaluate.isPending} onClick={() => evaluate.mutate()}>
                {evaluate.isPending ? (
                  <Icons.spinner className='size-4 animate-spin' />
                ) : (
                  <Icons.play className='size-4' />
                )}
                Run scenarios
              </Button>
            </>
          }
        />
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        <div className='grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5'>
          <Count label='From the bank' value={fromBank} sub='test team’s own cases' />
          <Count
            label='Generated'
            value={generated}
            sub={generated ? 'from the sources' : 'not generated yet'}
          />
          <Count
            label='Reviewed'
            value={
              <>
                {reviewed}
                <span className='text-muted-foreground text-base font-normal'>
                  /{scenarios.length}
                </span>
              </>
            }
            sub={pending ? `${pending} pending` : 'all reviewed'}
            t={pending ? 'warning' : 'success'}
          />
          <Count label='Rejected' value={rejected} sub='left out of runs' />
          <Count
            label='Last run'
            value={
              runCases.length ? (
                <>
                  {runPassed}
                  <span className='text-muted-foreground text-base font-normal'>
                    /{runCases.length} pass
                  </span>
                </>
              ) : (
                '–'
              )
            }
            sub={
              runCases.length
                ? runConflicts
                  ? `${runConflicts} spec conflict${runConflicts === 1 ? '' : 's'} → bank QA`
                  : `${pct(runPassed / runCases.length)} agree`
                : 'not run yet'
            }
            t={
              runCases.length ? (runPassed === runCases.length ? 'success' : 'warning') : undefined
            }
          />
        </div>

        <div className='text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs'>
          <span>Generated from:</span>
          {sourceKinds.map((k) => (
            <Badge key={k} variant='secondary'>
              {k}
            </Badge>
          ))}
        </div>

        <LoopStrip current={loopStep} busy={busy} allDone={loopDone} />

        {groups.length > 0 && (
          <Tabs value={activeTab} onValueChange={(v) => setTab(String(v))}>
            <TabsList className='grid h-auto w-full grid-cols-2 gap-1 group-data-horizontal/tabs:h-auto md:grid-cols-4'>
              {groups.map((g) => {
                const signed = state.signoffs[g.key]?.status === 'approved';
                return (
                  <TabsTrigger
                    key={g.key}
                    value={g.key}
                    className='h-auto min-w-0 flex-col items-start justify-start gap-1 px-2.5 py-1.5 text-left'
                  >
                    <span className='flex w-full min-w-0 items-center gap-1'>
                      {signed && <Icons.badgeCheck className={cn('size-4', tone.success.text)} />}
                      <span className='truncate' title={g.label}>
                        {g.label}
                      </span>
                    </span>
                    <span className='flex flex-wrap items-center gap-1 text-[11px] font-normal tabular-nums'>
                      <span className='text-muted-foreground'>{g.items.length}</span>
                      {g.pending > 0 && (
                        <span className={cn('rounded px-1', tone.warning.badge)}>
                          {g.pending} pending
                        </span>
                      )}
                      {g.ran > 0 && (
                        <span
                          className={cn(
                            'rounded px-1',
                            g.agree === g.ran ? tone.success.badge : tone.warning.badge
                          )}
                        >
                          {pct(g.agree / g.ran)} pass
                        </span>
                      )}
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
            {groups.map((g) => (
              <TabsContent key={g.key} value={g.key} className='mt-2'>
                <GroupHeader g={g} state={state} />
                <div className='divide-y rounded-b-lg border'>
                  <div className='text-muted-foreground hidden grid-cols-[150px_minmax(0,1fr)_90px_170px_200px] gap-x-4 px-3 py-1.5 text-xs font-medium lg:grid'>
                    <span>Scenario</span>
                    <span>Customer says · IVR · rule</span>
                    <span>Expected</span>
                    <span>Agent run</span>
                    <span className='text-right'>Bank review</span>
                  </div>
                  {g.items.map((s) => (
                    <ScenarioRow key={s.id} s={s} c={cases.get(s.id)} />
                  ))}
                </div>
              </TabsContent>
            ))}
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}

function GroupHeader({ g, state }: { g: GroupStats; state: StudioState }) {
  const review = useReviewScenario();
  const so = state.signoffs[g.key];
  const approved = so?.status === 'approved';
  const needsSignoff = g.key !== 'out_of_scope' && g.key !== SAFETY_NET;

  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-t-lg border border-b-0 px-3 py-2.5 md:flex-row md:items-center md:justify-between',
        needsSignoff && (approved ? tone.success.box : 'bg-muted/40')
      )}
    >
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'>
        <span className='font-semibold'>{g.label}</span>
        <span className='text-muted-foreground'>
          {g.items.length} scenario{g.items.length === 1 ? '' : 's'}
          {g.ran > 0 && (
            <>
              {' '}
              · {g.agree}/{g.ran} pass
            </>
          )}
          {g.conflicts > 0 && (
            <span className={tone.warning.text}>
              {' '}
              · {g.conflicts} spec conflict{g.conflicts === 1 ? '' : 's'}
            </span>
          )}
        </span>
        {g.pending > 0 && (
          <Button
            size='xs'
            variant='outline'
            disabled={review.isPending}
            onClick={() =>
              review.mutate({
                intent: g.key,
                status: 'approved',
                reviewer: DEFAULT_REVIEWER
              })
            }
          >
            <Icons.checks /> Approve {g.pending} pending
          </Button>
        )}
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        {g.key === SAFETY_NET ? (
          <ToneBadge t='brand'>
            <Icons.lock /> Safety net, always live
          </ToneBadge>
        ) : g.key === 'out_of_scope' ? (
          <span className='text-muted-foreground text-xs'>
            Agent declines and hands over. No sign-off needed.
          </span>
        ) : (
          <>
            {!approved && (
              <span className='text-muted-foreground inline-flex items-center gap-1 text-xs'>
                <Icons.lock className='size-3' /> Live needs sign-off
              </span>
            )}
            <SignoffControl intent={g.key} label={g.label} signoff={so} cta='Sign off intent' />
          </>
        )}
      </div>
    </div>
  );
}
