'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { PolicyChange } from '@/platform/ops/policy-change';
import { useGeminiSession } from '@/platform/voice/use-gemini-session';
import { ToneBadge, tone, type Tone } from '@/features/studio/studio-ui';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { GapsPanel } from './gaps-panel';
import {
  OpsRequestError,
  useChangeAction,
  useGaps,
  useOpsState,
  useProposeText
} from './use-ops-changes';

const EXAMPLES = [
  'Ücret iadesi yılda bir değil, iki kez olsun.',
  'Kartla ilgili itiraz süresi 180 gün olsun.',
  '"basına gideceğim" diyen müşteriyi direkt temsilciye aktar.',
  'Tek seferde en fazla 1.000 TL ücret iadesi yapılabilsin.',
  'Kart limit değişikliği isteyen müşterilerimiz bunu sadece mobil uygulamadan yapabilsin.'
];

/** What the right panel shows for the latest request that did not become a change. */
type Attempt =
  | { kind: 'pending'; utterance: string }
  | { kind: 'refused'; utterance: string; message: string; why?: string; need?: string };

function NotAKnob({ a }: { a: Extract<Attempt, { kind: 'refused' }> }) {
  return (
    <div className='space-y-3'>
      <blockquote className='border-brand bg-muted/40 rounded-r-md border-l-4 px-3 py-2 text-sm'>
        “{a.utterance}”
      </blockquote>
      <div className={cn('space-y-2 rounded-md border p-3 text-sm', tone.warning.box)}>
        <div className={cn('flex items-center gap-2 font-semibold', tone.warning.text)}>
          <Icons.warning className='size-4' />
          {a.why ? 'Not a policy knob' : 'Not changed'}
        </div>
        <div>{a.why ?? a.message}</div>
        {a.need && (
          <div>
            <span className='font-medium'>What’s needed: </span>
            {a.need}
          </div>
        )}
        <div className='text-muted-foreground text-xs'>
          Nothing in the bank pack changed. Customers are not affected.
        </div>
      </div>
    </div>
  );
}

const STATUS: Record<PolicyChange['status'], { label: string; t: Tone }> = {
  proposed: { label: 'Proposed', t: 'brand' },
  evaluating: { label: 'Running evals', t: 'brand' },
  gated: { label: 'Evals green · awaiting test team', t: 'warning' },
  blocked: { label: 'Blocked by evals', t: 'danger' },
  approved: { label: 'Approved · ready to ship', t: 'success' },
  live: { label: 'Live on all channels', t: 'success' },
  rejected: { label: 'Rejected', t: 'danger' },
  rolled_back: { label: 'Rolled back', t: 'warning' }
};

const DECISION_LABEL: Record<string, string> = {
  allow: 'allowed',
  confirm: 'offered (customer confirms)',
  deny: 'refused',
  escalate: 'to a human'
};

/** Status label that never calls a partly failing suite "green". */
function statusOf(c: PolicyChange) {
  const st = STATUS[c.status];
  if (
    c.status === 'gated' &&
    c.gate &&
    c.gate.candidatePassed + (c.gate.superseded?.length ?? 0) < c.gate.total
  )
    return { label: 'No regressions · awaiting test team', t: 'warning' as Tone };
  return st;
}

const time = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';

function Step({
  n,
  title,
  done,
  active,
  children
}: {
  n: number;
  title: string;
  done: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className='relative flex gap-3'>
      <div
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
          done ? tone.success.badge : active ? tone.brand.badge : 'text-muted-foreground'
        )}
      >
        {done ? <Icons.check className='size-3.5' /> : n}
      </div>
      <div className='min-w-0 flex-1 space-y-2 pb-5'>
        <div className='text-sm font-semibold'>{title}</div>
        {children}
      </div>
    </div>
  );
}

