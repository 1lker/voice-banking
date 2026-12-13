'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

type Status = 'live' | 'shadow' | 'off';
type L = { tr?: string; en?: string };
interface Detail {
  intent: {
    id: string;
    domain: string;
    domainLabel?: L;
    label: L;
    description?: string;
    capability: string;
    status: Status;
    risk: string;
    examples: string[];
    answer?: L;
    policyRefs: string[];
    source: string;
    sourceCalls?: number;
  };
  action: {
    key: string;
    tool: string;
    description: L | null;
    enabled: boolean;
  };
  policy: {
    gate: string;
    global: string[];
    bankRules: { section: string; values: Record<string, unknown> } | null;
    escalation: { flagsRequiringHuman: string[]; triggerPhrases: string[] };
  };
  guards: {
    id: string;
    label: string;
    layer: string;
    stage: string;
    enabled: boolean;
    timing: { n: number; p50Ms: number };
  }[];
  evals: {
    examples: {
      say: string;
      top: string;
      score: number;
      ok: boolean;
      ms: number;
    }[];
    heldOut: { say: string; top: string; ok1: boolean; ok3: boolean } | null;
    cases: { say: string; want: string; got: string; ok: boolean }[];
  };
  perBank: {
    bankId: string;
    name: string;
    status: Status | null;
    actionEnabled: boolean;
  }[];
  custom: {
    added: boolean;
    edited: boolean;
    by: string;
    createdAt: string;
    updatedAt: string;
    gate: {
      at: string;
      passed: boolean;
      examples: { say: string; got: string | null; ok: boolean }[];
      stolen: { say: string; from: string }[];
      problems: string[];
    } | null;
    approval: { by: string; at: string; note?: string } | null;
  } | null;
}

const STATUS_STYLE: Record<Status, string> = {
  live: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  shadow: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  off: 'bg-muted text-muted-foreground'
};
const SOURCE_TEXT: Record<string, string> = {
  shipped: 'Shipped with the platform core (hand-written, same for every bank).',
  compiled: 'Compiled by the Deployment Studio from this bank’s documents and calls.',
  seed: 'Generated seed intent (domain × product × situation), standing in for what the compiler extracts from a real bank.',
  custom: 'Added by the bank on this page. Stored in the database, so it survives a deploy.'
};

