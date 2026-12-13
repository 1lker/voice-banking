'use client';

import { Badge } from '@/components/ui/badge';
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
    capability: string;
    status: Status;
    risk: string;
    examples: string[];
    answer?: L;
    policyRefs: string[];
    source: string;
    sourceCalls?: number;
  };
  action: { key: string; tool: string; description: L | null; enabled: boolean };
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
    examples: { say: string; top: string; score: number; ok: boolean; ms: number }[];
    heldOut: { say: string; top: string; ok1: boolean; ok3: boolean } | null;
    cases: { say: string; want: string; got: string; ok: boolean }[];
  };
  perBank: { bankId: string; name: string; status: Status | null; actionEnabled: boolean }[];
}

const STATUS_STYLE: Record<Status, string> = {
  live: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  shadow: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  off: 'bg-muted text-muted-foreground'
};
const SOURCE_TEXT: Record<string, string> = {
  shipped: 'Shipped with the platform core (hand-written, same for every bank).',
  compiled: 'Compiled by the Deployment Studio from this bank’s documents and calls.',
  seed: 'Generated seed intent (domain × product × situation), standing in for what the compiler extracts from a real bank.'
};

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
  onStatus
}: {
  bankId?: string;
  intentId: string | null;
  lang: 'tr' | 'en';
  onClose: () => void;
  version?: number;
  onTry?: (text: string) => void;
  onStatus?: (id: string, s: Status) => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  useEffect(() => {
    if (!intentId || !bankId) return;
    setD(null);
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
              </p>
            </Section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