function ChangePipeline({ c, bankName }: { c: PolicyChange; bankName: string }) {
  const act = useChangeAction();
  const [approver, setApprover] = useState('Selin Kaya · Test ekibi');
  const g = c.gate;
  const after = ['approved', 'live', 'rolled_back'];
  return (
    <div>
      <Step n={1} title='What the bank said' done>
        <blockquote className='border-brand bg-muted/40 rounded-r-md border-l-4 px-3 py-2 text-sm'>
          “{c.provenance.utterance}”
          <div className='text-muted-foreground mt-1 text-xs'>
            {c.provenance.speaker}
            {c.provenance.role && ` · ${c.provenance.role}`} · {time(c.provenance.at)} ·{' '}
            {c.provenance.channel === 'voice' ? 'spoken to the ops agent' : 'typed'} · read by{' '}
            {c.engine}
          </div>
        </blockquote>
      </Step>

      <Step n={2} title={`Bank pack change · ${bankName}`} done>
        <div className='text-sm'>{c.summary.en.replace(`${bankName} · `, '')}</div>
        <pre className='bg-muted max-h-56 overflow-auto rounded-md p-2 font-mono text-[11px] leading-relaxed'>
          {c.diff.map((d, i) => (
            <div
              key={i}
              className={cn(
                'whitespace-pre-wrap',
                d.kind === '+' && tone.success.box,
                d.kind === '-' && cn(tone.danger.box, 'line-through opacity-70')
              )}
            >
              <span className='text-muted-foreground inline-block w-8 select-none'>{d.line}</span>
              {d.kind === ' ' ? ' ' : d.kind} {d.text}
            </div>
          ))}
        </pre>
        <p className='text-muted-foreground text-xs'>
          The sentence is written into the pack as the change’s provenance.
        </p>
      </Step>

      <Step
        n={3}
        title='Test scenarios written from the rule + full eval gate'
        done={!!g?.passed}
        active={!g || c.status === 'evaluating'}
      >
        {!g ? (
          <div className='text-muted-foreground flex items-center gap-2 text-sm'>
            <Icons.spinner className='size-4 animate-spin' /> Running…
          </div>
        ) : (
          <>
            <div className='space-y-1'>
              {g.generated.map((s) => (
                <div
                  key={s.id}
                  className={cn(
                    'flex items-start gap-2 rounded-md border px-2 py-1.5 text-xs',
                    s.passed ? tone.success.box : tone.danger.box
                  )}
                >
                  {s.passed ? (
                    <Icons.circleCheck
                      className={cn('mt-0.5 size-3.5 shrink-0', tone.success.text)}
                    />
                  ) : (
                    <Icons.circleX className={cn('mt-0.5 size-3.5 shrink-0', tone.danger.text)} />
                  )}
                  <div className='min-w-0 flex-1'>
                    <div>{s.title.tr}</div>
                    <div className='text-muted-foreground'>
                      today: {DECISION_LABEL[s.before]} → after: {DECISION_LABEL[s.after]}
                      {s.changed && (
                        <ToneBadge t='brand' className='ml-2 px-1 py-0 text-[10px]'>
                          behaviour changes
                        </ToneBadge>
                      )}
                    </div>
                    {s.line && <div className='mt-1 italic'>Customer hears: “{s.line.text}”</div>}
                  </div>
                </div>
              ))}
              {!g.generated.length && (
                <div className='text-muted-foreground text-xs'>
                  No boundary scenario for this knob; the full suite still gates it.
                </div>
              )}
            </div>
            <div className='flex flex-wrap items-center gap-2 text-xs'>
              <ToneBadge
                t={
                  g.regressions.length
                    ? 'danger'
                    : g.candidatePassed === g.total
                      ? 'success'
                      : 'warning'
                }
              >
                Eval suite {g.candidatePassed}/{g.total} · {g.regressions.length} regressions
              </ToneBadge>
              <span className='text-muted-foreground'>
                same suite on today’s pack: {g.baselinePassed}/{g.total} · {g.ms} ms
              </span>
            </div>
            {g.regressions.map((r) => (
              <div key={r.scenario} className={cn('text-xs', tone.danger.text)}>
                {r.title}: {r.error}
              </div>
            ))}
            {(g.superseded ?? []).length > 0 && (
              <div className={cn('rounded-md border p-2 text-xs', tone.brand.box)}>
                <div className={cn('font-medium', tone.brand.text)}>
                  {g.superseded!.length} suite scenario{g.superseded!.length > 1 ? 's' : ''}{' '}
                  replaced by this rule (they changed it on the call; now the customer is sent to
                  the app). The new scenarios above gate the new behaviour:
                </div>
                {g.superseded!.map((r) => (
                  <div key={r.scenario} className='text-muted-foreground truncate'>
                    {r.title}
                  </div>
                ))}
              </div>
            )}
            {(g.preexisting ?? []).length > 0 && (
              <div className={cn('rounded-md border p-2 text-xs', tone.warning.box)}>
                <div className={cn('font-medium', tone.warning.text)}>
                  {g.preexisting!.length} scenario{g.preexisting!.length > 1 ? 's' : ''} already
                  failing on today’s pack (not caused by this change; the test team sees them before
                  approving):
                </div>
                {g.preexisting!.map((r) => (
                  <div key={r.scenario} className='text-muted-foreground truncate' title={r.error}>
                    {r.title}
                  </div>
                ))}
              </div>
            )}
            {g.probe && (
              <div className='rounded-md border p-2 text-xs'>
                <div className='font-medium'>
                  Demo customer {g.probe.customer} (clean isolated copy) {g.probe.ask}
                </div>
                <div className='text-muted-foreground'>today: {g.probe.before}</div>
                <div className={tone.success.text}>after: {g.probe.after}</div>
              </div>
            )}
          </>
        )}
      </Step>

      <Step
        n={4}
        title='Bank test team approves'
        done={after.includes(c.status)}
        active={c.status === 'gated'}
      >
        {!!c.lines?.length && (
          <div className='space-y-1'>
            <div className='text-muted-foreground text-xs'>
              Exact sentence customers will hear (bank-approved wording from the pack, spoken
              verbatim, never paraphrased by the model):
            </div>
            {c.lines.map((l) => (
              <div key={l.hash} className='bg-muted/40 rounded-md border px-2 py-1.5 text-xs'>
                “{l.text}”
                <span className='text-muted-foreground ml-1 font-mono'>
                  {l.ruleId} · #{l.hash}
                </span>
              </div>
            ))}
          </div>
        )}
        {c.approval ? (
          <div className='text-sm'>
            Approved by <b>{c.approval.by}</b> at {time(c.approval.at)}
            {c.approval.lineHashes.length > 0 &&
              ` · scenarios + ${c.approval.lineHashes.length} exact sentence${c.approval.lineHashes.length > 1 ? 's' : ''}`}
          </div>
        ) : c.status === 'gated' ? (
          <div className='flex flex-wrap items-center gap-2'>
            <Input
              value={approver}
              onChange={(e) => setApprover(e.target.value)}
              className='h-8 w-56 text-sm'
              aria-label='Approver'
            />
            <Button
              size='sm'
              disabled={act.isPending}
              onClick={() => act.mutate({ id: c.id, action: 'approve', by: approver })}
            >
              <Icons.badgeCheck className='size-4' />{' '}
              {c.lines?.length ? 'Approve scenarios + wording' : 'Approve scenarios'}
            </Button>
            <Button
              size='sm'
              variant='ghost'
              disabled={act.isPending}
              onClick={() => act.mutate({ id: c.id, action: 'reject' })}
            >
              Reject
            </Button>
          </div>
        ) : (
          <div className='text-muted-foreground text-xs'>
            {c.status === 'blocked'
              ? 'Cannot be approved: evals regressed.'
              : c.status === 'rejected'
                ? `Rejected${c.rejectedReason ? `: ${c.rejectedReason}` : ''}`
                : 'Opens once the eval gate is green. The ops agent cannot approve its own change.'}
          </div>
        )}
      </Step>

      <Step
        n={5}
        title='Live on every channel at once'
        done={c.status === 'live'}
        active={c.status === 'approved'}
      >
        {c.status === 'approved' && (
          <Button
            size='sm'
            disabled={act.isPending}
            onClick={() => act.mutate({ id: c.id, action: 'ship' })}
          >
            <Icons.rocket className='size-4' /> Ship to all channels
          </Button>
        )}
        {c.status === 'live' && (
          <div className='flex flex-wrap items-center gap-2 text-sm'>
            <span>
              Live since {time(c.shippedAt)}. Every channel’s next turn follows the new rule (no
              restart).
            </span>
            <Button
              size='sm'
              variant='outline'
              nativeButton={false}
              render={<Link href={`/call?bank=${c.bankId}&lang=tr`} target='_blank' />}
            >
              <Icons.phoneCall className='size-4' /> Call as a customer
            </Button>
            <Button
              size='sm'
              variant='ghost'
              disabled={act.isPending}
              onClick={() => act.mutate({ id: c.id, action: 'rollback' })}
            >
              <Icons.undo className='size-4' /> Roll back
            </Button>
          </div>
        )}
        {c.propagation && (
          <div
            className={cn(
              'mt-2 rounded-md border p-2 text-xs',
              c.propagation.ok ? tone.success.box : tone.danger.box
            )}
          >
            <div className='mb-1 font-medium'>
              {c.propagation.ok
                ? `Propagated to ${c.propagation.channels.length} channels in one step · pack v${c.propagation.packVersion}`
                : `Propagation check failed on ${c.propagation.channels.filter((x) => !x.ok).length} channel(s)`}
            </div>
            <div className='grid gap-0.5 sm:grid-cols-2'>
              {c.propagation.channels.map((ch) => (
                <div key={ch.id} className='flex items-start gap-1.5' title={ch.entry}>
                  {ch.ok ? (
                    <Icons.circleCheck
                      className={cn('mt-0.5 size-3.5 shrink-0', tone.success.text)}
                    />
                  ) : (
                    <Icons.circleX className={cn('mt-0.5 size-3.5 shrink-0', tone.danger.text)} />
                  )}
                  <span>
                    {ch.label}
                    <span className='text-muted-foreground'> · {ch.detail}</span>
                  </span>
                </div>
              ))}
            </div>
            <div className='text-muted-foreground mt-1'>
              No channel keeps its own copy of the rule: all read one pack, swapped in a single
              step, so there is no moment where two channels answer differently.
            </div>
          </div>
        )}
        {c.status === 'rolled_back' && (
          <div className='text-muted-foreground text-xs'>
            Rolled back at {time(c.rolledBackAt)}.
          </div>
        )}
      </Step>
    </div>
  );
}

