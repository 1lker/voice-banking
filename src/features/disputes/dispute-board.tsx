'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { EmptyPanel } from '@/components/empty-panel';
import { cn } from '@/lib/utils';
import { useBanks, useSnapshot } from '@/features/platform/use-platform';
import { useState } from 'react';

const STATUS: Record<string, string> = {
  open: 'bg-slate-500/15 text-slate-600',
  investigating: 'bg-amber-500/15 text-amber-600',
  provisional_credit: 'bg-sky-500/15 text-sky-600',
  resolved_customer_favor: 'bg-emerald-500/15 text-emerald-600',
  rejected: 'bg-red-500/15 text-red-600',
  escalated: 'bg-violet-500/15 text-violet-600'
};

export function DisputeBoard() {
  const { active } = useBanks();
  const { snap, reload } = useSnapshot(active?.id);
  const [busy, setBusy] = useState(false);
  const disputes = snap?.disputes ?? [];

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
      {disputes.length === 0 && (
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
                    {d.seeded && (
                      <Badge variant='outline' className='font-sans text-[10px]'>
                        demo seed
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription>
                    {d.transactionId} · {d.amount.amount.toLocaleString()} {d.amount.currency} ·{' '}
                    {d.reason} {d.callId ? '· from voice call' : '· back-office'}
                  </CardDescription>
                </div>
                <span className={cn('rounded px-2 py-1 text-xs font-semibold', STATUS[d.status])}>
                  {d.status.replaceAll('_', ' ')}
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
    </div>
  );
}
