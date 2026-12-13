'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyPanel } from '@/components/empty-panel';
import { Icons } from '@/components/icons';
import { CodeView } from '@/components/code-view';
import { cn } from '@/lib/utils';
import { useBanks } from '@/features/platform/use-platform';
import type { Delinquency, Disposition } from '@/platform/domain/types';
import type { OutboundJob, PreDialCheck } from '@/platform/runtime/types';

interface Board {
  bankId: string;
  adapter: string;
  regime: 'tr-bank-policy' | 'us-fdcpa-regf';
  policy: {
    promiseToPayMaxDays: number;
    promiseMinimum: string;
    installments: {
      enabled: boolean;
      options: number[];
      firstPaymentMaxDays: number;
      maxOverdue: number;
    };
  };
  callWindow: { start: string; end: string; basis: { tr?: string; en?: string } };
  maxAttemptsPer7Days: number;
  cases: { case: Delinquency; checks: PreDialCheck[]; callable: boolean }[];
  jobs: OutboundJob[];
  dispositions: Disposition[];
  raw: Record<string, unknown>;
}

const JOB_STYLE: Record<OutboundJob['status'], string> = {
  ringing: 'bg-sky-500/15 text-sky-600',
  answered: 'bg-emerald-500/15 text-emerald-600',
  completed: 'bg-slate-500/15 text-slate-600',
  declined: 'bg-amber-500/15 text-amber-600',
  no_answer: 'bg-amber-500/15 text-amber-600',
  blocked: 'bg-red-500/15 text-red-600'
};

/** Core product names in the bank's own language, shown in English on the console. */
const PRODUCT_EN: Record<string, string> = { 'Kredi Kartı': 'Credit card' };

const GOOD = new Set(['PROMISE_TO_PAY', 'PAYMENT_PLAN', 'ALREADY_PAID']);

const money = (m: { amount: number; currency: string }) =>
  new Intl.NumberFormat(m.currency === 'TRY' ? 'tr-TR' : 'en-US', {
    style: 'currency',
    currency: m.currency
  }).format(m.amount);

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const CLOCKS = [
  { id: '', label: 'Real time' },
  { id: '14:00', label: '14:00 local' },
  { id: '22:30', label: '22:30 local' }
];