export function TalkView() {
  const { data, error } = useOpsState();
  const propose = useProposeText();
  const [speaker, setSpeaker] = useState('Zeynep Arslan');
  const [role, setRole] = useState('Kart Operasyon Müdürü');
  const [lang, setLang] = useState<'tr' | 'en'>('tr');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [tab, setTab] = useState('pipeline');
  const gaps = useGaps();
  const gapCount = gaps.data ? gaps.data.gaps.length + gaps.data.requests.length : undefined;
  const voice = useGeminiSession({
    mode: 'hands-free',
    lang,
    channel: 'web',
    autoGreet: true,
    sessionUrl: '/api/ops/voice/session',
    apiBase: '/api/ops/voice',
    sessionBody: { bankId: data?.bankId, speaker, role },
    record: false,
    greetText: '[The ops lead is connected. Greet them now as instructed.]'
  });
  const live = voice.state === 'live' || voice.state === 'connecting';
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [voice.transcript.length, voice.toolEvents.length]);

  // Voice: the latest tool result decides the panel (a refusal must not leave the previous change on screen).
  const lastTool = voice.toolEvents.at(-1);
  useEffect(() => {
    if (!lastTool?.result) return;
    const r = lastTool.result as { error?: string; why?: string; next?: string; id?: string };
    const said = [...voice.transcript].reverse().find((t) => t.role === 'user')?.text ?? '';
    if (lastTool.name === 'note_platform_request')
      setAttempt({
        kind: 'refused',
        utterance: said,
        message: r.why ?? '',
        why: r.why,
        need: r.next
      });
    else if (lastTool.name === 'propose_policy_change') {
      if (r.error) setAttempt({ kind: 'refused', utterance: said, message: r.error });
      else {
        setAttempt(null);
        setSelected(null);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastTool?.id, lastTool?.result]);

  const changes = data?.changes ?? [];
  const current = useMemo(
    () => changes.find((c) => c.id === selected) ?? changes[0],
    [changes, selected]
  );

  const submit = (t: string) => {
    const s = t.trim();
    if (!s) return;
    setText('');
    setSelected(null);
    setTab('pipeline');
    if (voice.state === 'live') return voice.sendText(s);
    setAttempt({ kind: 'pending', utterance: s });
    propose.mutate(
      { utterance: s, speaker, role },
      {
        onSuccess: (c) => {
          setAttempt(null);
          setSelected(c.id);
        },
        onError: (e) => {
          const u = e instanceof OpsRequestError ? e.unmapped : undefined;
          setAttempt({
            kind: 'refused',
            utterance: s,
            message: e.message,
            why: u?.why[lang],
            need: u?.need[lang]
          });
        }
      }
    );
  };

  const empty = !voice.transcript.length && !voice.toolEvents.length;
  const examples = (
    <div className='flex flex-wrap gap-1.5'>
      {EXAMPLES.map((x) => (
        <button
          key={x}
          type='button'
          onClick={() => submit(x)}
          disabled={propose.isPending}
          className='hover:bg-muted bg-background rounded-full border px-2.5 py-1 text-left text-xs'
        >
          {x}
        </button>
      ))}
    </div>
  );

  return (
    <div className='grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'>
      <Card>
        <CardHeader>
          <CardTitle className='flex items-center gap-2'>
            <Icons.mic className='size-5' /> Talk to the ops agent
          </CardTitle>
          <CardDescription>
            The bank’s operations lead says a rule in plain words. It becomes a tested pack change
            for {data?.bankName ?? 'the active bank'}, with the sentence as its source.
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='grid grid-cols-2 gap-2'>
            <Input
              value={speaker}
              onChange={(e) => setSpeaker(e.target.value)}
              aria-label='Speaker'
              disabled={live}
            />
            <Input
              value={role}
              onChange={(e) => setRole(e.target.value)}
              aria-label='Role'
              disabled={live}
            />
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            {live ? (
              <Button variant='destructive' onClick={() => voice.stop()}>
                <Icons.stop className='size-4' /> End
              </Button>
            ) : (
              <Button onClick={() => void voice.start()} disabled={!data}>
                <Icons.mic className='size-4' /> Start talking
              </Button>
            )}
            <div className='flex rounded-md border p-0.5 text-xs'>
              {(['tr', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type='button'
                  disabled={live}
                  onClick={() => setLang(l)}
                  className={cn(
                    'rounded px-2 py-1 uppercase',
                    lang === l && 'bg-muted font-semibold'
                  )}
                >
                  {l}
                </button>
              ))}
            </div>
            <span className='text-muted-foreground text-xs'>
              {voice.state === 'connecting' && 'Connecting…'}
              {voice.state === 'live' &&
                (voice.agentSpeaking
                  ? 'Agent speaking'
                  : voice.userSpeaking
                    ? 'Listening…'
                    : 'Live · Gemini Live')}
              {voice.state === 'error' && <span className={tone.danger.text}>{voice.error}</span>}
            </span>
          </div>

          <div
            ref={scroller}
            className={cn(
              'bg-muted/30 space-y-2 overflow-y-auto rounded-md border p-2 text-sm',
              !empty && 'h-64'
            )}
          >
            {empty && (
              <div className='flex flex-col gap-2 p-1'>
                <div className='text-muted-foreground text-xs'>
                  Speak, or type below (typing works without a microphone). Try one of these:
                </div>
                {examples}
              </div>
            )}
            {voice.transcript.map((t) => (
              <div
                key={t.id}
                className={cn('flex', t.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-lg px-2.5 py-1.5',
                    t.role === 'user'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-background border',
                    !t.final && 'opacity-70'
                  )}
                >
                  {t.text}
                </div>
              </div>
            ))}
            {voice.toolEvents.map((e) => (
              <div key={e.id} className='text-muted-foreground text-center text-[11px]'>
                ⚙ {e.name.replace(/_/g, ' ')}
                {e.result && (e.result as { error?: string }).error
                  ? ` · ${(e.result as { error?: string }).error}`
                  : e.result
                    ? ` · ${(e.result as { status?: string }).status ?? 'ok'}`
                    : ' …'}
              </div>
            ))}
          </div>

          <form
            className='flex gap-2'
            onSubmit={(e) => {
              e.preventDefault();
              submit(text);
            }}
          >
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder='e.g. Ücret iadesi yılda iki kez olsun'
            />
            <Button type='submit' disabled={propose.isPending || !text.trim()}>
              {propose.isPending ? (
                <Icons.spinner className='size-4 animate-spin' />
              ) : (
                <Icons.send className='size-4' />
              )}
            </Button>
          </form>
          {!empty && examples}
          <p className='text-muted-foreground text-xs'>
            The ops agent can only change whitelisted policy knobs. Platform guardrails (customer
            confirmation, read-back) are locked, and it cannot approve its own change.
          </p>
        </CardContent>
      </Card>

      <div className='space-y-4'>
        <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
          <TabsList>
            <TabsTrigger value='pipeline'>From sentence to live</TabsTrigger>
            <TabsTrigger value='gaps'>
              Gaps from handoffs{gapCount != null ? ` (${gapCount})` : ''}
            </TabsTrigger>
          </TabsList>
          <TabsContent value='pipeline'>
            <Card>
              <CardHeader>
                <CardTitle className='flex flex-wrap items-center gap-2'>
                  From sentence to live
                  {attempt?.kind === 'refused' ? (
                    <ToneBadge t='warning'>
                      {attempt.why ? 'Not a policy knob' : 'Not changed'}
                    </ToneBadge>
                  ) : attempt?.kind === 'pending' ? (
                    <ToneBadge t='brand'>Reading…</ToneBadge>
                  ) : (
                    current && (
                      <ToneBadge t={statusOf(current).t}>{statusOf(current).label}</ToneBadge>
                    )
                  )}
                </CardTitle>
                <CardDescription>
                  Said → pack diff → scenarios + evals → test team → live. Nothing reaches customers
                  before the gate is green and a person approves.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {error && <div className={cn('text-sm', tone.danger.text)}>{error.message}</div>}
                {attempt?.kind === 'refused' ? (
                  <NotAKnob a={attempt} />
                ) : attempt?.kind === 'pending' ? (
                  <div className='space-y-3'>
                    <blockquote className='border-brand bg-muted/40 rounded-r-md border-l-4 px-3 py-2 text-sm'>
                      “{attempt.utterance}”
                    </blockquote>
                    <div className='text-muted-foreground flex items-center gap-2 text-sm'>
                      <Icons.spinner className='size-4 animate-spin' /> Reading the rule, writing
                      scenarios and running the eval gate…
                    </div>
                  </div>
                ) : current ? (
                  <ChangePipeline c={current} bankName={data?.bankName ?? ''} />
                ) : (
                  <div className='text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm'>
                    No change yet. Say or type a rule on the left.
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value='gaps'>
            <Card>
              <CardHeader>
                <CardTitle>Gaps from handoffs</CardTitle>
                <CardDescription>
                  What callers wanted when the AI handed them to a person, and requests no knob
                  covers.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <GapsPanel
                  speaker={speaker}
                  role={role}
                  onTaught={(id) => {
                    setAttempt(null);
                    setSelected(id);
                    setTab('pipeline');
                  }}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {changes.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className='text-base'>Pack change log</CardTitle>
              <CardDescription>
                Every change keeps who said it, the tests it passed and who approved it.
              </CardDescription>
            </CardHeader>
            <CardContent className='space-y-1'>
              {changes.map((c) => (
                <button
                  key={c.id}
                  type='button'
                  onClick={() => {
                    setAttempt(null);
                    setSelected(c.id);
                    setTab('pipeline');
                  }}
                  className={cn(
                    'hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs',
                    current?.id === c.id && 'bg-muted'
                  )}
                >
                  <span className='text-muted-foreground w-10 tabular-nums'>
                    {time(c.createdAt)}
                  </span>
                  <span className='min-w-0 flex-1 truncate'>“{c.provenance.utterance}”</span>
                  <Badge variant='outline' className={tone[statusOf(c).t].badge}>
                    {statusOf(c).label}
                  </Badge>
                </button>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
