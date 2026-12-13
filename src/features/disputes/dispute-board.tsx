'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { EmptyPanel } from '@/components/empty-panel';
import { cn } from '@/lib/utils';
import { useBanks, useSnapshot } from '@/features/platform/use-platform';
import Link from 'next/link';
import { useState } from 'react';

const STATUS: Record<string, string> = {
  open: 'bg-slate-500/15 text-slate-600',
  investigating: 'bg-amber-500/15 text-amber-600',
  provisional_credit: 'bg-sky-500/15 text-sky-600',
  resolved_customer_favor: 'bg-emerald-500/15 text-emerald-600',
  rejected: 'bg-red-500/15 text-red-600',
  escalated: 'bg-violet-500/15 text-violet-600'
};

const HISTORY_ROWS = 15;

export const REASON: Record<string, string> = {
  unrecognized: 'Charge not recognised',
  duplicate: 'Charged twice',
  not_received: 'Goods not received',
  wrong_amount: 'Wrong amount',
  other: 'Other'
};

export const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  investigating: 'Investigating',
  provisional_credit: 'Provisional credit',
  resolved_customer_favor: 'Refunded',
  rejected: 'Rejected',
  escalated: 'With a person'
};

const ORIGIN: Record<string, string> = {
  'back-office': 'Back-office',
  call: 'Voice call',
  person: 'Voice call (person)',
  'simulated-mix': 'Simulated caller · routine mix',
  'simulated-stress': 'Simulated caller · stress test'
};

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });

const fmtMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(amount);