export function CollectionsBoard() {
  const { data } = useBanks();
  const banks = (data?.banks ?? []).filter((b) => b.id === 'bogazici' || b.id === 'harbor');
  const [bankId, setBankId] = useState<string | null>(null);
  const current = bankId ?? (data?.activeId === 'harbor' ? 'harbor' : 'bogazici');
  // Call language defaults to the bank's home language (TR bank -> TR, US bank -> EN).
  const [langPick, setLang] = useState<'tr' | 'en' | null>(null);
  const lang = langPick ?? (current === 'harbor' ? 'en' : 'tr');
  const [clock, setClock] = useState('');
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rawFor, setRawFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    // The console is in English; the call language only affects the call itself.
    const q = new URLSearchParams({ bankId: current, lang: 'en', ...(clock ? { at: clock } : {}) });
    const r = await fetch(`/api/collections?${q}`, { cache: 'no-store' });
    const d = await r.json();
    if (!r.ok) {
      setError(d.error ?? 'failed');
      setBoard(null);
    } else {
      setError(null);
      setBoard(d as Board);
    }
  }, [current, clock]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const id = setInterval(() => void load(), 2000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  const dial = async (customerId: string) => {
    setBusy(customerId);
    await fetch('/api/collections/dial', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bankId: current, customerId, lang, ...(clock ? { at: clock } : {}) })
    });
    setBusy(null);
    void load();
  };

  const phoneUrl = `/call?bank=${current}&mode=outbound`;
  const us = board?.regime === 'us-fdcpa-regf';

  return (
    <div className='flex flex-col gap-4'>
      <Card>
        <CardHeader className='flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between'>
          <div className='max-w-3xl'>
            <CardTitle className='text-base'>How to run it</CardTitle>
            <CardDescription>
              1. Open the phone on a second device and tap{' '}
              <span className='font-medium'>Wait for the bank to call</span>. 2. Press{' '}
              <span className='font-medium'>Call</span> on an overdue case. The checks run first; a
              blocked call never rings. 3. Answer: the agent introduces itself, verifies the year of
              birth, then gives the past-due amount and offers a promise to pay or a plan within the
              pack limits.
            </CardDescription>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              variant='ghost'
              onClick={async () => {
                await fetch('/api/collections/reset', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ bankId: current })
                });
                void load();
              }}
            >
              <Icons.refresh className='size-4' /> Reset demo
            </Button>
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link href={phoneUrl} target='_blank' />}
            >
              <Icons.phone className='size-4' /> Open phone
            </Button>
          </div>
        </CardHeader>
        <CardContent className='flex flex-wrap items-center gap-6 text-sm'>
          <Toggle
            label='Bank'
            value={current}
            options={(banks.length
              ? banks
              : [
                  { id: 'bogazici', name: 'Yapı Kredi' },
                  { id: 'harbor', name: 'Chase' }
                ]
            ).map((b) => ({ id: b.id, label: b.name }))}
            onChange={(id) => {
              setBankId(id);
              setLang(null);
            }}
          />
          <Toggle
            label='Call language'
            value={lang}
            options={[
              { id: 'tr', label: 'TR' },
              { id: 'en', label: 'EN' }
            ]}
            onChange={(v) => setLang(v as 'tr' | 'en')}
          />
          <Toggle label='Customer clock' value={clock} options={CLOCKS} onChange={setClock} />
          <code className='text-muted-foreground text-xs'>{phoneUrl}</code>
        </CardContent>
      </Card>

      {error && (
        <EmptyPanel
          icon='phoneCall'
          title='Collections is off'
          description={error}
          className='bg-card'
        />
      )}

      {board && (
        <>
          <div className='grid gap-4 xl:grid-cols-3'>
            <Card className='xl:col-span-2'>
              <CardHeader>
                <CardTitle className='text-base'>Overdue cases · {board.adapter}</CardTitle>
                <CardDescription>
                  From the core&apos;s collections module, with the pre-dial checks evaluated now.
                </CardDescription>
              </CardHeader>
              <CardContent className='flex flex-col gap-3'>
                {board.cases.map(({ case: c, checks, callable }) => (
                  <div key={c.caseId} className='rounded-lg border p-3'>
                    <div className='flex flex-wrap items-start justify-between gap-3'>
                      <div>
                        <div className='font-medium'>
                          {c.customerName}{' '}
                          <span className='text-muted-foreground font-mono text-xs'>
                            {c.caseId}
                          </span>
                        </div>
                        <div className='text-muted-foreground text-sm'>
                          {PRODUCT_EN[c.product] ?? c.product} •••• {c.cardLast4} · past due{' '}
                          <span className='text-foreground font-medium'>{money(c.overdue)}</span> ·{' '}
                          {c.daysPastDue} days · balance {money(c.totalBalance)}
                        </div>
                      </div>
                      <div className='flex items-center gap-2'>
                        <Button
                          size='sm'
                          variant='ghost'
                          onClick={() => setRawFor(rawFor === c.customerId ? null : c.customerId)}
                        >
                          <Icons.database className='size-4' /> Core record
                        </Button>
                        <Button
                          size='sm'
                          variant={callable ? 'default' : 'outline'}
                          disabled={busy === c.customerId}
                          onClick={() => void dial(c.customerId)}
                        >
                          <Icons.phoneCall className='size-4' />
                          {callable ? 'Call' : 'Try call'}
                        </Button>
                      </div>
                    </div>
                    <ul className='mt-3 grid gap-1 text-xs sm:grid-cols-2'>
                      {checks.map((k) => (
                        <li key={k.id} className='flex items-start gap-1.5'>
                          {k.passed ? (
                            <Icons.circleCheck className='mt-px size-3.5 shrink-0 text-emerald-600' />
                          ) : (
                            <Icons.circleX className='mt-px size-3.5 shrink-0 text-red-600' />
                          )}
                          <span>
                            {k.detail}
                            {k.basis && <span className='text-muted-foreground'> · {k.basis}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {rawFor === c.customerId && (
                      <CodeView
                        lang='json'
                        text={JSON.stringify(board.raw[c.customerId] ?? null)}
                        className='mt-3 max-h-72'
                      />
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className='text-base'>Pack rules</CardTitle>
                <CardDescription>
                  Bank pack · <code>collections:</code> section
                </CardDescription>
              </CardHeader>
              <CardContent className='flex flex-col gap-2 text-sm'>
                <Rule
                  k='Call window'
                  v={`${board.callWindow.start}-${board.callWindow.end} customer local`}
                />
                <Rule k='Attempts' v={`max ${board.maxAttemptsPer7Days} in 7 days`} />
                <Rule k='Verify first' v='year of birth before any debt detail' />
                <Rule
                  k='Disclosure'
                  v={us ? 'mini-Miranda after verification' : 'purpose stated after verification'}
                />
                <Rule
                  k='Promise to pay'
                  v={`within ${board.policy.promiseToPayMaxDays} days, ≥ minimum due`}
                />
                <Rule
                  k='Plans'
                  v={
                    board.policy.installments.enabled
                      ? `${board.policy.installments.options.join(' or ')} months, past due ≤ ${board.policy.installments.maxOverdue}`
                      : 'off'
                  }
                />
                <Rule k='Waivers' v='never (policy engine denies)' />
                <p className='text-muted-foreground mt-2 text-xs leading-snug'>
                  {us
                    ? 'The FDCPA binds third-party collectors; this bank adopts its rules for its own calls.'
                    : 'Turkey has no single statutory call-hour rule for bank collections calls; these are the bank’s own policy. KVKK drives verify-before-disclose.'}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className='grid gap-4 xl:grid-cols-2'>
            <Card>
              <CardHeader>
                <CardTitle className='text-base'>Outbound calls</CardTitle>
                <CardDescription>
                  Every dial, including the ones compliance blocked.
                </CardDescription>
              </CardHeader>
              <CardContent className='flex flex-col gap-2 text-sm'>
                {board.jobs.length === 0 && (
                  <p className='text-muted-foreground'>No calls placed yet.</p>
                )}
                {board.jobs.map((j) => (
                  <div
                    key={j.id}
                    className='flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-0'
                  >
                    <div>
                      <span className='font-medium'>{j.customerName}</span>{' '}
                      <span className='text-muted-foreground text-xs'>
                        {time(j.createdAt)} · {j.lang.toUpperCase()}
                        {j.status === 'blocked' &&
                          ` · ${j.checks
                            .filter((c) => !c.passed)
                            .map((c) => c.id)
                            .join(', ')}`}
                        {j.disposition && ` · ${j.disposition}`}
                      </span>
                    </div>
                    <div className='flex items-center gap-2'>
                      {j.callId && (
                        <Link
                          href='/dashboard/calls'
                          className='text-muted-foreground text-xs underline'
                        >
                          recording
                        </Link>
                      )}
                      <span
                        className={cn(
                          'rounded px-2 py-0.5 text-xs font-semibold',
                          JOB_STYLE[j.status]
                        )}
                      >
                        {j.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className='text-base'>Dispositions written to the core</CardTitle>
                <CardDescription>What the collections team sees tomorrow morning.</CardDescription>
              </CardHeader>
              <CardContent className='flex flex-col gap-2 text-sm'>
                {board.dispositions.length === 0 && (
                  <p className='text-muted-foreground'>Nothing logged yet.</p>
                )}
                {board.dispositions.map((d) => (
                  <div
                    key={d.id}
                    className='flex items-start justify-between gap-3 border-b pb-2 last:border-0'
                  >
                    <div>
                      <Badge variant={GOOD.has(d.code) ? 'default' : 'secondary'}>{d.code}</Badge>{' '}
                      <span>{d.note}</span>
                    </div>
                    <span className='text-muted-foreground shrink-0 font-mono text-xs'>
                      {d.id} · {time(d.at)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function Toggle({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className='flex items-center gap-2'>
      <span className='text-muted-foreground text-xs'>{label}</span>
      <div className='bg-muted flex rounded-md p-0.5'>
        {options.map((o) => (
          <button
            key={o.id}
            type='button'
            onClick={() => onChange(o.id)}
            className={cn(
              'rounded px-2.5 py-1 text-xs font-medium transition-colors',
              value === o.id ? 'bg-background shadow-sm' : 'text-muted-foreground'
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Rule({ k, v }: { k: string; v: string }) {
  return (
    <div className='flex justify-between gap-3 border-b pb-1.5 last:border-0'>
      <span className='text-muted-foreground'>{k}</span>
      <span className='text-right font-medium'>{v}</span>
    </div>
  );
}
