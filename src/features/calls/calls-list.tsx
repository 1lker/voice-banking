'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { EmptyPanel } from '@/components/empty-panel';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { useCallback, useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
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
import { callerName, orderCalls, SimBadge, useWho, WhoToggle } from './call-filter';

// Show vendors by name, not by internal id
const PROVIDER_LABEL: Record<string, string> = {
  'openai-realtime': 'OpenAI Realtime',
  'gemini-live': 'Gemini Live',
  elevenlabs: 'ElevenLabs'
};

export function CallsList() {
  const router = useRouter();
  const { active } = useBanks();
  const [calls, setCalls] = useState<CallRecord[] | null>(null);
  const [who, setWho] = useWho();

  const load = useCallback(async () => {
    if (!active) return;
    try {
      const r = await (await fetch(`/api/calls?bankId=${active.id}&history=1&who=${who}`)).json();
      setCalls(r.calls ?? []);
    } catch {
      setCalls([]);
    }
  }, [active, who]);
  useEffect(() => {
    void load();
  }, [load]);
  useEvents((e) => {
    if (e.type === 'call.started' || e.type === 'call.ended') void load();
  });

  return (
    <Card>
      <CardHeader className='flex flex-row items-start justify-between gap-4'>
        <div>
          <CardTitle className='text-base'>
            Recent calls{active ? ` · ${active.name}` : ''}
          </CardTitle>
          <CardDescription>
            Every call keeps a server-side audit log. Calls placed from a browser also keep a
            recording (stereo: left = customer, right = agent). Simulated callers run in the
            background on the same stack, have no recording, and are hidden unless you show them.
          </CardDescription>
        </div>
        <WhoToggle who={who} onChange={setWho} />
      </CardHeader>
      <CardContent>
        {calls === null ? (
          <p className='text-muted-foreground text-sm'>Loading…</p>
        ) : calls.length === 0 ? (
          <EmptyPanel
            icon='headset'
            title={who === 'people' ? 'No calls from people yet' : 'No recorded calls yet'}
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
              {(() => {
                const o = orderCalls(calls);
                return o.calls.map((c) => {
                  const cost = callCost(c);
                  return (
                    <TableRow
                      key={c.id}
                      className={cn('cursor-pointer', o.pinned.has(c.id) && 'bg-brand/5')}
                      onClick={() => router.push(`/dashboard/calls/${c.id}`)}
                    >
                      <TableCell className='text-xs tabular-nums'>
                        {new Date(c.startedAt).toLocaleString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </TableCell>
                      <TableCell className='font-medium'>
                        <div className='flex flex-wrap items-center gap-1.5'>
                          {callerName(c)}
                          {o.pinned.has(c.id) && (
                            <Badge className='bg-brand text-[10px]'>
                              {c.endedAt ? 'latest call from a person' : 'person on the line'}
                            </Badge>
                          )}
                          <SimBadge c={c} />
                        </div>
                      </TableCell>
                      <TableCell className='text-xs'>
                        {c.channel} · {c.lang}
                      </TableCell>
                      <TableCell className='text-xs'>
                        {PROVIDER_LABEL[c.provider] ?? c.provider}
                      </TableCell>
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
                });
              })()}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