export function DisputeBoard() {
  const { active } = useBanks();
  const { snap, reload } = useSnapshot(active?.id);
  const [busy, setBusy] = useState(false);
  const disputes = snap?.disputes ?? [];
  const earlier = snap?.earlierDisputes ?? [];

  return (
    <div className='flex flex-col gap-4'>
      <Card>
        <CardHeader className='flex flex-row items-start justify-between gap-4'>
          <div>
            <CardTitle className='text-base'>How it works</CardTitle>
            <CardDescription className='max-w-3xl'>
              A dispute opened on a call (or in the app) goes straight to this agent. It gathers
              evidence from the core through the same adapter, checks the bank’s rules from config,
              then credits and files the chargeback itself, or sends it to a human with a
              recommendation. Today this is an analyst queue with days of backlog.
            </CardDescription>
          </div>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await fetch('/api/disputes/demo', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: '{}'
              });
              setBusy(false);
              void reload();
            }}
          >
            <Icons.gavel className='size-4' /> File a test dispute
          </Button>
        </CardHeader>
      </Card>
      {disputes.length === 0 && earlier.length === 0 && (
        <EmptyPanel
          icon='gavel'
          title='No disputes yet'
          description='Report an unrecognised charge on a call, or file a test dispute above.'
          className='bg-card'
        />
      )}
      <div className='grid gap-4 lg:grid-cols-2'>
        {disputes.map((d) => {
          const exc = snap?.exceptions.find((e) => e.disputeId === d.id);
          return (
            <Card key={d.id}>
              <CardHeader className='flex flex-row items-start justify-between gap-2'>
                <div>
                  <CardTitle className='flex items-center gap-2 font-mono text-base'>
                    {d.id}
                  </CardTitle>
                  <CardDescription>
                    {fmtMoney(d.amount.amount, d.amount.currency)} · {REASON[d.reason] ?? d.reason}{' '}
                    · {d.callId ? 'from a voice call' : 'back-office'} · {fmtWhen(d.createdAt)}
                  </CardDescription>
                </div>
                <span className={cn('rounded px-2 py-1 text-xs font-semibold', STATUS[d.status])}>
                  {STATUS_LABEL[d.status] ?? d.status}
                </span>
              </CardHeader>
              <CardContent className='space-y-1.5'>
                {d.notes.map((n, i) => {
                  const [name, ...rest] = n.split(': ');
                  return (
                    <div key={i} className='flex gap-2 text-xs'>
                      <Icons.circleCheck className='mt-0.5 size-3.5 shrink-0 text-brand' />
                      <div>
                        <code className='font-semibold'>{name}</code>{' '}
                        <span className='text-muted-foreground'>{rest.join(': ')}</span>
                      </div>
                    </div>
                  );
                })}
                {d.status === 'investigating' && (
                  <div className='text-muted-foreground flex items-center gap-2 text-xs'>
                    <Icons.spinner className='size-3 animate-spin' /> agent working…
                  </div>
                )}
                {exc && exc.status === 'open' && (
                  <div className='mt-3 rounded-md border border-violet-500/40 bg-violet-500/5 p-3 text-xs'>
                    <div className='font-medium'>Needs a human decision</div>
                    <div className='mt-1'>{exc.summary}</div>
                    {exc.recommendation && (
                      <div className='mt-1 text-brand'>Recommendation: {exc.recommendation}</div>
                    )}
                    <div className='mt-2 flex gap-2'>
                      <Button
                        size='xs'
                        onClick={async () => {
                          await fetch(`/api/exceptions/${exc.id}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: '{"approve":true}'
                          });
                          void reload();
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        size='xs'
                        variant='outline'
                        onClick={async () => {
                          await fetch(`/api/exceptions/${exc.id}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: '{"approve":false}'
                          });
                          void reload();
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                )}
                {exc && exc.status !== 'open' && (
                  <Badge variant='secondary'>Human: {exc.status}</Badge>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {earlier.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Dispute history</CardTitle>
            <CardDescription>
              Disputes from earlier server runs and from simulated callers, kept in Postgres.
              Read-only. Each simulated call runs on its own copy of the sandbox core, so its core
              reference starts again at 1: the call link is what identifies it.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {/* One line that says what the long table adds up to */}
            <div className='mb-3 flex flex-wrap gap-2 text-xs'>
              <span className='text-muted-foreground'>{earlier.length} disputes:</span>
              {Object.entries(
                earlier.reduce<Record<string, number>>((acc, d) => {
                  acc[d.status] = (acc[d.status] ?? 0) + 1;
                  return acc;
                }, {})
              )
                .sort((x, y) => y[1] - x[1])
                .map(([st, n]) => (
                  <span
                    key={st}
                    className={cn(
                      'rounded px-2 py-0.5 font-semibold',
                      STATUS[st as keyof typeof STATUS]
                    )}
                  >
                    {n} {STATUS_LABEL[st as keyof typeof STATUS_LABEL] ?? st}
                  </span>
                ))}
            </div>
            <table className='w-full text-sm'>
              <thead>
                <tr className='text-muted-foreground border-b text-left text-xs'>
                  <th className='py-2'>Filed</th>
                  <th>Source</th>
                  <th>Amount</th>
                  <th>Reason</th>
                  <th>Outcome</th>
                  <th className='text-right'>Call</th>
                </tr>
              </thead>
              <tbody>
                {earlier.slice(0, HISTORY_ROWS).map((d) => (
                  <tr key={`${d.id}:${d.createdAt}`} className='border-b last:border-0'>
                    <td className='py-2 text-xs whitespace-nowrap tabular-nums'>
                      {fmtWhen(d.createdAt)}
                    </td>
                    <td className='text-xs'>
                      {ORIGIN[d.origin ?? (d.callId ? 'call' : 'back-office')]}
                    </td>
                    <td className='whitespace-nowrap tabular-nums'>
                      {fmtMoney(d.amount.amount, d.amount.currency)}
                    </td>
                    <td className='text-xs'>{REASON[d.reason] ?? d.reason}</td>
                    <td>
                      <span
                        className={cn(
                          'rounded px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
                          STATUS[d.status]
                        )}
                      >
                        {STATUS_LABEL[d.status] ?? d.status}
                      </span>
                    </td>
                    <td className='text-right text-xs'>
                      {d.callId ? (
                        <Link
                          href={`/dashboard/calls/${d.callId}`}
                          className='text-brand hover:underline'
                          title={`Core reference ${d.id}`}
                        >
                          Open call
                        </Link>
                      ) : (
                        <span className='text-muted-foreground font-mono' title='Core reference'>
                          {d.id}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {earlier.length > HISTORY_ROWS && (
              <p className='text-muted-foreground mt-2 text-xs'>
                Showing the latest {HISTORY_ROWS} of {earlier.length}.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
