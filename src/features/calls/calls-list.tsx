'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EmptyPanel } from '@/components/empty-panel';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { useBanks, useEvents } from '@/features/platform/use-platform';
import type { CallRecord } from '@/platform/runtime/types';
import { callCost, durationMs, fmtDuration, usd } from './format';

export function CallsList() {
  const router = useRouter();
  const { active } = useBanks();
  const [calls, setCalls] = useState<CallRecord[] | null>(null);

  const load = useCallback(async () => {
    if (!active) return;
    try {
      const r = await (await fetch(`/api/calls?bankId=${active.id}&history=1`)).json();
      setCalls(r.calls ?? []);
    } catch {
      setCalls([]);
    }
  }, [active]);
  useEffect(() => {
    void load();
  }, [load]);
  useEvents((e) => {
    if (e.type === 'call.started' || e.type === 'call.ended') void load();
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className='text-base'>Recent calls{active ? ` · ${active.name}` : ''}</CardTitle>
        <CardDescription>
          Every call keeps a server-side audit log. Calls placed from a browser also keep a
          recording (stereo: left = customer, right = agent); simulated eval and stress-test calls
          have none.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {calls === null ? (
          <p className='text-muted-foreground text-sm'>Loading…</p>
        ) : calls.length === 0 ? (
          <EmptyPanel
            icon='headset'
            title='No recorded calls yet'
            description='Every call is recorded with its transcript, tool calls and audit trail.'
          >
            <Button
              size='sm'
              variant='outline'
              nativeButton={false}
              render={<Link href='/dashboard/agent' />}
            >
              <Icons.mic className='size-3.5' /> Voice agent
            </Button>
            <Button size='sm' variant='outline' nativeButton={false} render={<Link href='/call' />}>
              <Icons.phoneCall className='size-3.5' /> Phone call
            </Button>
          </EmptyPanel>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Started</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead className='text-right'>Duration</TableHead>
                <TableHead className='text-right'>Cost</TableHead>
                <TableHead>Recording</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {calls.map((c) => {
                const cost = callCost(c);
                return (
                  <TableRow
                    key={c.id}
                    className='cursor-pointer'
                    onClick={() => router.push(`/dashboard/calls/${c.id}`)}
                  >
                    <TableCell className='text-xs tabular-nums'>
                      {new Date(c.startedAt).toLocaleString()}
                    </TableCell>
                    <TableCell className='font-medium'>
                      {c.customerName}
                      {c.simulated && (
                        <Badge variant='outline' className='ml-2 text-[10px]'>
                          {c.simSlice === 'mix'
                            ? 'simulated · routine mix'
                            : 'simulated · stress test'}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className='text-xs'>
                      {c.channel} · {c.lang}
                    </TableCell>
                    <TableCell className='text-xs'>{c.provider}</TableCell>
                    <TableCell>
                      {!c.endedAt ? (
                        <Badge className='bg-emerald-600 text-[10px]'>LIVE</Badge>
                      ) : (
                        <Badge variant='secondary' className='text-[10px]'>
                          {c.outcome}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {fmtDuration(durationMs(c))}
                    </TableCell>
                    <TableCell className='text-right tabular-nums'>
                      {usd(cost.usd)}
                      <span className='text-muted-foreground ml-1 text-[10px]'>
                        {cost.real ? 'real' : 'est.'}
                      </span>
                    </TableCell>
                    <TableCell className='text-xs'>{c.hasRecording ? 'yes' : 'no'}</TableCell>
                    <TableCell>
                      <Link
                        href={`/dashboard/calls/${c.id}`}
                        className='text-primary text-xs font-medium hover:underline'
                      >
                        Open
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