/** The only way an intent the bank wrote goes live: eval gate, then the test team (not the author). */
function GoLive({
  bankId,
  intentId,
  status,
  custom,
  onChanged
}: {
  bankId: string;
  intentId: string;
  status: Status;
  custom: NonNullable<Detail['custom']>;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [by, setBy] = useState('');
  const call = async (body: Record<string, unknown>) => {
    setBusy(true);
    setErr('');
    try {
      const r = await fetch('/api/catalog/intents/go-live', {
        method: 'POST',
        body: JSON.stringify({ bankId, intentId, ...body })
      });
      if (!r.ok) setErr((await r.json().catch(() => ({}))).error ?? `Failed (${r.status})`);
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  const g = custom.gate;
  const step = (n: number, done: boolean, text: string) => (
    <div className='flex items-center gap-2 text-xs'>
      <span
        className={cn(
          'flex size-5 items-center justify-center rounded-full border text-[10px] font-semibold',
          done && 'border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
        )}
      >
        {done ? '✓' : n}
      </span>
      {text}
    </div>
  );
  return (
    <div className='flex flex-col gap-3 rounded-md border p-3'>
      {step(1, !!g?.passed, 'Eval gate: its phrases route here and take nothing from live intents')}
      {g && (
        <div className='text-xs'>
          <div className={g.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}>
            {g.passed ? 'Passed' : 'Failed'} · {g.examples.filter((e) => e.ok).length}/
            {g.examples.length} phrases route here · {g.stolen.length} taken from live intents ·{' '}
            {new Date(g.at).toLocaleString()}
          </div>
          {g.problems.map((p) => (
            <div key={p} className='text-muted-foreground mt-1'>
              {p}
            </div>
          ))}
          {g.examples
            .filter((e) => !e.ok)
            .map((e) => (
              <div key={e.say} className='text-muted-foreground mt-1 italic'>
                “{e.say}” → {e.got ?? 'no match'}
              </div>
            ))}
          {g.stolen.slice(0, 5).map((e) => (
            <div key={e.say} className='text-muted-foreground mt-1 italic'>
              “{e.say}” belongs to {e.from}
            </div>
          ))}
        </div>
      )}
      {!custom.approval && (
        <div>
          <Button
            size='sm'
            variant={g?.passed ? 'outline' : 'default'}
            disabled={busy}
            onClick={() => void call({ action: 'evaluate' })}
          >
            {busy && <Icons.spinner className='size-4 animate-spin' />}
            {g ? 'Run the gate again' : 'Run the eval gate'}
          </Button>
        </div>
      )}
      {step(2, !!custom.approval, 'Sign-off by the bank’s test team (not the author)')}
      {custom.approval ? (
        <div className='text-xs text-emerald-600 dark:text-emerald-400'>
          Signed off by {custom.approval.by}, {new Date(custom.approval.at).toLocaleString()}.{' '}
          {status === 'live'
            ? 'This intent is live.'
            : 'It can be switched back to live from the dial.'}
        </div>
      ) : (
        g?.passed && (
          <form
            className='flex gap-2'
            onSubmit={(e) => {
              e.preventDefault();
              void call({ action: 'approve', by });
            }}
          >
            <Input
              aria-label='Test team member signing off'
              className='h-8 text-xs'
              value={by}
              onChange={(e) => setBy(e.target.value)}
              placeholder={`Test team member (not ${custom.by})`}
            />
            <Button size='sm' type='submit' disabled={busy || by.trim().length < 2}>
              Sign off and go live
            </Button>
          </form>
        )
      )}
      {err && <p className='text-destructive text-xs'>{err}</p>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-muted-foreground text-xs font-semibold uppercase tracking-wide'>
        {title}
      </h3>
      {children}
    </section>
  );
}
const Pill = ({ s }: { s: Status | null }) =>
  s ? (
    <span className={cn('rounded px-2 py-0.5 text-xs capitalize', STATUS_STYLE[s])}>{s}</span>
  ) : (
    <span className='text-muted-foreground text-xs'>not in catalog</span>
  );
const Tick = ({ ok }: { ok: boolean }) =>
  ok ? <span className='text-emerald-600'>✓</span> : <span className='text-destructive'>✗</span>;

export function IntentDetail({
  bankId,
  intentId,
  lang,
  onClose,
  version,
  onTry,
  onStatus,
  onEdit,
  onChanged
}: {
  bankId?: string;
  intentId: string | null;
  lang: 'tr' | 'en';
  onClose: () => void;
  version?: number;
  onTry?: (text: string) => void;
  onStatus?: (id: string, s: Status) => void;
  onEdit?: (id: string) => void;
  /** After a remove/restore/gate step. `closed` = the intent is no longer in the catalog. */
  onChanged?: (closed: boolean) => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const del = async (restore: boolean) => {
    if (!bankId || !intentId) return;
    setBusy(true);
    setErr('');
    try {
      const p = new URLSearchParams({
        bankId,
        id: intentId,
        ...(restore ? { restore: '1' } : {})
      });
      const r = await fetch(`/api/catalog/intents?${p}`, { method: 'DELETE' });
      if (!r.ok) setErr((await r.json().catch(() => ({}))).error ?? `Failed (${r.status})`);
      else onChanged?.(!restore);
    } finally {
      setBusy(false);
      setConfirmRemove(false);
    }
  };
  useEffect(() => {
    setConfirmRemove(false);
    setErr('');
    if (!intentId || !bankId) return;
    setD((prev) => (prev?.intent.id === intentId ? prev : null));
    void fetch(`/api/catalog/intent?${new URLSearchParams({ bankId, id: intentId })}`).then(
      async (r) => setD(await r.json())
    );
  }, [bankId, intentId, version]);
  const lbl = (l?: L | null) => (l ? (l[lang] ?? l.en ?? l.tr ?? '') : '');
  const it = d?.intent;

  return (
    <Sheet open={!!intentId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className='overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl'>
        <SheetHeader>
          <SheetTitle>{it ? lbl(it.label) : 'Loading…'}</SheetTitle>
          <SheetDescription>
            <code className='text-[11px]'>{intentId}</code>
          </SheetDescription>
        </SheetHeader>
        {it && d && (
          <div className='flex flex-col gap-5 px-4 pb-6'>
            <div className='flex flex-wrap items-center gap-2 text-xs'>
              {onStatus ? (
                <div className='inline-flex overflow-hidden rounded-md border'>
                  {(['live', 'shadow', 'off'] as Status[]).map((st) => (
                    <button
                      key={st}
                      type='button'
                      onClick={() => onStatus(it.id, st)}
                      className={cn(
                        'px-2.5 py-1 text-xs capitalize',
                        it.status === st
                          ? STATUS_STYLE[st] + ' font-semibold'
                          : 'text-muted-foreground hover:bg-muted'
                      )}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              ) : (
                <Pill s={it.status} />
              )}
              <Badge variant='outline'>{lbl(it.domainLabel) || it.domain}</Badge>
              <Badge variant='outline'>{it.capability}</Badge>
              <span className={cn('capitalize', it.risk === 'high' && 'text-destructive')}>
                risk: {it.risk}
              </span>
            </div>

            {onEdit && (
              <div className='flex flex-wrap items-center gap-2'>
                <Button size='sm' variant='outline' onClick={() => onEdit(it.id)}>
                  <Icons.edit className='size-4' /> Edit
                </Button>
                {d.custom?.edited && (
                  <Button
                    size='sm'
                    variant='outline'
                    disabled={busy}
                    onClick={() => void del(true)}
                  >
                    Reset to the platform version
                  </Button>
                )}
                {confirmRemove ? (
                  <>
                    <Button
                      size='sm'
                      variant='destructive'
                      disabled={busy}
                      onClick={() => void del(false)}
                    >
                      {d.custom?.added ? 'Delete for good' : 'Remove from this bank'}
                    </Button>
                    <Button size='sm' variant='ghost' onClick={() => setConfirmRemove(false)}>
                      Keep
                    </Button>
                    <span className='text-muted-foreground text-xs'>
                      {d.custom?.added
                        ? 'The bank wrote this intent; deleting it cannot be undone.'
                        : 'Callers asking for this will no longer match it. You can restore it later.'}
                    </span>
                  </>
                ) : (
                  <Button size='sm' variant='ghost' onClick={() => setConfirmRemove(true)}>
                    <Icons.trash className='size-4' /> Remove
                  </Button>
                )}
                {err && <span className='text-destructive text-xs'>{err}</span>}
              </div>
            )}

            {it.description && <p className='text-sm'>{it.description}</p>}

            {d.custom?.added && bankId && (
              <Section title='Going live'>
                <GoLive
                  bankId={bankId}
                  intentId={it.id}
                  status={it.status}
                  custom={d.custom}
                  onChanged={() => onChanged?.(false)}
                />
              </Section>
            )}

            <Section title='What the customer says'>
              <ul className='flex flex-col gap-1'>
                {it.examples.map((e) => (
                  <li key={e}>
                    <button
                      type='button'
                      title='Try this phrasing in the router'
                      onClick={() => onTry?.(e)}
                      className='hover:bg-muted/50 w-full rounded-md border px-3 py-1.5 text-left italic'
                    >
                      “{e}”
                    </button>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title='What the agent does'>
              <div className='rounded-md border p-3'>
                <div className='flex items-center justify-between'>
                  <code className='font-semibold'>{d.action.tool}</code>
                  <span
                    className={cn(
                      'text-xs',
                      d.action.enabled ? 'text-emerald-600' : 'text-destructive'
                    )}
                  >
                    {d.action.enabled ? 'tool enabled for this bank' : 'tool disabled in bank pack'}
                  </span>
                </div>
                {d.action.description && (
                  <p className='text-muted-foreground mt-1 text-xs'>{lbl(d.action.description)}</p>
                )}
                {it.answer && <p className='mt-2 text-sm'>Approved answer: “{lbl(it.answer)}”</p>}
              </div>
            </Section>

            <Section title='Status per bank'>
              <table className='w-full text-sm'>
                <tbody>
                  {d.perBank.map((b) => (
                    <tr key={b.bankId} className='border-b last:border-0'>
                      <td className='py-1.5'>{b.name}</td>
                      <td>
                        <Pill s={b.status} />
                      </td>
                      <td className='text-muted-foreground text-right text-xs'>
                        {b.actionEnabled ? 'tool on' : 'tool off'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title='Policy (code decides)'>
              <p className='text-xs'>{d.policy.gate}</p>
              <div className='flex flex-wrap gap-1'>
                {d.policy.global.map((g) => (
                  <Badge key={g} variant='secondary' className='font-mono text-[10px]'>
                    {g}
                  </Badge>
                ))}
                {it.policyRefs.map((g) => (
                  <Badge key={g} variant='secondary' className='font-mono text-[10px]'>
                    {g}
                  </Badge>
                ))}
              </div>
              {d.policy.bankRules && (
                <div className='rounded-md border p-2 text-xs'>
                  <div className='text-muted-foreground mb-1 font-mono'>
                    {d.policy.bankRules.section}
                  </div>
                  {Object.entries(d.policy.bankRules.values).map(([k, v]) => (
                    <div key={k} className='flex justify-between'>
                      <span>{k}</span>
                      <code>{String(v)}</code>
                    </div>
                  ))}
                </div>
              )}
              <p className='text-muted-foreground text-xs'>
                Escalates to a human on flags{' '}
                {d.policy.escalation.flagsRequiringHuman.join(', ') || '–'} or phrases like “
                {d.policy.escalation.triggerPhrases.slice(0, 3).join('”, “')}”.
              </p>
            </Section>

            <Section title='Guards on this path'>
              <div className='flex flex-col gap-1'>
                {d.guards.map((g) => (
                  <div key={g.id} className='flex items-center justify-between text-xs'>
                    <span>
                      {g.label} <span className='text-muted-foreground'>· {g.layer}</span>
                    </span>
                    <span className={g.enabled ? 'text-emerald-600' : 'text-muted-foreground'}>
                      {g.enabled ? `on${g.timing.n ? ` · p50 ${g.timing.p50Ms} ms` : ''}` : 'off'}
                    </span>
                  </div>
                ))}
              </div>
            </Section>

            <Section title='Evals'>
              {d.evals.heldOut && (
                <div className='rounded-md border p-2 text-xs'>
                  <div className='mb-1 font-medium'>
                    Held-out routing (example removed from the index)
                  </div>
                  <div className='flex justify-between gap-2'>
                    <span className='italic'>“{d.evals.heldOut.say}”</span>
                    <span>
                      top-1 <Tick ok={d.evals.heldOut.ok1} /> · top-3{' '}
                      <Tick ok={d.evals.heldOut.ok3} />
                    </span>
                  </div>
                  {!d.evals.heldOut.ok1 && (
                    <div className='text-muted-foreground'>routed to {d.evals.heldOut.top}</div>
                  )}
                </div>
              )}
              <table className='w-full text-xs'>
                <tbody>
                  {d.evals.examples.map((e) => (
                    <tr key={e.say} className='border-b last:border-0'>
                      <td className='py-1 italic'>“{e.say}”</td>
                      <td className='text-right tabular-nums'>{e.score.toFixed(2)}</td>
                      <td className='w-14 text-right tabular-nums text-muted-foreground'>
                        {e.ms} ms
                      </td>
                      <td className='w-6 text-right' title={e.ok ? '' : `routed to ${e.top}`}>
                        <Tick ok={e.ok} />
                      </td>
                    </tr>
                  ))}
                  {d.evals.cases.map((c) => (
                    <tr key={c.say} className='border-b last:border-0'>
                      <td className='py-1 italic'>eval case: “{c.say}”</td>
                      <td colSpan={2} className='text-muted-foreground text-right'>
                        {c.got}
                      </td>
                      <td className='text-right'>
                        <Tick ok={c.ok} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title='Provenance'>
              <p className='text-xs'>
                <Badge variant='outline' className='mr-2'>
                  {it.source}
                </Badge>
                {SOURCE_TEXT[it.source] ?? ''}
                {it.sourceCalls ? ` Seen in ${it.sourceCalls} source calls.` : ''}
                {d.custom &&
                  ` ${d.custom.added ? 'Written' : 'Changed'} by ${d.custom.by}, ${new Date(d.custom.updatedAt).toLocaleString()}.`}
              </p>
            </Section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
